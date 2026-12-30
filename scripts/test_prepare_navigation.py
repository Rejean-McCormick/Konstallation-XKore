"""Synthetic, offline tests: no EncyK collection, network, or owner code writes."""
from __future__ import annotations
import itertools
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from prepare_navigation import (generate, encode, sha, COMMIT, ROLES, parse, AUTHORITY)


def write(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    raw = encode(data)
    path.write_bytes(raw)
    return sha(raw)


def ref(n):
    return {"state_ref": "urn:kristal:state:synthetic-" + n,
            "logical_commitment": {"profile": COMMIT, "digest": "sha256:" + sha(n.encode())}}


def state(r, refs=(), members=()):
    return {"schema_version": "9.0", "artifact_type": "kristal_state_snapshot", **r,
            "references": list(refs), "members": list(members), "parents": []}


def marker():
    return {"publication_authorized": False, "canonical_admission": False}


def workspace(p, r, s):
    write(p / "kristal.workspace.json", {"format": "kristal.local-workspace/3.2.0",
          "state_ref": r["state_ref"], "title": "Synthetic " + r["state_ref"].split(":")[-1]})
    write(p / "PRIVATE_CANDIDATE.json", marker())
    return write(p / "build/v9/state-snapshot.json", s)


def fixture(root):
    collection = root / "collection"; collection.mkdir()
    federation = root / "federation"; federation.mkdir()
    audits = root / "audits"; audits.mkdir()
    deployments = root / "deployments"; deployments.mkdir()
    audit_path = audits / "audit.json"; federation_path = federation / "FEDERATION.json"
    profile = "f" * 64
    branches = []; ab = []; ds = []
    for n in range(1, 11):
        bid = f"unesco.mt1.{n:02d}"; did = f"concept{n}"; definition = sha(did.encode())
        reserve = f"concept{n + 100}"
        ds.extend([{"dossier_id": did, "branches": [bid], "state": "CURRENT_DEFINITION_HAS_BATCH",
                    "definition_sha256": definition, "title_fr": "Dossier " + str(n), "unique_selected_subjects": 1},
                   {"dossier_id": reserve, "branches": [bid], "state": "SCOPE_ONLY",
                    "definition_sha256": None, "title_fr": "Réserve " + str(n)}])
        ab.append({"branch_id": bid, "dossiers": 2, "current_definition_acquired": 1,
                   "closure_gates": {"documentary_first_pass": "CAMPAIGN_FIRST_PASS_COMPLETE_RESERVES_PRESERVED"},
                   "not_current_definition_acquired": [reserve], "batch_ids": [f"batch{n}"],
                   "documentary_missions": []})
    pairs = [{"branch_a": a["branch_id"], "branch_b": b["branch_id"],
              "observed_shared_external_qids": 1, "also_observed_in_foundation_candidates": 0, "sample": []}
             for a,b in itertools.combinations(ab,2)]
    audit_pin = write(audit_path, {"format": "encyk.branch-consolidation-readiness-audit/1", **marker(),
          "installed_reprojection_profile_sha256": profile, "branches": ab, "dossiers": ds,
          "candidate_external_identity_observations": {"pairs": pairs}})
    for n in range(1, 11):
        bid = f"unesco.mt1.{n:02d}"; did = f"concept{n}"; definition = sha(did.encode())
        batch = collection / "batches" / f"batch{n}"
        topic = batch / "candidate/topics/topic"; child_ws = topic / "PRIVATE_BUILD"; cr = ref(f"child-{n}")
        ns = f"synthetic:native:{n}"
        members = [{"artifact_id": "synthetic:" + v,
                    "logical_contract": {"id": k, "version": "11.0"},
                    "logical_commitment": {"profile": "synthetic", "digest": "sha256:" + sha(v.encode())}}
                   for k, v in ROLES.items()]
        child_state_sha = workspace(child_ws, cr, state(cr, members=members))
        child_state_path = (child_ws / "build/v9/state-snapshot.json").relative_to(collection).as_posix()
        # Actual source formats, but intentionally artificial payloads.
        graph = {"schema_version": "11.0", "artifact_type": "kristal_semantic_graph", "namespace_id": ns,
                 "graph_id": "synthetic-graph", "entities": ["KQ1", "KQ2"], "properties": ["KP31"],
                 "sources": ["KS1", "KS2"], "assertions": [
                     {"id": "KA1", "subject": "KQ1", "predicate": "KP31", "object": {"kind": "entity", "id": "KQ2"},
                      "sources": ["KS1"], "qualifiers": [{"predicate": "KP31", "object": {"kind": "entity", "id": "KQ2"}}]},
                     {"id": "KA2", "subject": "KQ1", "predicate": "KP31", "object": {"kind": "literal", "datatype": "string", "value": "not graphed"},
                      "sources": ["KS2"]}]}
        registry = {"namespace_id": ns, "identities": [{"id": q, "kind": k} for q,k in
                    [("KQ1","entity"),("KQ2","entity"),("KP31","property")]]}
        crosswalk = {"mappings": [{"local_ref": {"namespace_id": ns, "id": q}, "external_ref": {"system":"wikidata", "id":q[1:]},
                         "status": "candidate", "relation": "exactMatch"} for q in ("KQ1", "KQ2")]}
        payloads = {"graph": graph, "registry": registry, "crosswalk": crosswalk, "catalog": {"namespace_id": ns}}
        roles = {role: write(topic / (role + ".json"), payload) for role,payload in payloads.items()}
        write(topic / "lexical-observations.json", {"Q1": {"labels": {"fr": {"value": "Terme observé"}}}})
        rpin = write(batch / "receipt.json", {"format":"encyk.v10.private-batch/1", "publication_authorized":False,
                    "native_checks":"PASS", "batch_id":f"batch{n}", "dossier_definitions": {did:definition},
                    "files": {p.relative_to(batch).as_posix():sha(p.read_bytes()) for p in batch.rglob("*") if p.is_file()}})
        c = {"kind":"native", "batch_id":f"batch{n}", "dossier_id":did, "definition_sha256":definition,
             "state_ref":cr["state_ref"], "commitment":cr["logical_commitment"], "state_sha256":child_state_sha,
             "namespace_id":ns, "state_path":child_state_path, "receipt_path":(batch/"receipt.json").relative_to(collection).as_posix(),
             "receipt_sha256":rpin, "workspace_path":child_ws.relative_to(collection).as_posix(), "assertion_occurrences":2}
        proof_child = {"state_verification":"PASS", "logical_artifacts":4, "roles":roles,
                       "logical_commitment":c["commitment"], **{k:c[k] for k in
                       ("kind","state_sha256","state_ref","namespace_id","state_path","receipt_path","receipt_sha256")}}
        build_base = root / "original-parents" / f"p{n:02}"
        pr = ref(f"parent-{n}"); parent_ws = build_base / "parent"
        psha = workspace(parent_ws, pr, state(pr, refs=[cr]))
        bp = build_base / "BRANCHES.json"; vp = build_base / "VERIFICATION_DEMO.json"
        bp_sha = write(bp, {"format":"encyk.private-branch-demo/1", **marker(), "status":"BUILT_PRIVATE",
                       "collection":str(collection), "source_audit_sha256":audit_pin, "reprojection_profile_sha256":profile,
                       "branches":[{"branch_id":bid, **marker(), "status":"PRIVATE_FEDERATED_CANDIDATE",
                                    "parent_state_ref":pr["state_ref"], "parent_commitment":pr["logical_commitment"],
                                    "parent_state_sha256":psha, "parent_workspace":"parent",
                                    "parent_state_path":"parent/build/v9/state-snapshot.json", "children":[c]}]})
        vp_sha = write(vp, {"format":"encyk.private-branch-demo-verification/1", **marker(),
                       "state":"PASS_PRIVATE_TECHNICAL_CLOSURE", "build_report_sha256":bp_sha, "source_audit_sha256":audit_pin,
                       "branches":[{"branch_id":bid, **pr, "state_sha256":psha, "state_verification":"PASS",
                                    "reference_count":1, "children":[proof_child]}]})
        branches.append({"post":n, "branch_id":bid, "title":"Branche " + str(n), **pr, "dossiers":2,
                         "current_definition_acquired":1, "native_reference_count":1, "child_receipts_revalidated":1,
                         "native_parent_check":"PASS","source_audit_sha256":audit_pin,
                         "parent_workspace":str(parent_ws), "state_sha256":psha, "build_report":str(bp),
                         "build_report_sha256":bp_sha, "verification_report":str(vp),"verification_report_sha256":vp_sha})
    rr=ref("federation"); fsha=workspace(federation/"root", rr, state(rr, refs=[ref(f"parent-{n}") for n in range(1,11)]))
    fpin=write(federation_path, {"format":"encyk.private-ten-parent-federation/1", **marker(),
           "state":"PASS_PRIVATE_TECHNICAL_REFERENCE_TOPOLOGY", "native_framework_check":"PASS",
           "verified_parents":10,"reference_count":10,"identity_merge":False,"federated_query_qualified":False,
           "reprojection_profile_sha256":profile, "audit_sha256":audit_pin, "branches":branches,
           "federation_workspace":"root","federation_state_path":"root/build/v9/state-snapshot.json",
           "federation_state_sha256":fsha, **rr, "observed_candidate_links":{"pairs":pairs,"shared_pair_qid_occurrences":45}})
    return SimpleNamespace(collection=collection, federation=federation_path, audit=audit_path,
                           output=deployments/"new-nav", federation_sha256=fpin, xkore_repo=None, dossier=[])


class TestNavigation(unittest.TestCase):
    def with_fixture(self, fn):
        with tempfile.TemporaryDirectory() as d:
            p = Path(d).resolve()
            fn(fixture(p))

    def test_topology_and_optional_native_scope(self):
        def assess(a):
            a.dossier = ["concept1"]
            result=generate(a)
            self.assertEqual(result["catalogue_count"],12)
            self.assertEqual(result["verified_child_states"],10)
            pairs = parse((a.output/"catalog/00-federation/derived/edges.json").read_bytes())
            candidate = [e for e in pairs if e["predicate"]=="candidate_shared_qid_observations"]
            self.assertEqual(len(candidate),45)
            self.assertTrue(all(e["evidence"]["identity_equivalence"] is False for e in candidate))
            nodes = parse((a.output/"catalog/00-federation/derived/nodes.json").read_bytes())
            self.assertEqual(sum(n.get("navigationTarget", "").startswith("dossier-") for n in nodes), 1)
            self.assertEqual(sum(n["kind"]=="branch" and bool(n.get("navigationTarget")) for n in nodes), 10)
            self.assertEqual(sum(n["kind"]=="reserve" for n in nodes), 10)
            graphroot = a.output/"catalog/dossier-concept1"
            g=parse((graphroot/"derived/edges.json").read_bytes())
            m=parse((graphroot/"derived/manifest.json").read_bytes())
            self.assertEqual(len(g),1)
            self.assertEqual(g[0]["evidence"]["assertion_id"],"KA1")
            self.assertEqual(g[0]["evidence"]["qualifier_count"],1)
            self.assertEqual(m["coverage"]["literal_or_other_assertions_excluded_from_navigation"],1)
            self.assertEqual(m["authority"],AUTHORITY)
            for rel,h in m["canonical_input_sha256"].items():
                self.assertEqual(sha((graphroot/rel).read_bytes()),h)
            for rel,h in m["derived_output_sha256"].items():
                self.assertEqual(sha((graphroot/rel).read_bytes()),h)
        self.with_fixture(assess)

    def test_source_report_tamper(self):
        def assess(a):
            a.federation.write_bytes(a.federation.read_bytes()+b" ")
            with self.assertRaisesRegex(ValueError,"SHA-256 mismatch"):generate(a)
            self.assertFalse(a.output.exists())
        self.with_fixture(assess)

    def test_child_state_tamper(self):
        def assess(a):
            p=next(a.collection.glob("batches/*/candidate/topics/*/PRIVATE_BUILD/build/v9/state-snapshot.json"))
            p.write_bytes(p.read_bytes()+b" ")
            with self.assertRaisesRegex(ValueError,"SHA-256 mismatch"):generate(a)
            self.assertFalse(a.output.exists())
        self.with_fixture(assess)

    def test_link_refused(self):
        def assess(a):
            p=next(a.collection.glob("batches/*/candidate/topics/*/PRIVATE_BUILD/build/v9/state-snapshot.json"))
            q=p.with_name("moved.json")
            p.rename(q)
            try:p.symlink_to(q)
            except (OSError,NotImplementedError):self.skipTest("No symlink permission")
            with self.assertRaisesRegex(ValueError,"Linked owner path refused"):generate(a)
            self.assertFalse(a.output.exists())
        self.with_fixture(assess)


if __name__ == "__main__":
    unittest.main()
