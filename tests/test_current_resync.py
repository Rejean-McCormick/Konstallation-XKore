"""Activation regression tests with synthetic manifests and an injected Manager gate."""

import importlib.util
from pathlib import Path
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import patch


script = Path(__file__).resolve().parents[1] / "scripts/current-native/resync.py"
spec = importlib.util.spec_from_file_location("xkore_resync", script)
resync = importlib.util.module_from_spec(spec)
spec.loader.exec_module(resync)


class ActivationTest(unittest.TestCase):
    def setUp(self):
        temp = self.enterContext(tempfile.TemporaryDirectory())
        root = Path(temp).resolve()
        self.candidate = root / "candidate"
        self.candidate.mkdir()
        self.pointer = root / "SELECTED.json"
        self.previous = b'{"format":"konstellation.current-selection/1","publication_authorized":false}\r\n'
        self.pointer.write_bytes(self.previous)
        registry = root / "REGISTRY.json"
        registry.write_bytes(b"registry bytes")
        inventory = root / "FINAL-INVENTORY.json"
        inventory.write_bytes(b"inventory bytes")
        manifest = self.candidate / "CURRENT-NATIVE.json"
        manifest.write_bytes(resync.json_bytes({
            "format": "konstellation.current-native/1", "publication_authorized": False,
            "qualification": "NOT_EVALUATED", "registry_digest": "synthetic registry digest",
            "registry": str(registry), "registry_sha256": resync.sha(registry.read_bytes()),
            "run": str(root), "light": str(root),
            "inventory_sha256": resync.sha(inventory.read_bytes()),
        }))
        self.audit = self.candidate / "AUDIT.json"
        document = {
            "format": "konstellation.current-native-audit/1", "publication_authorized": False,
            "qualification": "NOT_EVALUATED", "registry_digest": "synthetic registry digest",
            "manifest_sha256": resync.sha(manifest.read_bytes()), **resync.COUNTS,
        }
        self.audit.write_bytes(resync.json_bytes(document))
        self.selected = resync.candidate_selection(self.candidate)
        plan = {"format": resync.PLAN, "previous_sha256": resync.sha(self.previous),
                "selection": self.selected, "target": str(self.pointer)}
        (self.candidate / "ACTIVATION.json").write_bytes(resync.json_bytes(plan))
        self.args = SimpleNamespace(candidate=self.candidate, selection=self.pointer)

    def test_verified_candidate_is_selected_with_original_backup(self):
        with patch.object(resync, "run") as verify:
            resync.activate(self.args)
        self.assertEqual([call.args[1] for call in verify.call_args_list], ["verify", "light-http"])
        self.assertEqual(resync.read_json(self.pointer.read_bytes()), self.selected)
        self.assertEqual((self.candidate / "PREVIOUS-SELECTED.json").read_bytes(), self.previous)
        self.assertFalse((self.pointer.parent / ".xkore-selection.lock").exists())

    def test_newer_selection_is_preserved(self):
        self.pointer.write_bytes(self.previous + b" ")
        with patch.object(resync, "run") as verify:
            with self.assertRaisesRegex(ValueError, "Selection changed"):
                resync.activate(self.args)
        verify.assert_not_called()
        self.assertEqual(self.pointer.read_bytes(), self.previous + b" ")

    def test_changed_audit_is_refused(self):
        self.audit.write_bytes(self.audit.read_bytes() + b" ")
        with self.assertRaisesRegex(ValueError, "Activation seals"):
            resync.activate(self.args)
        self.assertEqual(self.pointer.read_bytes(), self.previous)

    def test_manager_refusal_preserves_the_pointer(self):
        with patch.object(resync, "run", side_effect=ValueError("Manager refused")):
            with self.assertRaisesRegex(ValueError, "Manager refused"):
                resync.activate(self.args)
        self.assertEqual(self.pointer.read_bytes(), self.previous)
        self.assertFalse((self.candidate / "PREVIOUS-SELECTED.json").exists())
        self.assertFalse((self.pointer.parent / ".xkore-selection.lock").exists())

    def test_light_resource_refusal_preserves_the_pointer(self):
        with patch.object(resync, "run", side_effect=[None, ValueError("Light resource refused")]):
            with self.assertRaisesRegex(ValueError, "Light resource refused"):
                resync.activate(self.args)
        self.assertEqual(self.pointer.read_bytes(), self.previous)
        self.assertFalse((self.candidate / "PREVIOUS-SELECTED.json").exists())


if __name__ == "__main__":
    unittest.main()
