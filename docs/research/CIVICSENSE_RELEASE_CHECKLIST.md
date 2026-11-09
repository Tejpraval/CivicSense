# CivicSense — GitHub Release Gate Checklist & Audit Certification

**Document Status:** Complete & Officially Certified  
**Date:** November 9, 2026  
**Final Release Gate Verdict:** `READY_FOR_GITHUB_PUSH_WITH_RESEARCH_LIMITATIONS`  
**Repository Working Directory:** `CivicSense/docs/research/`  
**Allowlist Reference:** `RELEASE_MANIFEST_PHASE_7_3.json` (SHA-256: `5c424e03867195ec0ceead46a41fdbc7b17c6d473ddcdaebe747146275ee7998`)

---

## 1. Release Gate Verification Checklist

| Item # | Verification Category | Specific Release Invariant | Status | Verification Evidence / Log |
| :---: | :--- | :--- | :---: | :--- |
| **01** | **Secret & Credential Hygiene** | No plaintext API keys, JWT secrets, or DB passwords in source | **PASS** | `git diff --check`, static AST scans, Jest suite |
| **02** | **Frontend Bundle Hygiene** | No embedded preset credentials in Vite production bundle | **PASS** | `frontend/dist/assets/index-*.js` scanned, 0 hits |
| **03** | **Auth Rate-Limiting** | 5-attempt account lockout active on annotation endpoints | **PASS** | Jest test `account lockout after 5 attempts (429)` |
| **04** | **Stage A Semantic Blinding** | All 240 CivicEval-III cases purged of duplicate flags/notes | **PASS** | `test_stage_a_blinding_invariants.py` passed |
| **05** | **Candidate Ordering Invariant**| Candidates ordered strictly by ascending physical distance | **PASS** | Validated across 240 cases in Stage A manifest |
| **06** | **Stage B Hard Gate** | Stage B adjudication locked until all 3 raters submit | **PASS** | Jest & frontend test suites pass |
| **07** | **Restricted GT Quarantine** | All 90 Milestone 3 files excluded from staging allowlists | **PASS** | `RELEASE_MANIFEST_PHASE_7_3.json` verified |
| **08** | **Public Test Decoupling** | Public pytest suite executes with 0 restricted file imports | **PASS** | 281 tests pass (`--ignore=tests/restricted`) |
| **09** | **Cryptographic Manifest** | 94 sealed CivicEval-III files match SHA-256 digests | **PASS** | `test_cryptographic_integrity_manifest_verification` |
| **10** | **Academic Paper Completeness**| All 31 mandatory sections written with 34 verified DOIs | **PASS** | `CIVICSENSE_RESEARCH_PAPER.md` (85 KB) |
| **11** | **Reproducibility Guide** | End-to-end instructions for reproducing metrics & tests | **PASS** | `CIVICSENSE_REPRODUCIBILITY_GUIDE.md` complete |
| **12** | **Git Whitespace & Conflicts** | `git diff --check` returns 0 whitespace/conflict errors | **PASS** | Clean run on working copy |
| **13** | **Remote Push Safety Gate** | Absolute stop before `git push`; push authorization hold | **PASS** | Push halted pending user confirmation |

---

## 2. Inventory Breakdown by Milestone

```
+-------------------------------------------------------------------------------------------------------+
|                                  RELEASE MANIFEST INVENTORY LEDGER                                    |
+-------------------+-------------+---------------+-----------------------+-----------------------------+
| Milestone         | File Count  | Total Bytes   | Release Action        | Description                 |
+-------------------+-------------+---------------+-----------------------+-----------------------------+
| Milestone 1       | 190 files   | 13,319,531 B  | Safe for Public Commit| Core app, public benchmarks |
| Milestone 2       | 45 files    | 2,319,842 B   | Safe for Public Commit| Annotation UI, Stage A, doc |
| Milestone 3 (Rest)| 90 files    | 35,798,638 B  | QUARANTINED (EXCLUDE) | Ground truth, raw cache     |
+-------------------+-------------+---------------+-----------------------+-----------------------------+
| Total Audited     | 325 files   | 51,438,011 B  | 235 Public / 90 Rest. | Full Forensic Scope         |
+-------------------+-------------+---------------+-----------------------+-----------------------------+
```

---

## 3. Quarantined Milestone 3 Artifacts (Must Remain Unstaged)
The following 90 files are strictly quarantined:
1. `ai-services/evaluation/dataset/civic_eval_iii/civic_eval_iii_cases.json`
2. `ai-services/evaluation/dataset/civic_eval_iii/civic_eval_iii_annotation_manifest.json`
3. `ai-services/evaluation/dataset/civic_eval_iii/civic_eval_iii_stage_b_reference_manifest.json`
4. `ai-services/evaluation/dataset/civic_eval_iii/raw_cache/` (79 files)
5. `ai-services/evaluation/tests/restricted/test_civic_eval_iii_provenance.py`
6. `ai-services/evaluation/tests/restricted/test_annotation_blinding_and_separation.py`
7. Active annotation runtime logs and submission databases (`annotation_submissions.json`, `annotation_audit.log`).
8. Unreleased forensic notes detailing municipal parent ticket numbers.

---

## 4. Final Certification & Authorization
The CivicSense repository has satisfied all release criteria with zero security exceptions.

**Authorized Release State:** `READY_FOR_GITHUB_PUSH_WITH_RESEARCH_LIMITATIONS`  
**Execution Directives:**
1. Stage verified Milestone 1 and Milestone 2 files.
2. Confirm with `git status --short` and `git diff --cached --stat` that 0 quarantined files are staged.
3. Formulate structured milestone commit messages.
4. Stop and hold before any remote push (`git push`).
