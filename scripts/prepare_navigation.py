"""Project the exact verified private EncyK ten-parent federation for local XKore.

This reads immutable/source files, verifies report/state/receipt pins and creates
a disposable *derived* catalogue. It is neither a Kit build nor a canonical
consolidation. All domain claims and external mappings remain unqualified.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import shutil
import stat
import tempfile
from pathlib import Path

HEX = re.compile(r"[a-f0-9]{64}\Z")
QID = re.compile(r"Q[1-9][0-9]*\Z")
KQ = re.compile(r"KQ[1-9][0-9]*\Z")
KP = re.compile(r"KP[1-9][0-9]*\Z")
KA = re.compile(r"KA[1-9][0-9]*\Z")
KS = re.compile(r"KS[1-9][0-9]*\Z")
DID = re.compile(r"concept[0-9]+\Z")
BRANCH = re.compile(r"unesco\.mt[0-9]+\.[0-9]+\Z")
COMMIT = "kristal.state-commitment/jcs-sha256-v1"
ROLES = {
    "kristal.v11.identity-registry": "registry",
    "kristal.v11.semantic-graph": "graph",
    "kristal.v11.external-crosswalk": "crosswalk",
    "kristal.v11.dictionary-catalog": "catalog",
}
MAX_SOURCE = 64 * 1024 * 1024
MAX_GRAPH = 10 * 1024 * 1024
MAX_NODES = 100000
MAX_EDGES = 200000
AUTHORITY = "PRIVATE_NONCANONICAL_DERIVED_NAVIGATION"


def need(value, message):
    if not value:
        raise ValueError(message)


def sha(raw: bytes):
    return hashlib.sha256(raw).hexdigest()


def require_hash(value):
    need(isinstance(value, str) and HEX.fullmatch(value), "Invalid SHA-256 pin")
    return value


def no_duplicate_keys(rows):
    result = {}
    for key, value in rows:
        need(key not in result, "Duplicate JSON key: " + key)
        result[key] = value
    return result


def parse(raw):
    return json.loads(raw.decode("utf-8-sig"), object_pairs_hook=no_duplicate_keys,
                      parse_constant=lambda value: (_ for _ in ()).throw(ValueError("Non-finite JSON: " + value)))


def encode(value):
    return (json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":"),
                       allow_nan=False) + "\n").encode("utf-8")


def absolute(value, is_dir=False):
    p = Path(value)
    need(p.is_absolute() and ".." not in p.parts, "Absolute, lexical owner path required: " + str(p))
    # Refuse symlinks and Windows junction/reparse points, including parents.
    for component in reversed([p, *p.parents]):
        info = component.lstat()
        attrs = getattr(info, "st_file_attributes", 0)
        need(not stat.S_ISLNK(info.st_mode) and not attrs & getattr(stat, "FILE_ATTRIBUTE_REPARSE_POINT", 0x400),
             "Linked owner path refused: " + str(component))
    need((p.is_dir() if is_dir else p.is_file()), "Missing owner path: " + str(p))
    return p.resolve(strict=True)


def inside(root, name, is_dir=False):
    need(isinstance(name, str) and 0 < len(name) <= 1500, "Missing relative path")
    parts = name.split("/")
    need(all(part not in ("", ".", "..") and not re.search(r'[\\:\x00<>|"?*]', part)
             and not part.endswith((" ", ".")) for part in parts), "Unsafe resource path: " + name)
    p = absolute(root.joinpath(*parts), is_dir)
    need(p.is_relative_to(root), "Resource outside authorized root: " + name)
    return p


def bytes_read(path, expected=None, max_bytes=MAX_SOURCE):
    p = absolute(path)
    size = p.stat().st_size
    need(size <= max_bytes, "Resource exceeds read budget: " + str(p))
    with p.open("rb") as f:
        raw = f.read(max_bytes + 1)
    need(len(raw) == size and len(raw) <= max_bytes, "Resource changed while reading: " + str(p))
    if expected is not None:
        need(sha(raw) == require_hash(expected), "SHA-256 mismatch: " + str(p))
    return raw


def private(doc):
    need(doc.get("publication_authorized") is False and doc.get("canonical_admission") is False,
         "Private authority marker missing")


def index(rows, key):
    result = {}
    for row in rows:
        k = row[key]
        need(k not in result, "Duplicate " + key + ": " + str(k))
        result[k] = row
    return result


def commitment(value):
    need(isinstance(value, dict) and set(value) == {"profile", "digest"} and value["profile"] == COMMIT
         and isinstance(value["digest"], str) and value["digest"].startswith("sha256:"),
         "Unsupported state commitment")
    require_hash(value["digest"][7:])
    return value


def ref(value, commit_key="logical_commitment"):
    need(isinstance(value["state_ref"], str) and value["state_ref"].startswith("urn:kristal:state:"),
         "Invalid state reference")
    return {"state_ref": value["state_ref"], "logical_commitment": commitment(value[commit_key])}


def refs_equal(actual, expected):
    need(isinstance(actual, list) and all(set(r) == {"state_ref", "logical_commitment"} for r in actual),
         "Unexpected state reference shape")
    aa = index([ref(r) for r in actual], "state_ref")
    ee = index([ref(r) for r in expected], "state_ref")
    need(aa == ee, "State reference closure differs")


def verify_state(raw, expected, *, parent):
    data = parse(raw)
    need(data.get("schema_version") == "9.0" and data.get("artifact_type") == "kristal_state_snapshot"
         and ref(data) == expected and data.get("parents") == [], "Native state boundary mismatch")
    need(isinstance(data.get("members"), list) and isinstance(data.get("references"), list),
         "Malformed native state")
    if parent:
        need(not data["members"], "Parent is no longer a reference-only topology")
    else:
        need(not data["references"] and len(data["members"]) == 4, "Child member topology differs")
        roles = {m["logical_contract"]["id"] for m in data["members"]}
        need(roles == set(ROLES) and all(m["logical_contract"]["version"] == "11.0" for m in data["members"]),
             "Child semantic contract mismatch")
    return data


class Inputs:
    """Cache exact bytes only for modest proof/receipt metadata during preparation."""
    def __init__(self, collection):
        self.collection = collection
        self.receipts = {}
        self.children = {}
        self.read_pins = {}

    def read(self, path, expected=None, limit=MAX_SOURCE):
        path = absolute(path)
        b = bytes_read(path, expected, limit)
        h = sha(b)
        need(self.read_pins.get(path, h) == h, "Source changed during preparation: " + str(path))
        self.read_pins[path] = h
        return b

    def receipt(self, child):
        name, expected = child["receipt_path"], child["receipt_sha256"]
        if name not in self.receipts:
            path = inside(self.collection, name)
            raw = self.read(path, expected)
            rec = parse(raw)
            need(rec.get("publication_authorized") is False and isinstance(rec.get("files"), dict)
                 and len(rec["files"]) <= 200000, "Private receipt contract differs")
            self.receipts[name] = path, raw, rec
        path, raw, rec = self.receipts[name]
        need(sha(raw) == expected, "Receipt proof mismatch")
        return path, raw, rec

    def read_receipt_file(self, receipt_path, receipt, owning_file):
        owning_file = absolute(owning_file)
        need(owning_file.is_relative_to(receipt_path.parent), "Child outside owning receipt")
        rel = owning_file.relative_to(receipt_path.parent).as_posix()
        pin = receipt["files"].get(rel)
        require_hash(pin)
        need(inside(receipt_path.parent, rel) == owning_file, "Receipt path differs")
        return self.read(owning_file, pin)

    def verify_child(self, c, proof):
        fields = {
            "state_sha256": "state_sha256", "state_ref": "state_ref", "logical_commitment": "commitment",
            "namespace_id": "namespace_id", "state_path": "state_path", "receipt_sha256": "receipt_sha256",
            "receipt_path": "receipt_path", "kind": "kind",
        }
        need(proof.get("state_verification") == "PASS" and proof.get("logical_artifacts") == 4
             and all(proof.get(k) == c.get(v) for k, v in fields.items()), "Child verification proof differs")
        workspace = inside(self.collection, c["workspace_path"], True)
        sp = inside(self.collection, c["state_path"])
        need(workspace.name == "PRIVATE_BUILD" and sp == workspace / "build/v9/state-snapshot.json",
             "Unexpected child workspace/state path")
        rp, receipt_raw, receipt = self.receipt(c)
        need(receipt.get("native_checks") == "PASS", "Receipt native checks did not pass")
        # These pin exact state and marker bytes, not a new full corpus/file scan.
        state_raw = self.read_receipt_file(rp, receipt, sp)
        need(sha(state_raw) == c["state_sha256"], "Child state hash differs")
        state = verify_state(state_raw, ref(c, "commitment"), parent=False)
        marker_bytes = self.read_receipt_file(rp, receipt, workspace / "PRIVATE_CANDIDATE.json")
        private(parse(marker_bytes))
        wsraw = self.read_receipt_file(rp, receipt, workspace / "kristal.workspace.json")
        verify_workspace(wsraw, state)
        need(c["kind"] in ("native", "documentary") and isinstance(c["namespace_id"], str),
             "Unexpected child kind/namespace")
        if c["kind"] == "native":
            need(receipt.get("format") == "encyk.v10.private-batch/1"
                 and receipt.get("batch_id") == c["batch_id"]
                 and receipt.get("dossier_definitions", {}).get(c["dossier_id"]) == c["definition_sha256"],
                 "Native dossier proof differs")
        else:
            need(c["attribution"] == "BATCH_SCOPE_ONLY" and receipt.get("mission_id") == c["mission_id"]
                 and c["selected_version"] == receipt.get("version_sha256") and c["selected_version"] != "original"
                 and c["original_receipt_sha256"] == receipt.get("original_receipt_sha256"),
                 "Documentary candidate not exact alternative")
        self.children[c["state_path"]] = {"workspace": workspace, "state_raw": state_raw, "state": state,
                                            "workspace_raw": wsraw, "marker_raw": marker_bytes,
                                            "receipt_path": rp, "receipt": receipt, "receipt_raw": receipt_raw,
                                            "child": c, "proof": proof}

    def recheck(self):
        for p, h in self.read_pins.items():
            bytes_read(p, h)


def verify_workspace(raw, state):
    doc = parse(raw)
    need(doc.get("format") == "kristal.local-workspace/3.2.0" and doc.get("state_ref") == state["state_ref"]
         and isinstance(doc.get("title"), str) and 0 < len(doc["title"]) <= 300,
         "Workspace descriptor not compatible with selected state")
    return doc


def text(value, limit=300):
    s = " ".join(str(value).split()).replace("\x00", "")
    need(bool(s), "Empty presentation text")
    return s[:limit]


def stable(prefix, *values):
    return prefix + ":" + sha(encode(list(values)))[:32]


class View:
    def __init__(self):
        self.nodes = {}
        self.edges = {}

    def node(self, id, label, kind, description, *, target=None, aliases=()):
        need(id not in self.nodes, "Duplicate derived node: " + id)
        self.nodes[id] = {"id": id, "label": text(label), "kind": kind, "description": text(description, 500)}
        if target is not None:
            need(re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_.-]{0,119}", target), "Invalid catalogue target")
            self.nodes[id]["navigationTarget"] = target
        if aliases:
            self.nodes[id]["aliases"] = list(dict.fromkeys(text(a, 300) for a in aliases if a and str(a).strip()))[:16]
        return id

    def edge(self, source, target, predicate, evidence, *, suffix=""):
        need(source in self.nodes and target in self.nodes, "Missing derived endpoint")
        id = stable("edge", source, target, predicate, suffix)
        need(id not in self.edges, "Duplicate derived edge")
        need(len(json.dumps(evidence, ensure_ascii=False)) <= 2000, "Evidence record over reader budget")
        self.edges[id] = {"id": id, "from": source, "to": target, "predicate": predicate,
                          "kind": "derived_private_observation", "evidence": evidence}

    def write(self, dst):
        need(len(self.nodes) <= MAX_NODES and len(self.edges) <= MAX_EDGES, "Derived graph exceeds node/edge budget")
        raw_nodes, raw_edges = encode(list(self.nodes.values())), encode(list(self.edges.values()))
        need(max(len(raw_nodes), len(raw_edges)) <= MAX_GRAPH, "Derived graph exceeds file budget")
        (dst / "nodes.json").write_bytes(raw_nodes)
        (dst / "edges.json").write_bytes(raw_edges)
        return {"derived/nodes.json": sha(raw_nodes), "derived/edges.json": sha(raw_edges)}


KIND_LABELS = {
    "federation": "Fédération privée", "branch": "Branche", "dossier": "Dossier acquis",
    "reserve": "Dossier en réserve", "native_child": "Kristal natif candidat",
    "documentary_child": "Kristal documentaire candidat", "native_entity_candidate": "Entité native candidate",
}
PREDICATE_LABELS = {
    "references_parent": "Référence structurelle vers une branche",
    "references_child": "Référence structurelle vers un Kristal candidat",
    "contains_dossier": "Dossier éditorial de la branche",
    "contains_reserve": "Dossier en réserve de la branche",
    "native_dossier_state": "État natif candidat du dossier",
    "candidate_shared_qid_observations": "QID communs observés · rapprochement candidat",
}


def dossier_id(branch, did):
    return "dossier:" + branch + ":" + did


def branch_id(branch):
    return "branch:" + branch


def add_dossier(view, branch, d, audit_pin, selected=()):
    acquired = d["state"] == "CURRENT_DEFINITION_HAS_BATCH"
    kind = "dossier" if acquired else "reserve"
    did = d["dossier_id"]
    dest = view.node(dossier_id(branch, did), (d.get("title_fr") or d.get("title") or did) +
                     ("" if acquired else " · en réserve"), kind,
                     f"Dossier éditorial {did} · {'acquis' if acquired else 'en réserve'} · "
                     f"{d.get('unique_selected_subjects', 0)} sujets sélectionnés. Pas une identité sémantique.",
                     target=("dossier-" + did if did in selected else None), aliases=(did, d.get("title")))
    view.edge(branch_id(branch), dest, "contains_dossier" if acquired else "contains_reserve", {
        "authority": "EDITORIAL_DOSSIER_INVENTORY_ONLY", "audit_sha256": audit_pin, "dossier_id": did,
        "branch_id": branch, "state": d["state"], "definition_sha256": d["definition_sha256"],
    })
    return dest


def add_branch(view, b):
    branch = b["branch_id"]
    return view.node(branch_id(branch), b["title"], "branch",
                     f"{b['current_definition_acquired']}/{b['dossiers']} dossiers acquis · {branch} · "
                     f"{b['native_reference_count']} références natives privées. Scope non canonique.",
                     target=f"{b['post']:02d}-" + branch.replace(".", "-"), aliases=(branch,))


def add_shared(view, pair, federation_pin):
    a, b = pair["branch_a"], pair["branch_b"]
    count = pair["observed_shared_external_qids"]
    need(type(count) is int and count >= 0, "Invalid candidate aggregate")
    if count:
        view.edge(branch_id(a), branch_id(b), "candidate_shared_qid_observations", {
            "authority": "OBSERVED_EXTERNAL_QID_CANDIDATES_ONLY", "identity_equivalence": False,
            "federation_report_sha256": federation_pin, "branch_a": a, "branch_b": b,
            "shared_external_qid_count": count,
            "also_in_foundation_candidates": pair["also_observed_in_foundation_candidates"],
        })


def write_scope(stage, sid, view, wsraw, state_raw, marker_raw, pins, preferred_kind, *, extra=None, predicate_labels=None):
    dst = stage / "catalog" / sid
    (dst / "build/v9").mkdir(parents=True)
    (dst / "derived").mkdir()
    (dst / "pins").mkdir()
    inputs = {"kristal.workspace.json": wsraw, "build/v9/state-snapshot.json": state_raw,
              "PRIVATE_CANDIDATE.json": marker_raw, **{"pins/" + k: v for k, v in pins.items()}}
    need(len(inputs) <= 64, "Reader input count over budget")
    for rel, raw in inputs.items():
        need(len(raw) <= MAX_SOURCE, "Reader input file over budget")
        (dst / rel).write_bytes(raw)
    out_hash = view.write(dst / "derived")
    manifest = {"format": "encyk.xkore-private-navigation/1", "noncanonical": True, "rebuildable": True,
                "publication_authorized": False, "canonical_admission": False, "identity_equivalence": False,
                "authority": AUTHORITY, "snapshot_only": True,
                "navigation_semantics": ("single_native_candidate_entity_assertion_projection" if extra else
                                         "reference_topology_and_candidate_links"),
                "canonical_input_sha256": {p: sha(b) for p, b in inputs.items()},
                "derived_output_sha256": out_hash, "counts": {"nodes": len(view.nodes), "edges": len(view.edges)}}
    if extra is not None:
        manifest["coverage"] = extra
    manifest_bytes = encode(manifest)
    need(len(manifest_bytes) <= 128 * 1024, "Reader manifest over budget")
    (dst / "derived/manifest.json").write_bytes(manifest_bytes)
    kinds = {n["kind"] for n in view.nodes.values()}
    predicates = {e["predicate"] for e in view.edges.values()}
    labels = {**PREDICATE_LABELS, **(predicate_labels or {})}
    model = {"type": "node-edge-json/1", "manifest": "derived/manifest.json",
             "manifestSha256": sha(manifest_bytes), "nodes": "derived/nodes.json", "edges": "derived/edges.json",
             "presentation": {"preferredKind": preferred_kind,
                 "kindLabels": {k: KIND_LABELS[k] for k in sorted(kinds)},
                 "predicateLabels": {p: labels[p] for p in sorted(predicates) if p in labels},
                 "featuredKinds": [preferred_kind]}}
    return model, {"id": sid, "title": parse(wsraw)["title"], "nodes": len(view.nodes), "edges": len(view.edges),
                   "manifest_sha256": sha(manifest_bytes), **({"coverage": extra} if extra else {})}


def selected_dossier_view(inputs, source, dossier):
    """One exact native state only, not a branch-wide merge; literal claims excluded."""
    c, proof, w = source["child"], source["proof"], source["workspace"]
    rp, receipt = source["receipt_path"], source["receipt"]
    payloads, pinned = {}, {"receipt.json": source["receipt_raw"]}
    for member in source["state"]["members"]:
        role = ROLES[member["logical_contract"]["id"]]
        raw = inputs.read_receipt_file(rp, receipt, w.parent / (role + ".json"))
        need(sha(raw) == proof["roles"][role], "Native payload differs from verified proof")
        payloads[role] = parse(raw)
        pinned[role + ".json"] = raw
    graph = payloads["graph"]
    ns = c["namespace_id"]
    registry = payloads["registry"]
    cross = payloads["crosswalk"]
    catalog = payloads["catalog"]
    need(graph.get("schema_version") == "11.0" and graph.get("artifact_type") == "kristal_semantic_graph"
         and registry["namespace_id"] == graph["namespace_id"] == catalog["namespace_id"] == ns,
         "Native topic graph namespace mismatch")
    need(isinstance(cross.get("mappings"), list), "Native crosswalk absent")
    entities, props = set(graph["entities"]), set(graph["properties"])
    need(len(entities) == len(graph["entities"]) and all(KQ.fullmatch(q) for q in entities)
         and len(props) == len(graph["properties"]) and all(KP.fullmatch(q) for q in props),
         "Native graph entity/property IDs invalid")
    identities = index(registry["identities"], "id")
    need(all(identities.get(q, {}).get("kind") == "entity" for q in entities)
         and all(identities.get(p, {}).get("kind") == "property" for p in props),
         "Unregistered native entity/property")
    by_local = {}
    for m in cross["mappings"]:
        local = m.get("local_ref", {})
        ext = m.get("external_ref", {})
        need(local.get("namespace_id") == ns and m.get("status") == "candidate", "Crosswalk candidate scope differs")
        if local.get("id") in entities and m.get("relation") == "exactMatch" and ext.get("system") == "wikidata":
            need(local["id"] not in by_local and QID.fullmatch(ext.get("id", "")), "Ambiguous candidate QID")
            by_local[local["id"]] = ext["id"]
    lexical_path = w.parent / "lexical-observations.json"
    rellex = lexical_path.relative_to(rp.parent).as_posix()
    lexical = {}
    if rellex in receipt["files"]:
        lexraw = inputs.read_receipt_file(rp, receipt, lexical_path)
        lexical = parse(lexraw)
        pinned["lexical-observations.json"] = lexraw
    view = View()
    for q in sorted(entities):
        ext = by_local.get(q)
        vals = lexical.get(ext, {}).get("labels", {}) if ext else {}
        label = None
        lang = None
        for l in ("fr", "en"):
            cell = vals.get(l)
            if isinstance(cell, dict) and isinstance(cell.get("value"), str) and cell["value"].strip():
                label, lang = cell["value"], l
                break
        # Lexical observations remain an external presentation candidate.
        if label:
            label += (" [EN]" if lang == "en" else "") + " · " + ext
        else:
            label = (ext + " · libellé non acquis") if ext else (q + " · libellé non acquis")
        view.node("native:" + ns + ":" + q, label, "native_entity_candidate",
                  f"Identifiant local {q} ; espace {ns}. "
                  f"QID {ext or 'non disponible'}, rapprochement non admis. "
                  "Libellé externe observé, le cas échéant.", aliases=(q, ext))
    seen = set()
    excluded, qualified_edges = 0, 0
    for a in graph["assertions"]:
        aid, sub, pred = a["id"], a["subject"], a["predicate"]
        need(KA.fullmatch(aid) and aid not in seen and sub in entities and pred in props,
             "Unregistered or duplicate native assertion")
        seen.add(aid)
        obj = a["object"]
        if obj["kind"] != "entity":
            excluded += 1
            continue
        target = obj["id"]
        need(target in entities and isinstance(a["sources"], list) and all(KS.fullmatch(s) for s in a["sources"]),
             "Invalid native entity assertion")
        qualifiers = a.get("qualifiers", [])
        # Exact payload stays present in the pinned graph. Never silently discard
        # context or reinterpret the observed relation as an unqualified fact.
        evidence = {"authority": "NATIVE_CANDIDATE_ASSERTION_OBSERVATION", "assertion_id": aid,
                    "derived_assertion_json_sha256": sha(encode(a)), "namespace_id": ns, "graph_id": graph["graph_id"],
                    "graph_sha256": sha(pinned["graph.json"]), "native_predicate": pred,
                    "source_count": len(a["sources"]), "qualifier_count": len(qualifiers),
                    "locator": "pins/graph.json", "canonical_admission": False}
        if len(json.dumps(a["sources"], ensure_ascii=False)) < 400:
            evidence["source_ids"] = a["sources"]
        if len(json.dumps(qualifiers, ensure_ascii=False)) < 600:
            evidence["qualifiers"] = qualifiers
        view.edge("native:" + ns + ":" + sub, "native:" + ns + ":" + target,
                  pred[1:], evidence, suffix=aid)
        if qualifiers:
            qualified_edges += 1
    need(view.edges, "Selected dossier has no representable entity-edge assertions")
    return view, pinned, {
        "semantic_scope": "EXACT_SINGLE_NATIVE_CANDIDATE", "dossier_id": dossier["dossier_id"],
        "namespace_id": ns, "declared_assertions": len(graph["assertions"]),
        "entity_assertion_edges": len(view.edges), "entity_edges_with_qualifiers": qualified_edges,
        "literal_or_other_assertions_excluded_from_navigation": excluded,
        "identity_equivalence": False, "lexical_authority": "EXTERNAL_OBSERVATION_ONLY",
    }


def generate(args):
    collection = absolute(args.collection, True)
    federation_path, audit_path = absolute(args.federation), absolute(args.audit)
    output = Path(args.output)
    need(output.is_absolute() and ".." not in output.parts and not output.exists(), "Output must be new and absolute")
    dest_parent = absolute(output.parent, True)
    output = dest_parent / output.name
    excluded_roots = [collection, federation_path.parent, audit_path.parent]
    if args.xkore_repo:
        xkore_repo = absolute(args.xkore_repo, True)
        need((xkore_repo / "server/integrations/kristal-local-v10.mjs").is_file(), "XKore local adapter absent")
        excluded_roots.append(xkore_repo)
    need(not any(output.is_relative_to(r) or r.is_relative_to(output) for r in excluded_roots),
         "Catalogue must be disposable and outside all owner/source directories")
    inputs = Inputs(collection)
    fr = inputs.read(federation_path, args.federation_sha256)
    federation = parse(fr)
    private(federation)
    need(federation.get("format") == "encyk.private-ten-parent-federation/1"
         and federation.get("state") == "PASS_PRIVATE_TECHNICAL_REFERENCE_TOPOLOGY"
         and federation.get("native_framework_check") == "PASS" and federation.get("verified_parents") == 10
         and federation.get("reference_count") == 10 and federation.get("identity_merge") is False
         and federation.get("federated_query_qualified") is False, "Unverified private federation")
    ar = inputs.read(audit_path, federation["audit_sha256"])
    audit = parse(ar)
    private(audit)
    need(audit.get("format") == "encyk.branch-consolidation-readiness-audit/1"
         and audit.get("installed_reprojection_profile_sha256") == federation["reprojection_profile_sha256"],
         "Audit/profile mismatch")
    bmap = index(federation["branches"], "branch_id")
    amap = index(audit["branches"], "branch_id")
    need(len(bmap) == 10 and set(bmap) == set(amap) and all(BRANCH.fullmatch(k) for k in bmap)
         and {b["post"] for b in bmap.values()} == set(range(1, 11)), "Unexpected federation branch scope")
    dossiers = index(audit["dossiers"], "dossier_id")
    need(all(DID.fullmatch(k) and set(d["branches"]) & set(bmap) for k, d in dossiers.items()),
         "Unexpected dossier identity or membership")
    root_dir = inside(federation_path.parent, federation["federation_workspace"], True)
    root_state = inside(federation_path.parent, federation["federation_state_path"])
    need(root_state == root_dir / "build/v9/state-snapshot.json", "Unexpected root state path")
    root_raw = inputs.read(root_state, federation["federation_state_sha256"])
    root_doc = verify_state(root_raw, ref(federation), parent=True)
    refs_equal(root_doc["references"], list(bmap.values()))
    root_ws = inputs.read(root_dir / "kristal.workspace.json")
    verify_workspace(root_ws, root_doc)
    root_marker = inputs.read(root_dir / "PRIVATE_CANDIDATE.json")
    private(parse(root_marker))
    bpairs = federation["observed_candidate_links"]["pairs"]
    need(bpairs == audit["candidate_external_identity_observations"]["pairs"], "Candidate observations differ from audit")
    pair_ids = [tuple(sorted((p["branch_a"], p["branch_b"]))) for p in bpairs]
    need(len(pair_ids) == len(set(pair_ids)) == 45 and all(a != b and a in bmap and b in bmap for a, b in pair_ids),
         "Candidate pair topology mismatch")
    need(federation["observed_candidate_links"]["shared_pair_qid_occurrences"] ==
         sum(p["observed_shared_external_qids"] for p in bpairs), "Candidate count mismatch")
    base_pins = {"FEDERATION.json": fr, "AUDIT_CONSOLIDATION.json": ar}
    branches = {}
    # Rebind previously verified exact source receipts and reference states. Do not
    # re-run native Kit verification or scan any corpus/database.
    for b in sorted(bmap.values(), key=lambda v: v["post"]):
        branch = b["branch_id"]
        print("Verification branche:", branch, flush=True)
        need(b.get("native_parent_check") == "PASS", "Parent was not natively verified")
        bm = amap[branch]
        need(b["dossiers"] == bm["dossiers"] and b["current_definition_acquired"] == bm["current_definition_acquired"]
             and bm["closure_gates"]["documentary_first_pass"] == "CAMPAIGN_FIRST_PASS_COMPLETE_RESERVES_PRESERVED",
             "Branch audit scope differs")
        ds = [d for d in dossiers.values() if branch in d["branches"]]
        current = {d["dossier_id"] for d in ds if d["state"] == "CURRENT_DEFINITION_HAS_BATCH"}
        need(len(ds) == b["dossiers"] and len(current) == b["current_definition_acquired"], "Dossier count mismatch")
        need(set(bm["not_current_definition_acquired"]) == {d["dossier_id"] for d in ds} - current,
             "Reserve dossier mismatch")
        build_path = absolute(b["build_report"])
        proof_path = absolute(b["verification_report"])
        build_raw = inputs.read(build_path, b["build_report_sha256"])
        proof_raw = inputs.read(proof_path, b["verification_report_sha256"])
        build, proof = parse(build_raw), parse(proof_raw)
        private(build); private(proof)
        need(build.get("format") == "encyk.private-branch-demo/1"
             and build.get("status") == "BUILT_PRIVATE"
             and build.get("reprojection_profile_sha256") == federation["reprojection_profile_sha256"]
             and absolute(build["collection"], True) == collection
             and proof.get("format") == "encyk.private-branch-demo-verification/1"
             and proof.get("state") == "PASS_PRIVATE_TECHNICAL_CLOSURE"
             and proof.get("build_report_sha256") == b["build_report_sha256"]
             and build["source_audit_sha256"] == proof["source_audit_sha256"] == b["source_audit_sha256"],
             "Build/verification report mismatch")
        need(len(build["branches"]) == len(proof["branches"]) == 1, "Unexpected branch report scope")
        br, pr = build["branches"][0], proof["branches"][0]
        private(br)
        need(br["branch_id"] == pr["branch_id"] == branch
             and br["status"] == "PRIVATE_FEDERATED_CANDIDATE"
             and br["parent_state_ref"] == pr["state_ref"] == b["state_ref"]
             and br["parent_commitment"] == pr["logical_commitment"] == b["logical_commitment"]
             and br["parent_state_sha256"] == pr["state_sha256"] == b["state_sha256"]
             and pr["state_verification"] == "PASS", "Parent proof identity mismatch")
        parent = absolute(b["parent_workspace"], True)
        need(parent == inside(build_path.parent, br["parent_workspace"], True), "Parent workspace path differs")
        psp = inside(build_path.parent, br["parent_state_path"])
        need(psp == parent / "build/v9/state-snapshot.json", "Parent state path differs")
        p_raw = inputs.read(psp, b["state_sha256"])
        p_doc = verify_state(p_raw, ref(b), parent=True)
        p_ws = inputs.read(parent / "kristal.workspace.json")
        verify_workspace(p_ws, p_doc)
        p_marker = inputs.read(parent / "PRIVATE_CANDIDATE.json")
        private(parse(p_marker))
        children = index(br["children"], "state_path")
        childproof = index(pr["children"], "state_path")
        need(len(children) == b["native_reference_count"] == b["child_receipts_revalidated"] == pr["reference_count"]
             and children.keys() == childproof.keys(), "Child reference/proof inventory incomplete")
        refs_equal(p_doc["references"], [ref(c, "commitment") for c in children.values()])
        native = {c["dossier_id"] for c in children.values() if c["kind"] == "native"}
        need(native == current, "Native child dossier scope differs")
        needs_dossier = {d["dossier_id"]: d for d in ds}
        for key, child in children.items():
            if child["kind"] == "native":
                need(child["definition_sha256"] == needs_dossier[child["dossier_id"]]["definition_sha256"],
                     "Native child differs from audited dossier definition")
            else:
                need(child["mission_id"] in bm["documentary_missions"] and child["batch_id"] in bm["batch_ids"],
                     "Documentary child outside audited branch")
            inputs.verify_child(child, childproof[key])
        branches[branch] = {"row": b, "dossiers": ds, "children": list(children.values()),
                            "build_raw": build_raw, "proof_raw": proof_raw,
                            "state": p_raw, "workspace": p_ws, "marker": p_marker}
    # Only create a temporary *new* location under the requested output parent.
    tmp = Path(tempfile.mkdtemp(prefix=".encyk-navigation-", dir=dest_parent))
    try:
        models, summaries = {}, []
        fed_view = View()
        federation_node = fed_view.node("federation:" + federation["state_ref"],
                                        "EncyKlopedia — fédération privée (10 branches)", "federation",
                                        "Topologie de dix références vérifiées, pas un graphe sémantique fusionné.")
        for branch, meta in branches.items():
            b = meta["row"]
            bn = add_branch(fed_view, b)
            fed_view.edge(federation_node, bn, "references_parent", {
                "authority": "NATIVE_STATE_REFERENCE_ONLY", "state_ref": b["state_ref"],
                "logical_commitment": b["logical_commitment"], "state_sha256": b["state_sha256"],
                "federation_report_sha256": sha(fr),
            })
            for d in meta["dossiers"]:
                add_dossier(fed_view, branch, d, sha(ar), args.dossier)
        for pair in bpairs:
            add_shared(fed_view, pair, sha(fr))
        models["00-federation"], result = write_scope(tmp, "00-federation", fed_view,
            root_ws, root_raw, root_marker, base_pins, "federation")
        summaries.append(result)
        for branch, meta in branches.items():
            b = meta["row"]
            branch_view = View()
            bn = add_branch(branch_view, b)
            # A return path is another exact federation reference, not a domain relation.
            back = branch_view.node("federation:" + federation["state_ref"],
                    "EncyKlopedia — retour à la fédération", "federation",
                    "Retour à la topologie privée de dix branches.", target="00-federation")
            branch_view.edge(back, bn, "references_parent", {"authority": "NATIVE_STATE_REFERENCE_ONLY",
                    "state_ref": b["state_ref"], "state_sha256": b["state_sha256"],
                    "logical_commitment": b["logical_commitment"], "federation_report_sha256": sha(fr)})
            for d in meta["dossiers"]:
                add_dossier(branch_view, branch, d, sha(ar), args.dossier)
            by_did = {d["dossier_id"]: d for d in meta["dossiers"]}
            for c in meta["children"]:
                native = c["kind"] == "native"
                name = ((by_did[c["dossier_id"]].get("title_fr") or by_did[c["dossier_id"]].get("title") or c["dossier_id"])
                        + " · état natif candidat") if native else ("Mission " + c["mission_id"] + " · documentaire candidat")
                cid = branch_view.node("child:" + branch + ":" + c["state_ref"], name,
                    "native_child" if native else "documentary_child",
                    f"Référence {c['state_ref']} · {c.get('assertion_occurrences', 0)} assertions candidates · "
                    f"{'dossier éditorial' if native else 'lot uniquement; pas une attribution au dossier'}.",
                    target=("dossier-" + c["dossier_id"] if native and c["dossier_id"] in args.dossier else None))
                ev = {"authority": "NATIVE_STATE_REFERENCE_ONLY", "state_ref": c["state_ref"],
                      "state_sha256": c["state_sha256"], "logical_commitment": c["commitment"],
                      "receipt_sha256": c["receipt_sha256"], "namespace_id": c["namespace_id"],
                      "receipt_path": c["receipt_path"], "kind": c["kind"],
                      "assertion_occurrences": c.get("assertion_occurrences"),
                      "attribution": "DOSSIER_SCOPE" if native else "BATCH_SCOPE_ONLY"}
                branch_view.edge(bn, cid, "references_child", ev)
                if native:
                    branch_view.edge(dossier_id(branch, c["dossier_id"]), cid, "native_dossier_state",
                                     {**ev, "dossier_id": c["dossier_id"]})
            sid = f"{b['post']:02d}-" + branch.replace(".", "-")
            pins = {**base_pins, "BRANCHES.json": meta["build_raw"], "VERIFICATION_DEMO.json": meta["proof_raw"]}
            models[sid], result = write_scope(tmp, sid, branch_view, meta["workspace"], meta["state"],
                                             meta["marker"], pins, "branch")
            summaries.append(result)
        for did in args.dossier:
            need(DID.fullmatch(did) and did in dossiers, "Unknown requested dossier: " + did)
            found = [(branch, c) for branch, meta in branches.items() for c in meta["children"]
                     if c["kind"] == "native" and c["dossier_id"] == did]
            need(len(found) == 1, "Selected dossier needs exactly one native candidate state: " + did)
            branch, c = found[0]
            source = inputs.children[c["state_path"]]
            view, extras, cov = selected_dossier_view(inputs, source, dossiers[did])
            sid = "dossier-" + did
            pins = {**base_pins, "BRANCHES.json": branches[branch]["build_raw"],
                    "VERIFICATION_DEMO.json": branches[branch]["proof_raw"], **extras}
            models[sid], result = write_scope(tmp, sid, view, source["workspace_raw"], source["state_raw"],
                source["marker_raw"], pins, "native_entity_candidate", extra=cov)
            summaries.append(result)
        inputs.recheck()
        config = {"adapter": "kristal-local-catalog-v10", "directory": str(output / "catalog"), "readModels": models}
        confraw = encode(config)
        (tmp / "XKORE_BACKEND.json").write_bytes(confraw)
        report = {"format": "encyk.xkore-private-navigation-preparation/1", "state": "READY_PRIVATE_DERIVED_NAVIGATION",
                  "authority": AUTHORITY, "publication_authorized": False, "canonical_admission": False,
                  "federated_query_qualified": False, "identity_equivalence": False, "snapshot_only": True,
                  "source_federation_sha256": sha(fr), "source_audit_sha256": sha(ar), "config_sha256": sha(confraw),
                  "verified_parent_states": len(branches), "verified_child_states": sum(len(m["children"]) for m in branches.values()),
                  "verified_receipts": len(inputs.receipts), "distinct_dossiers": len(dossiers),
                  "ready_scopes": summaries, "catalogue_count": len(models),
                  "verification_semantics": "Exact pinned states and receipts rehashed; optional native payloads pinned. Prior native checks reused; not a new full file or scientific qualification.",
                  "human_mesh_navigation": "NOT_INCLUDED_IN_THIS_SNAPSHOT"}
        (tmp / "NAVIGATION_REPORT.json").write_bytes(encode(report))
        need(not output.exists(), "Output appeared during preparation")
        tmp.rename(output)
    except BaseException:
        shutil.rmtree(tmp, ignore_errors=True)
        raise
    return report


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("collection", "federation", "audit", "output"):
        parser.add_argument("--" + name, required=True, type=Path)
    parser.add_argument("--federation-sha256", required=True, type=require_hash)
    parser.add_argument("--xkore-repo", type=Path)
    parser.add_argument("--dossier", action="append", default=[], help="Optional exact acquired dossier ID (one native state).")
    args = parser.parse_args()
    need(len(args.dossier) <= 8 and len(args.dossier) == len(set(args.dossier)), "At most eight distinct dossier selectors")
    report = generate(args)
    print(json.dumps(report, ensure_ascii=False, indent=2), flush=True)


if __name__ == "__main__":
    main()
