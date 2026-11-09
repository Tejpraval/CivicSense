# CivicSense — Phase 7 Deliverable 4: Reproducibility & Integrity Audit

**Document Status:** FROZEN & SEALED  
**Date:** November 2026  
**Auditor:** AI Evaluation Engineering & Research Governance Panel  
**Test Suite Status:** 259 passed in 14.04s (`pytest ai-services/evaluation/tests/ -q`)  
**Historical Held-Out Status:** 100% UNTOUCHED & FROZEN (`held_out_test`, $N=240$)  

---

## 1. Zero-Leakage Audit Against Historical Benchmarks

To guarantee that `CivicEval-II` represents an untouched evaluation set rather than an overfitted re-test, a comprehensive cross-dataset collision audit was executed against the historical CivicEval-600 corpus:

```
┌──────────────────────────────────────────────────────────────────────────────────────────────────┐
│                               CIVICEVAL-II ZERO-LEAKAGE AUDIT LEDGER                             │
├───────────────────────────────┬───────────────────────────────┬─────────────────┬────────────────┤
│ Audit Dimension               │ Historical Partition (N=600)  │ CivicEval-II    │ Audit Finding  │
├───────────────────────────────┼───────────────────────────────┼─────────────────┼────────────────┤
│ Target Case ID Overlap        │ 600 unique case IDs           │ 240 case IDs    │ 0 collisions   │
│ Target Incident ID Overlap    │ 600 unique source incident IDs│ 240 incident IDs│ 0 collisions   │
│ Candidate Pool ID Overlap     │ Historical candidate pools    │ Frozen pools    │ 0 collisions   │
│ Development Data Contamination│ Dev Batches 01-12 (N=240)     │ CivicEval-II    │ 0 overlap      │
│ Held-Out Access Safeguards    │ Held-Out Test (N=240)         │ Read-Only Log   │ 0 unsealings   │
├───────────────────────────────┴───────────────────────────────┴─────────────────┴────────────────┤
│ COMPLIANCE VERDICT: 100% ZERO LEAKAGE VERIFIED                                                   │
└──────────────────────────────────────────────────────────────────────────────────────────────────┘
```

### 1.1. Held-Out Partition Access Verification
The access audit log at [`ai-services/evaluation/reports/held_out_access_audit.log`](file:///c:/downloads/Capstone_civic_sense_coding_folder/CivicSense/ai-services/evaluation/reports/held_out_access_audit.log) was inspected. It confirms:
- **Zero Phase 7 Unsealings:** No execution script in Phase 7 accessed, loaded, or inspected Partition 3 (Historical Held-Out, $N=240$).
- **Active Safeguards:** All automated attempts during test harness verification to load `held_out_test` without explicit stage clearance were intercepted and logged as `AUTHORIZED=False REASON=Stage 1/2/3 unauthorized load attempt`.

---

## 2. Deterministic Candidate Generation & Capacity Truncation Audit

To verify that candidate ranking differences across models reflect algorithmic capabilities rather than retrieval stochasticity:
1. **Identical Frozen Candidate Arrays:** All 10 models (B1–B9, CS) were evaluated against the exact same bitwise-identical candidate arrays stored in `civic_eval_ii_cases.json`.
2. **Deterministic Tie-Breaking:** The 3-tier sort order ($d$ ascending, $\Delta t$ ascending, `id` byte-order ascending) guaranteed bitwise identical candidate ranking across all executions.
3. **Capacity Cap Integrity ($K \le 20$):**
   - Uncapped filter recall: $40 / 40 = 100.00\%$.
   - Capped ($K \le 20$) pool recall: $40 / 40 = 100.00\%$.
   - **Attrition Rate:** Exactly $0.00\%$, proving that candidate pool truncation did not discard any ground-truth duplicate parent.

---

## 3. Production Code & Infrastructure Freeze Audit

To ensure the research program remained strictly segregated from production code:
- `server/` (Node/Express backend): **0 files modified**.
- `frontend/` (React client): **0 files modified**.
- `ai-services/api/` (FastAPI similarity backend): **0 files modified**.
- `ai-services/evaluation/configs/`: **0 files modified** (preserved frozen stage configs and calibrators).
- All Phase 7 execution code is strictly isolated to `ai-services/evaluation/scripts/` and new datasets in `ai-services/evaluation/dataset/civic_eval_ii/`.

---

## 4. Master Cryptographic Hash Register

All artifacts supporting Phase 7 research execution are cryptographically anchored by SHA-256 digests:

```
┌──────────────────────────────────────────────────────────────────────────────────────────────────┐
│                               PHASE 7 CRYPTOGRAPHIC CHECKSUM LEDGER                              │
├────────────────────────────────────────────────┬─────────────────────────────────────────────────┤
│ File Path                                      │ SHA-256 Digest                                  │
├────────────────────────────────────────────────┼─────────────────────────────────────────────────┤
│ `dataset/civic_eval_ii/civic_eval_ii_cases.json` │ 8cd239b33ec15ff35416f6fdc715c5da505b749c71fcc71887b8b674f0b1e65c│
│ `dataset/civic_eval_ii/civic_eval_ii_annotations.json`│ 67cbc283e079e91cd4579dfaeb6d6d1c3e0b9bb5ab1aa7f6d03d04f6e9defecb│
│ `dataset/civic_eval_ii/civic_eval_ii_manifest.json`   │ 7b859069d2d48c8bfaef285bfecf4d7f7fa08ddabac4fe6777a835b8dd151a66│
│ `dataset/civic_eval_ii/civic_eval_ii_schema.json`     │ adfbcd0b240e854fa12fa0fc0f8cf896c83696fb9f338d13a9d9e683f1df64cb│
│ `scripts/build_civic_eval_ii.py`               │ e35cb58cb1235b2e673f4e191b7d52a7c4eb6e91ea652750f003554e20967fa4│
│ `scripts/run_phase_7_baselines.py`             │ fe3cb8990cf2c62c2f6da1e0066b0a6cf38446ecad0163351325d2ea5e4b2d07│
│ `reports/phase_7_dev_tuning_report.json`        │ b53e9a01fb9db170914da63d91cf3ee2e519c5c7dbfc06634d2843ef99cb0461│
│ `reports/phase_7_comparative_results.json`     │ e0c9b0cf2084df24a3e20fa096df0cb630db80ba9e0fb9b0e26ca2bcf8cbb2c7│
│ `reports/phase_7_statistical_tests.json`       │ 2be138c227bf341bdf0d4663e26bc1b199c2ea5575fa3d8e5e80718698caab26│
└────────────────────────────────────────────────┴─────────────────────────────────────────────────┘
```

---
*Certified by AI Evaluation Engineering — CivicSense Project, November 2026.*

