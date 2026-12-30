"""Rebuild and audit a private current-reader generation using the owner tools."""

import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile


SCRIPTS = Path(__file__).resolve().parent
ROOT = SCRIPTS.parents[1]
R7_CATALOG = Path("PRIVATE-STATIC-CANDIDATE/private-site/data/catalog.json")
SELECTION = "konstellation.current-selection/1"
PLAN = "konstellation.xkore-activation/1"
COUNTS = {"repositories": 45, "kristals": 127, "scopes": 762,
          "graph_scopes": 462, "native_scopes": 300}


def need(condition, message):
    if not condition:
        raise ValueError(message)


def sha(data):
    return "sha256:" + hashlib.sha256(data).hexdigest()


def read_json(data):
    value = json.loads(data.decode("utf-8-sig"))
    need(isinstance(value, dict), "Expected a JSON object")
    return value


def json_bytes(value):
    return (json.dumps(value, ensure_ascii=False, indent=2) + "\n").encode("utf-8")


def write_bytes(stream, data):
    stream.write(data)
    stream.flush()
    os.fsync(stream.fileno())


def write_new(path, data):
    with path.open("xb") as stream:
        write_bytes(stream, data)


def owner_path(path, *, file=False):
    actual = path.resolve(strict=True)
    need(actual == path and (actual.is_file() if file else actual.is_dir()),
         f"Expected a regular owner {'file' if file else 'directory'}: {path}")
    return actual


def exact_output(path):
    for parent in path.parents:
        need(not (parent / ".git").exists(), "Output must be outside Git checkouts")
    need(path.resolve() == path, "Linked output refused")
    path.mkdir()


def pointer_bytes(path):
    raw = owner_path(path, file=True).read_bytes()
    data = read_json(raw)
    need(data.get("format") == SELECTION and data.get("publication_authorized") is False,
         "Existing private selection required")
    return raw


def run(log_dir, stage, command, *, cwd=ROOT):
    log = log_dir / (stage + ".log")
    env = {**os.environ, "GIT_NO_LAZY_FETCH": "1", "GIT_NO_REPLACE_OBJECTS": "1",
           "GIT_OPTIONAL_LOCKS": "0", "GIT_TERMINAL_PROMPT": "0"}
    args = [str(arg) for arg in command]
    print(f"{stage} | {log}", flush=True)
    with log.open("xb") as stream:
        stream.write((subprocess.list2cmdline(args) + "\n\n").encode("utf-8"))
        stream.flush()
        result = subprocess.run(args, cwd=cwd, env=env, stdout=stream,
                                stderr=subprocess.STDOUT)
    need(result.returncode == 0, f"{stage} failed (exit {result.returncode}). See {log}")


def py(*args):
    return [sys.executable, "-B", *args]


def candidate_selection(candidate):
    manifest_path = owner_path(candidate / "CURRENT-NATIVE.json", file=True)
    audit_path = owner_path(candidate / "AUDIT.json", file=True)
    manifest_bytes, audit_bytes = manifest_path.read_bytes(), audit_path.read_bytes()
    manifest, audit = read_json(manifest_bytes), read_json(audit_bytes)
    manifest_sha = sha(manifest_bytes)
    need(manifest.get("format") == "konstellation.current-native/1"
         and manifest.get("publication_authorized") is False
         and manifest.get("qualification") == "NOT_EVALUATED", "Private manifest required")
    need(audit.get("format") == "konstellation.current-native-audit/1"
         and audit.get("publication_authorized") is False
         and audit.get("qualification") == "NOT_EVALUATED"
         and audit.get("manifest_sha256") == manifest_sha
         and audit.get("registry_digest") == manifest.get("registry_digest")
         and all(audit.get(key) == count for key, count in COUNTS.items()),
         "Completed audit of 45 repositories and 762 ML6 scopes required")
    return {"format": SELECTION, "manifest": str(manifest_path), "sha256": manifest_sha,
            "audit_sha256": sha(audit_bytes), "publication_authorized": False}


def check_manifest_inputs(selection):
    data = owner_path(Path(selection["manifest"]), file=True).read_bytes()
    need(sha(data) == selection["sha256"], "Current manifest seal changed")
    manifest = read_json(data)
    files = {"registry_sha256": Path(manifest["registry"]),
             "inventory_sha256": Path(manifest["run"]) / "FINAL-INVENTORY.json"}
    for key, file in files.items():
        need(sha(owner_path(file, file=True).read_bytes()) == manifest[key],
             f"Manifest input seal changed: {file.name}")
    return manifest


def prepare(args, registry, light_run, previous_sha):
    out = args.out
    inventory = owner_path(light_run / "FINAL-INVENTORY.json", file=True)
    light_scripts = args.light / "scripts/final-ml6"
    inventory_sha = sha(inventory.read_bytes())
    run(out, "light-http", py(light_scripts / "test_http.py", light_run))
    need(sha(inventory.read_bytes()) == inventory_sha, "Light inventory changed during HTTP checks")
    manifest = out / "CURRENT-NATIVE.json"
    run(out, "prepare", py(args.owner_full / "scripts/current-native/prepare.py",
                           "--manager", args.manager, "--light", args.light,
                           "--clones", args.clones, "--registry", registry,
                           "--run", light_run, "--out", manifest,
                           "--inventory-sha", inventory_sha.removeprefix("sha256:")))
    run(out, "audit", [args.node, SCRIPTS / "audit.mjs", manifest,
                       sha(manifest.read_bytes()), out / "AUDIT.json"])
    selection = candidate_selection(out)
    check_manifest_inputs(selection)
    plan = {"format": PLAN, "previous_sha256": previous_sha, "selection": selection,
            "target": str(args.selection)}
    write_new(out / "ACTIVATION.json", json_bytes(plan))
    print(f"READY FOR EXPLICIT ACTIVATION | {out}", flush=True)


def build_light(args):
    owner = ["-m", "kristal_manager.current_federation"]
    registry = args.registry
    if args.capture_from:
        registry = args.out / "REGISTRY.json"
        run(args.out, "manager-capture", py(*owner, "capture", "--clones", args.clones,
            "--previous", args.capture_from, "--out", registry), cwd=args.manager)
    else:
        run(args.out, "manager-verify", py(*owner, "verify", "--clones", args.clones,
            "--registry", registry), cwd=args.manager)

    scripts = args.light / "scripts"
    native, r9, finish, final = (args.out / name for name in ("native", "r9", "finish", "final"))
    run(args.out, "light-native", py(scripts / "federated-current.py", "--manager", args.manager,
        "--clones", args.clones, "--registry", registry, "--out", native, "--node", args.node))
    run(args.out, "light-r9", [args.node, scripts / "project-current-ml6.mjs", native,
        args.r7_run / R7_CATALOG, args.r7_catalog_sha256, r9 / "CURRENT-LIGHT",
        "--refresh-documentary"])
    run(args.out, "light-finish", [args.node, scripts / "finish-r9/finish.mjs",
        r9, args.r7_run, args.clones, finish, "--current", registry, sha(registry.read_bytes())])
    finish_sha = sha((finish / "FINISH-RECEIPT.json").read_bytes())
    run(args.out, "light-finish-http", [args.node, scripts / "finish-r9/check-http.mjs", finish])
    final_args = ["--manager", args.manager, "--light", args.light, "--dik", args.dik,
                  "--clones", args.clones, "--r9", finish, "--out", final, "--node", args.node,
                  "--registry", registry, "--r9-receipt-sha256", finish_sha]
    for key in ("v5", "v6", "r7"):
        value = getattr(args, key)
        if value is not None:
            final_args.extend(("--" + key, value))
    run(args.out, "light-final", py(scripts / "final-ml6/final_batch.py", *final_args))
    return registry, final


def activate(args):
    candidate = owner_path(args.candidate)
    target = args.selection
    plan = read_json(owner_path(candidate / "ACTIVATION.json", file=True).read_bytes())
    selection = candidate_selection(candidate)
    need(plan.get("format") == PLAN and Path(plan["target"]) == target
         and plan.get("selection") == selection, "Activation seals or selection target changed")
    old_sha = plan["previous_sha256"]

    owner_path(target.parent)
    lock = target.parent / ".xkore-selection.lock"
    lock.mkdir()
    try:
        previous = pointer_bytes(target)
        need(sha(previous) == old_sha, "Selection changed since preparation")
        # Reuse the startup gate immediately before switching the pointer.
        manifest = check_manifest_inputs(selection)
        log_dir = Path(tempfile.mkdtemp(prefix="activation-", dir=candidate))
        run(log_dir, "verify", py(SCRIPTS / "recheck.py",
                                  selection["manifest"], selection["sha256"]))
        run(log_dir, "light-http", py(Path(manifest["light"]) / "scripts/final-ml6/test_http.py",
                                      manifest["run"]))
        need(candidate_selection(candidate) == selection, "Candidate changed during activation")
        check_manifest_inputs(selection)
        backup = candidate / "PREVIOUS-SELECTED.json"
        if backup.exists():
            need(owner_path(backup, file=True).read_bytes() == previous,
                 "Previous selection backup differs")
        else:
            write_new(backup, previous)
        staged = None
        try:
            with tempfile.NamedTemporaryFile(dir=target.parent, prefix=".xkore-selection-",
                                             suffix=".tmp", delete=False) as stream:
                staged = Path(stream.name)
                write_bytes(stream, json_bytes(selection))
            need(pointer_bytes(target) == previous, "Selection changed during activation")
            os.replace(staged, target)
        finally:
            if staged is not None:
                staged.unlink(missing_ok=True)
    finally:
        lock.rmdir()
    print(f"ACTIVATED | {target}", flush=True)
    print(f"PREVIOUS SELECTION | {backup}", flush=True)


def absolute(value):
    return Path(os.path.abspath(value))


def hash_arg(value):
    if not re.fullmatch(r"sha256:[a-f0-9]{64}", value):
        raise argparse.ArgumentTypeError("Expected sha256: followed by 64 lowercase hex digits")
    return value


def parse_args():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="action", required=True)
    build = commands.add_parser("build", help="Build Light and audit XKore in a fresh directory")
    seal = commands.add_parser("prepare", help="Audit an already built Light generation")
    select = commands.add_parser("activate", help="Explicitly activate an audited candidate")
    local = os.environ.get("LOCALAPPDATA")
    default = absolute(Path(local) / "Konstellation/current-native/SELECTED.json") if local else None
    for command in (build, seal, select):
        command.add_argument("--selection", type=absolute, default=default, required=default is None)
    for command in (build, seal):
        for key in ("manager", "light", "owner-full", "clones", "node", "out"):
            command.add_argument("--" + key, type=absolute, required=True)
    source = build.add_mutually_exclusive_group(required=True)
    source.add_argument("--registry", type=absolute, help="Reuse an existing verified registry")
    source.add_argument("--capture-from", type=absolute, help="Explicit capture from a previous registry")
    build.add_argument("--r7-catalog-sha256", type=hash_arg, required=True)
    for key in ("r7-run", "dik"):
        build.add_argument("--" + key, type=absolute, required=True)
    for key in ("v5", "v6", "r7"):
        build.add_argument("--" + key, type=absolute)
    seal.add_argument("--registry", type=absolute, required=True)
    seal.add_argument("--light-run", type=absolute, required=True)
    select.add_argument("--candidate", type=absolute, required=True)
    return parser.parse_args()


def main():
    args = parse_args()
    try:
        if args.action == "activate":
            activate(args)
            return 0
        previous_sha = sha(pointer_bytes(args.selection))
        for key in ("manager", "light", "owner_full", "clones"):
            owner_path(getattr(args, key))
        owner_path(args.node, file=True)
        exact_output(args.out)
        registry, light_run = build_light(args) if args.action == "build" else (args.registry, args.light_run)
        prepare(args, owner_path(registry, file=True), owner_path(light_run), previous_sha)
        return 0
    except (OSError, ValueError, KeyError, TypeError) as error:
        print(f"STOP XKORE RESYNC | {error}", file=sys.stderr, flush=True)
        return 1


if __name__ == "__main__":
    sys.exit(main())
