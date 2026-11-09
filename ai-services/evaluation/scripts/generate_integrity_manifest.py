"""
Generate Cryptographic SHA-256 Integrity Manifest for CivicEval-III Artifacts.
"""

import hashlib
import json
import os
from datetime import datetime, timezone

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATASET_DIR = os.path.join(BASE_DIR, "dataset", "civic_eval_iii")
CIVICSENSE_ROOT = os.path.dirname(os.path.dirname(BASE_DIR))
OUTPUT_PATH = os.path.join(DATASET_DIR, "civic_eval_iii_integrity_manifest.json")


def sha256_file(filepath):
    h = hashlib.sha256()
    with open(filepath, "rb") as f:
        while chunk := f.read(65536):
            h.update(chunk)
    return h.hexdigest()


def generate_integrity_manifest():
    files_to_hash = {}

    # Core Dataset Files
    core_files = [
        "civic_eval_iii_cases.json",
        "civic_eval_iii_schema.json",
        "civic_eval_iii_manifest.json",
        "civic_eval_iii_annotation_manifest.json",
        "civic_eval_iii_stage_a_manifest.json",
        "civic_eval_iii_stage_b_reference_manifest.json",
        "shared_corpus/shared_candidate_corpus.json",
    ]

    for rel_path in core_files:
        full_path = os.path.join(DATASET_DIR, rel_path)
        assert os.path.exists(full_path), f"Missing core file: {full_path}"
        files_to_hash[f"dataset/civic_eval_iii/{rel_path}"] = {
            "relative_path": f"ai-services/evaluation/dataset/civic_eval_iii/{rel_path}",
            "sha256": sha256_file(full_path),
            "size_bytes": os.path.getsize(full_path),
        }

    # Raw Cache Files (all files in raw_cache/)
    raw_cache_dir = os.path.join(DATASET_DIR, "raw_cache")
    assert os.path.exists(raw_cache_dir)
    for fname in sorted(os.listdir(raw_cache_dir)):
        fpath = os.path.join(raw_cache_dir, fname)
        if os.path.isfile(fpath):
            files_to_hash[f"dataset/civic_eval_iii/raw_cache/{fname}"] = {
                "relative_path": f"ai-services/evaluation/dataset/civic_eval_iii/raw_cache/{fname}",
                "sha256": sha256_file(fpath),
                "size_bytes": os.path.getsize(fpath),
            }

    # Evaluation Scripts
    scripts = [
        "acquire_civic_eval_iii.py",
        "annotation_access_control.py",
    ]
    for sname in scripts:
        script_path = os.path.join(CIVICSENSE_ROOT, "ai-services", "evaluation", "scripts", sname)
        assert os.path.exists(script_path), f"Missing script: {script_path}"
        files_to_hash[f"scripts/{sname}"] = {
            "relative_path": f"ai-services/evaluation/scripts/{sname}",
            "sha256": sha256_file(script_path),
            "size_bytes": os.path.getsize(script_path),
        }

    # Governance Reports and Protocols
    doc_files = [
        "docs/research/phase-7/PHASE_7_3_HUMAN_ANNOTATION_READINESS_REPORT.md",
        "docs/research/phase-7/FINAL_ANNOTATION_PROTOCOL.md",
        "docs/research/phase-7/ANNOTATION_INTERFACE_BLINDING_AUDIT.md",
        "docs/research/phase-7/CANDIDATE_REFERENCE_SEPARATION_AUDIT.md",
        "docs/research/phase-7/STAGE_A_STAGE_B_ACCESS_CONTROL_SPECIFICATION.md",
        "docs/research/phase-7/STATISTICAL_FORMULA_VALIDATION_REPORT.md",
    ]
    for rel_doc in doc_files:
        doc_path = os.path.join(CIVICSENSE_ROOT, rel_doc)
        assert os.path.exists(doc_path), f"Missing doc: {doc_path}"
        files_to_hash[rel_doc] = {
            "relative_path": rel_doc,
            "sha256": sha256_file(doc_path),
            "size_bytes": os.path.getsize(doc_path),
        }

    manifest = {
        "manifest_name": "CivicEval-III-Cryptographic-Integrity-Manifest",
        "version": "1.0.0",
        "generated_timestamp": datetime.now(timezone.utc).isoformat(),
        "total_artifacts_hashed": len(files_to_hash),
        "hash_algorithm": "SHA-256",
        "dataset_name": "CivicEval-III",
        "total_evaluation_cases": 240,
        "total_shared_corpus_records": 7508,
        "files": files_to_hash,
    }

    with open(OUTPUT_PATH, "w", encoding="utf-8") as f:
        json.dump(manifest, f, indent=2)

    print(f"Generated {OUTPUT_PATH} with {len(files_to_hash)} files hashed.")


if __name__ == "__main__":
    generate_integrity_manifest()

