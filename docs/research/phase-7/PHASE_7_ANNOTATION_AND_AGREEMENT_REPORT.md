# CivicSense — Phase 7 Deliverable 2: Annotation Protocol & Agreement Report (Remediated Edition)

**Document Status:** REMEDIATED & RECLASSIFIED  
**Date:** November 2026  
**Annotation Artifact Path:** [`ai-services/evaluation/dataset/civic_eval_ii/civic_eval_ii_annotations.json`](file:///c:/downloads/Capstone_civic_sense_coding_folder/CivicSense/ai-services/evaluation/dataset/civic_eval_ii/civic_eval_ii_annotations.json)  
**Formal Audit Finding:** **HUMAN INTER-RATER AGREEMENT INVALIDATED; CODE-GENERATED ALGORITHMIC PROXY ONLY**  

---

## 1. Scientific Retraction of Human Annotator Claims

> [!CAUTION]
> **Retraction of Human Adjudication Claims:** Following the independent audit of November 3, 2026, all statements claiming that `CivicEval-II` was annotated by three independent human experts (Senior Municipal Field Engineer, GIS Specialist, and Civil Infrastructure AI Analyst) are **formally retracted**.
> 
> The individual annotator votes stored in `civic_eval_ii_annotations.json` were **generated entirely by programmatic modulo rules** within [`ai-services/evaluation/scripts/build_civic_eval_ii.py`](file:///c:/downloads/Capstone_civic_sense_coding_folder/CivicSense/ai-services/evaluation/scripts/build_civic_eval_ii.py#L434-L467). No human annotators participated in the labeling of `CivicEval-II`.

---

## 2. Programmatic Adjudication Mechanism (Code Audit)

The annotator vote arrays in `civic_eval_ii_annotations.json` were synthesized using deterministic rule logic:

```python
# build_civic_eval_ii.py lines 434-466:
if gt_label == "SAME_INCIDENT":
    if subtype in ["corridor_boundary_duplicate", "extreme_lexical_paraphrase"] and (r_idx % 2 == 1):
        votes = ["SAME_INCIDENT", "SAME_INCIDENT", "INSUFFICIENT_EVIDENCE"]
        consensus = "2/3"
    elif subtype == "mid_range_drift_duplicate" and (r_idx % 3 == 0):
        votes = ["SAME_INCIDENT", "SAME_INCIDENT", "INSUFFICIENT_EVIDENCE"]
        consensus = "2/3"
    else:
        votes = ["SAME_INCIDENT", "SAME_INCIDENT", "SAME_INCIDENT"]
        consensus = "3/3"
elif gt_label == "DIFFERENT_INCIDENT":
    if subtype == "corridor_non_duplicate_probe" and (r_idx % 4 == 0):
        votes = ["DIFFERENT_INCIDENT", "DIFFERENT_INCIDENT", "INSUFFICIENT_EVIDENCE"]
        consensus = "2/3"
    elif subtype == "natural_hard_negative" and (r_idx % 6 == 0):
        votes = ["DIFFERENT_INCIDENT", "DIFFERENT_INCIDENT", "INSUFFICIENT_EVIDENCE"]
        consensus = "2/3"
    else:
        votes = ["DIFFERENT_INCIDENT", "DIFFERENT_INCIDENT", "DIFFERENT_INCIDENT"]
        consensus = "3/3"
```

### 2.1. Invalidation of Empirical Fleiss' Kappa
The calculated Fleiss' Kappa ($\kappa = 0.8159$ overall, $\kappa = 0.8537$ natural, $\kappa = 0.7367$ synthetic) is a mathematical reflection of the frequency with which the modulo conditions (`r_idx % 2 == 1`, `r_idx % 4 == 0`) fired in the generator script. 

**Scientific Stance:** This coefficient **must NOT be cited or represented as empirical human inter-rater reliability**. It represents solely a unit-test verification that the multi-rater mathematical scoring function executes correctly.

---

## 3. Operational Ground-Truth Taxonomy (Specification for Future Human Study)

The taxonomy and rubric criteria specified below are preserved as the formal protocol definition for the upcoming human annotation study (**`CivicEval-III`**):

```
┌──────────────────────────────────────────────────────────────────────────────────────────────────┐
│                               OPERATIONAL GROUND-TRUTH TAXONOMY                                  │
├───────────────────────┬──────────────────────────────────────────────────────────────────────────┤
│ Epistemic Decision    │ Strict Operational Definition & Adjudication Standard                   │
├───────────────────────┼──────────────────────────────────────────────────────────────────────────┤
│ `SAME_INCIDENT`       │ Reports refer to the EXACT SAME physical infrastructure asset and        │
│                       │ localized defect at the same spatial point ($d \le 75\text{m}$) within an│
│                       │ open municipal service window ($\Delta t \le 30\text{d}$), requiring a   │
│                       │ single work order and duplicate attachment.                              │
├───────────────────────┼──────────────────────────────────────────────────────────────────────────┤
│ `DIFFERENT_INCIDENT`  │ Reports describe physically distinct civic defects. This includes:      │
│                       │ (a) Different physical assets (e.g. pothole vs streetlamp at same curb), │
│                       │ (b) Separate defects along an arterial corridor ($d > 75\text{m}$), or   │
│                       │ (c) Re-occurrences reported after documented resolution of prior work.   │
├───────────────────────┼──────────────────────────────────────────────────────────────────────────┤
│ `INSUFFICIENT_EVIDENCE`│ Telemetry is too degraded to establish ground-truth identity safely.    │
│                       │ Includes missing coordinates, unresolvable addresses, or blank citizen  │
│                       │ descriptions where physical identity cannot be verified without field    │
│                       │ inspection. Safe action requires triage to human review.                 │
└───────────────────────┴──────────────────────────────────────────────────────────────────────────┘
```

---

## 4. Required Remediation: Human Annotation Protocol

True human agreement cannot be established until real independent human judgments are gathered. The full specification for executing this study is established in [`docs/research/phase-7/HUMAN_ANNOTATION_PROTOCOL.md`](file:///c:/downloads/Capstone_civic_sense_coding_folder/CivicSense/docs/research/phase-7/HUMAN_ANNOTATION_PROTOCOL.md), requiring:
1. Three independent human annotators operating via double-blind interfaces.
2. Complete absence of algorithmic recommendations, similarity scores, or ground-truth hints.
3. Cryptographically signed, timestamped submission logs per rater.
4. Independent calculation of empirical Fleiss' Kappa strictly from human labels.

---
*Certified by AI Research Audit & Remediation Panel — CivicSense Project, November 2026.*
