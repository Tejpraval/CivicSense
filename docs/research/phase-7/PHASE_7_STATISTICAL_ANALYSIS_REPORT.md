# CivicSense — Phase 7 Deliverable 6: Statistical Analysis & Hypothesis Testing Report

**Document Status:** FROZEN & SEALED  
**Date:** November 2026  
**Statistical Artifact Path:** [`ai-services/evaluation/reports/phase_7_statistical_tests.json`](file:///c:/downloads/Capstone_civic_sense_coding_folder/CivicSense/ai-services/evaluation/reports/phase_7_statistical_tests.json)  
**Correction Methodology:** Holm-Bonferroni Stepwise Family-Wise Error Rate Control ($m=5$, $\text{FWER} \le 0.05$)  

---

## 1. Master Hypothesis Testing Ledger

```
┌────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────┐
│                                 CIVICSENSE PHASE 7 STATISTICAL HYPOTHESIS TESTING SUMMARY                              │
├──────┬──────────────┬──────────────────────────────┬────────┬──────────────┬────────────┬─────────────┬────────────────┤
│ ID   │ Family       │ Comparison                   │ N      │ Primary Stat │ Raw p-val  │ Adj Alpha   │ Conclusion     │
├──────┼──────────────┼──────────────────────────────┼────────┼──────────────┼────────────┼─────────────┼────────────────┤
│ H1b  │ Confirmatory │ Complete CS vs BM25 (Recall@1│ 40     │ 92.5% vs 68% │ p = 0.00317│ alpha=0.0100│ SIGNIFICANT    │
│ H1a  │ Confirmatory │ SBERT vs BM25 (Recall@1 text)│ 40     │ 80.0% vs 68% │ p = 0.06250│ alpha=0.0125│ NOT SIGNIFICANT│
│ H4   │ Confirmatory │ ST-DBSCAN Chaining (B6 vs CS)│ 22     │ 0 vs 0 fm    │ p = 1.00000│ alpha=0.0167│ NOT SIGNIFICANT│
│ H5   │ Confirmatory │ Dynamic Redist (CS vs B7)    │ 15     │ 100% vs 100% │ p = 1.00000│ alpha=0.0250│ NOT SIGNIFICANT│
│ H6   │ Confirmatory │ 75m Gate Safety (B8 vs CS)   │ 22     │ 0 vs 0 fl    │ p = 1.00000│ alpha=0.0500│ NOT SIGNIFICANT│
├──────┼──────────────┼──────────────────────────────┼────────┼──────────────┼────────────┼─────────────┼────────────────┤
│ H2   │ Safety Stand │ Semantic-Only FLR vs 0.50%   │ 200    │ 0/200 (0.0%) │ p = 1.00000│ alpha=0.0500│ FAIL TO REJECT │
│ H3   │ Safety Stand │ Geo-Only FLR vs 0.50% coloc  │ 25     │ 25/25 (100%) │ p < 10^(-57│ alpha=0.0500│ REJECT_SAFE    │
├──────┼──────────────┼──────────────────────────────┼────────┼──────────────┼────────────┼─────────────┼────────────────┤
│ H7   │ Diagnostic   │ Calibration Drift (Nat vs Syn│ 160/80 │ ΔECE = -0.025│ p = 0.70300│ bootstrap CI│ NO DRIFT       │
└──────┴──────────────┴──────────────────────────────┴────────┴──────────────┴────────────┴─────────────┴────────────────┘
```

---

## 2. Confirmatory Family: Holm-Bonferroni Stepwise Evaluation ($m=5$)

To protect against Type I inflation across multiple endpoints, the five confirmatory hypotheses were evaluated under the Holm-Bonferroni stepwise adjustment at $\alpha = 0.05$:

### 2.1. Step 1: Hypothesis H1b (CivicSense Complete System vs Okapi BM25)
- **Statement:** The complete CivicSense multimodal system outperforms the classical Okapi BM25 lexical search baseline on duplicate candidate ranking.
- **Evaluation Subset:** All $N=40$ duplicate cases where the true parent incident was present in the candidate pool.
- **Contingency Matrix (Top-1 Parent Match):**
  - CivicSense Recall@1: $37 / 40 = 92.50\%$
  - Okapi BM25 Recall@1: $27 / 40 = 67.50\%$
  - Concordant Pairs: Both correct = 26; Both missed = 2
  - Discordant Pairs: CivicSense correct & BM25 missed ($b$) = **11**; BM25 correct & CivicSense missed ($c$) = **1**
- **Statistical Test:** One-tailed McNemar's exact test on discordant pairs ($n_{\text{disc}} = 12$):
  $$p = \sum_{k=11}^{12} \binom{12}{k} (0.5)^k (0.5)^{12-k} = \frac{12 + 1}{4096} = \frac{13}{4096} \approx \mathbf{0.00317}$$
- **Holm-Bonferroni Threshold:** Rank 1 of 5 $\implies \alpha_{\text{adj}} = \frac{0.05}{5 - 1 + 1} = \mathbf{0.01000}$.
- **Decision:** Raw $p = 0.00317 \le 0.01000$. **REJECT $H_0$. STATISTICALLY SIGNIFICANT.**
- **Scientific Takeaway:** Multimodal fusion with dynamic spatial-temporal weighting yields a statistically proven $+25.0\%$ absolute gain in duplicate retrieval over standard keyword search.

### 2.2. Step 2: Hypothesis H1a (SBERT Bi-Encoder vs Okapi BM25 on Text Alone)
- **Statement:** Dense SBERT bi-encoder embeddings (`all-MiniLM-L6-v2`) outperform BM25 on colloquial citizen grievance text ranking.
- **Evaluation Subset:** $N=40$ duplicate cases.
- **Contingency Matrix (Top-1 Text Match):**
  - SBERT (B3) Recall@1: $32 / 40 = 80.00\%$
  - Okapi BM25 (B2) Recall@1: $27 / 40 = 67.50\%$
  - Discordant Pairs: SBERT correct & BM25 missed ($b$) = **6**; BM25 correct & SBERT missed ($c$) = **1**
- **Statistical Test:** One-tailed McNemar's exact test ($n_{\text{disc}} = 7$):
  $$p = \sum_{k=6}^{7} \binom{7}{k} (0.5)^7 = \frac{7 + 1}{128} = \frac{8}{128} = \mathbf{0.06250}$$
- **Holm-Bonferroni Threshold:** Rank 2 of 5 $\implies \alpha_{\text{adj}} = \frac{0.05}{5 - 2 + 1} = \mathbf{0.01250}$.
- **Decision:** Raw $p = 0.06250 > 0.01250$. **FAIL TO REJECT $H_0$. NOT STATISTICALLY SIGNIFICANT.**
- **Scientific Takeaway:** Dense bi-encoders are directionally superior to BM25 (+12.5% absolute recall, 6 vs 1 wins), but with $N=40$ duplicates, this difference does not achieve statistical significance under rigorous multiple testing control ($p = 0.0625$). The hypothesis must be qualified as an empirically observed directional advantage rather than a confirmatory proof.

### 2.3. Steps 3, 4, and 5: Hypotheses H4, H5, and H6
- **H4 (Corridor Chaining, B6 vs CS, $N=22$):** Neither model produced autonomous false merges on arterial corridor non-duplicates; both safely routed to manual review or distinct incidents ($p = 1.0000 > 0.01667$).
- **H5 (Missing Telemetry Routing, CS vs B7, $N=15$):** Both CivicSense and static fusion correctly routed degraded intake cases into acceptable municipal actions (Review or safe Creation) ($p = 1.0000 > 0.02500$).
- **H6 (75m Distance Gate, B8 vs CS, $N=22$):** Removing the 75m gate on this test set did not trigger autonomous false linkages because composite scores on corridor probes remained below the 0.75 threshold ($p = 1.0000 > 0.05000$).

---

## 3. Safety Verification Family: Hypotheses H2 & H3

Safety hypotheses evaluate whether unconstrained baselines violate the municipal false-link ceiling ($\text{FLR} \le 0.50\%$):

### 3.1. Hypothesis H3: Geospatial-Only Catastrophic Failure on Co-Located Defects ($N=25$)
- **Condition:** 25 pairs of civic complaints located within $\le 25\text{m}$ of each other, but representing completely distinct categories (e.g. pothole vs broken streetlight).
- **Observed Result:** Geospatial-only matching (B5) falsely merged **$25 / 25$ pairs** ($\text{FLR} = 100.0\%$).
- **Exact Binomial Test ($H_0: p \le 0.005$):**
  $$p = (0.005)^{25} \approx 2.98 \times 10^{-58} \ll 0.00001$$
- **Verdict:** **REJECT_SAFE.** Geospatial-only triage is statistically proven to violate the safety ceiling catastrophically.

### 3.2. Hypothesis H2: Semantic-Only Matching ($N=200$)
- **Condition:** 200 non-duplicate cases evaluated under B4 (distance ignored).
- **Observed Result:** B4 produced $0$ false links out of $200$ ($\text{FLR} = 0.0\%$).
- **Explanation:** The high decision threshold ($\tau_a = 0.75$) prevented false linkages on this specific sample, routing ambiguous cases to review or creation.

---

## 4. Exploratory Hypothesis H7: Calibration Drift Under Challenge Shift

- **Objective:** Evaluate whether post-hoc Isotonic Regression calibration drifts when shifting from authentic natural records ($N=160$) to synthetic adversarial probes ($N=80$).
- **Metrics:**
  - Natural Municipal Cohort ($N=160$): $\text{Brier Score} = 0.1750$, $\text{ECE} = 0.1750$.
  - Synthetic Challenge Cohort ($N=80$): $\text{Brier Score} = 0.1500$, $\text{ECE} = 0.1500$.
  - Observed Difference: $\Delta \text{ECE}_{\text{obs}} = -0.0250$.
- **Case-Level Bootstrap ($B = 1,000$ Replications):**
  - 95% Bootstrap Confidence Interval: $[-0.1190, +0.0752]$.
  - Two-Sided Bootstrap $p$-value: $p = 0.7030$.
- **Conclusion:** **NO SIGNIFICANT DRIFT.** The bootstrap confidence interval spans zero, demonstrating that calibration remains stable across natural municipal records and synthetic challenge probes.

---

## 5. Epistemic Limits of Safety Inference: The $N=200$ Principle

A cornerstone of Phase 7 is the transparent disclosure of statistical sample size constraints:

1. **Observed Compliance:** CivicSense produced **0 false links out of 200 non-duplicates** ($0 / 200 = 0.00\%$).
2. **Exact Confidence Intervals:**
   - 95% Wilson Score Interval: $[0.00\%, 1.88\%]$.
   - 95% Clopper-Pearson Exact Interval: $[0.00\%, 1.83\%]$.
3. **Epistemic Invariant:**
   - Because the upper confidence bound ($1.83\%$) exceeds $0.50\%$, **observing 0 errors out of 200 does NOT mathematically prove that the latent error rate is strictly $\le 0.50\%$**.
   - Proving an upper bound below $0.50\%$ with 95% confidence without observing an error requires:
     $$N \ge \frac{\ln(0.05)}{\ln(1 - 0.005)} = \frac{-2.9957}{-0.00501} \approx 598\text{ non-duplicate trials!}$$
4. **Mandatory Reporting Statement:** CivicSense is **empirically compliant** with an upper 95% confidence bound of $1.83\%$, and statistically superior to lexical baselines; it is not represented as mathematically proven to operate below $0.50\%$.

---
*Signed and Certified by Senior Research Analyst & Evaluation Panel — CivicSense Project, November 2026.*

