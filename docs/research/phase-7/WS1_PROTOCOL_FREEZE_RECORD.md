# CivicSense — Phase 7: Workstream 1 Protocol Freeze Record

**Workstream Status:** COMPLETED & FROZEN  
**Date:** November 2026  
**Auditor:** AI Evaluation Engineering Team & Senior Academic Research Analyst  

---

## 1. Protocol Invariant & Scope Verification

Workstream 1 establishes the immutable pre-registration parameters for Phase 7 execution:
1. **Historical Stage 4 Isolation:** CivicEval-600 `held_out_test` ($N=240$, SHA-256 `f70e5708...` config, `e2d1e4da...` calibrator) is locked read-only. No baseline model tuning or evaluation touches this historical benchmark.
2. **Four-Partition Architecture:**
   - Partition 1 (Development, $N=240$): Permitted for TF-IDF/BM25 fitting, ST-DBSCAN tuning, threshold grid search.
   - Partition 2 (Calibration, $N=120$): Permitted for post-hoc calibration fitting.
   - Partition 3 (Historical Held-Out, $N=240$): Read-only benchmark reference.
   - Partition 4 (CivicEval-II, $N=240$): New single-pass evaluation set.
3. **Reconciled Master Allocation ($N=240$):**
   - Natural Municipal Cohort: $N=160$ (Chicago 64, SF 48, NYC 48).
   - Synthetic Challenge Cohort: $N=80$ (Chicago 32, SF 24, NYC 24).
   - `SAME_INCIDENT`: $N=40$ (Chicago 16, SF 12, NYC 12).
   - `DIFFERENT_INCIDENT`: $N=180$ (Chicago 72, SF 54, NYC 54).
   - `INSUFFICIENT_EVIDENCE`: $N=20$ (Chicago 8, SF 6, NYC 6).
   - Total non-duplicates for FLR denominator: $N_{\text{non-dup}} = 200$.
4. **Deterministic Candidate Selection:** Pre-computed pools ($K \le 20$), sorted by distance, time, and ID. No ground-truth label leaks. Empty pool for missing target GPS routes directly to `MANUAL_REVIEW_REQUIRED`.
5. **Missing-Modality Cohort (H5):** Exactly 15 cases (6 missing GPS, 6 missing citizen text, 3 unmapped category). Primary outcome: decision routing correctness ($\text{Acc}_{\text{miss}}$) under McNemar's exact test.
6. **Disaggregated H1 Metrics:** Stage A candidate-generation recall ($\text{Recall@20}_{\text{gen}}$) isolated from Stage B conditional ranking recall for H1a (SBERT vs BM25) and H1b (complete system vs BM25).
7. **Safety Inference Principles (H2 & H3):** Zero observed false links out of 200 non-duplicates yields a 95% Wilson confidence interval of $[0.00\%, 1.83\%]$, which cannot statistically prove an upper bound below $0.50\%$.

---

## 2. Cryptographic Protocol Checksum Registry

| Document Name | File Path | SHA-256 Hash | Status |
| :--- | :--- | :--- | :---: |
| `PHASE_7_EXPERIMENTAL_EXECUTION_PLAN.md` | `docs/research/PHASE_7_EXPERIMENTAL_EXECUTION_PLAN.md` | `D67E12FA21AE31D7C3A07EF24E61AEA81F5E9D620EDF6BC5C82398CBDA2A2C04` | **FROZEN** |
| `PHASE_7_FINAL_CONSISTENCY_AUDIT.md` | `docs/research/PHASE_7_FINAL_CONSISTENCY_AUDIT.md` | `ECC8B6A771E24792A006BF99D7EBE2CD91BE7A4896F1CA3C89A5E64B4497676F` | **FROZEN** |
| `PHASE_7_UNIFIED_EXECUTION_PLAN.md` | `docs/research/phase-7/PHASE_7_UNIFIED_EXECUTION_PLAN.md` | `A2F97E73E79D65DCBC7FBFC244990398E02AE70A1A829B832D42900565234B0D` | **FROZEN** |

**Workstream 1 Gate:** PASSED & SEALED. Proceeding to Workstream 2.

