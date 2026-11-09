# CivicSense — Phase 7 Deliverable: Human Annotation Protocol

**Document Status:** FORMAL SPECIFICATION & STUDY PROTOCOL  
**Date:** November 2026  
**Target Evaluation Corpus:** `CivicEval-III` ($N=240$)  
**Lead Authority:** Human-in-the-Loop AI Research & Annotation Governance Panel  

---

## 1. Ethical Governance & Double-Blind Principles

To eliminate oracle bias, confirmation bias, and algorithmic anchoring:
1. **Strictly Blind Evaluation:** Human annotators are presented only with the raw municipal records:
   - Target report: Citizen title, description, category, address, coordinates, and timestamp.
   - Candidate reports: Title, description, category, address, coordinates, and timestamp.
   - **Zero Model Signals:** Annotators **never** see model predictions, similarity scores, rank positions, cluster IDs, or prior labels.
2. **Independent Judgments:** Annotators work independently on separate workstations without real-time communication.
3. **No Algorithmic Prompting:** Interfaces must not highlight words or pre-sort candidates by model embeddings.

---

## 2. Annotator Panel Composition & Pseudonymous Registry

The panel comprises three domain-qualified human evaluators:
- **`ANN-01` (Municipal Operations Specialist):** Background in public works dispatch, field maintenance workflows, and service request resolution lifecycles.
- **`ANN-02` (GIS & Geospatial Computing Analyst):** Specializes in municipal GIS coordinates, GPS accuracy limitations, parcel boundaries, and spatial co-location.
- **`ANN-03` (Civil Infrastructure Data Auditor):** Specializes in municipal data governance, natural language semantics, and taxonomy mapping.

---

## 3. Labeling Taxonomy & Decision Rubric

Annotators assign one of three mutually exclusive labels:

```
┌──────────────────────────────────────────────────────────────────────────────────────────────────┐
│                               HUMAN ANNOTATION DECISION RUBRIC                                   │
├───────────────────────┬──────────────────────────────────────────────────────────────────────────┤
│ Label                 │ Operational Decision Criteria                                            │
├───────────────────────┼──────────────────────────────────────────────────────────────────────────┤
│ `SAME_INCIDENT`       │ Evaluator is confident that target report and candidate describe the     │
│                       │ EXACT SAME localized physical defect (e.g. same pothole, same burst pipe)│
│                       │ within an active, uncompleted repair cycle ($d \le 75\text{m}$,          │
│                       │ $\Delta t \le 30\text{d}$), requiring attachment to the same work order. │
├───────────────────────┼──────────────────────────────────────────────────────────────────────────┤
│ `DIFFERENT_INCIDENT`  │ Reports describe physically distinct defects. This includes:             │
│                       │ - Distinct physical assets at different locations ($d > 75\text{m}$).    │
│                       │ - Co-located assets of distinct domains (e.g. streetlight vs sewer drain)│
│                       │ - Separate defect instances on the same street corridor.                 │
│                       │ - Re-occurrences reported after documented resolution of prior work.     │
├───────────────────────┼──────────────────────────────────────────────────────────────────────────┤
│ `INSUFFICIENT_EVIDENCE`│ Telemetry is too vague or degraded to make a safe determination.         │
│                       │ Examples: Missing coordinates without descriptive text; contradictory    │
│                       │ addresses; citizen descriptions too generic to locate the physical asset.│
└───────────────────────┴──────────────────────────────────────────────────────────────────────────┘
```

---

## 4. Individual Annotation Schema & Storage Architecture

Each annotator's judgments are stored independently in an append-only JSON Lines ledger prior to adjudication:

```json
{
  "annotation_id": "ANN-RUN-202611-00142",
  "case_id": "CE3-0042",
  "annotator_id": "ANN-02",
  "session_token_hash": "a4f89d...",
  "assigned_label": "SAME_INCIDENT",
  "confidence_likert": 5,
  "rationale": "Same pothole reported 12m apart on same block; descriptions match curb location.",
  "time_spent_seconds": 34.2,
  "timestamp_utc": "2026-11-15T14:22:18Z"
}
```

---

## 5. Disagreement Tracking & Adjudication Protocol

```
┌──────────────────────────────────────────────────────────────────────────────────────────────────┐
│                                 ADJUDICATION ESCALATION PATHWAY                                  │
├───────────────────────┬──────────────┬───────────────────────────────────────────────────────────┤
│ Agreement Structure   │ Proportion   │ Formal Protocol Resolution                                │
├───────────────────────┼──────────────┼───────────────────────────────────────────────────────────┤
│ Unanimous (3/3)       │ Target: ~85% │ Ground truth automatically established as the 3/3 label.  │
│ Majority (2/3)        │ Target: ~15% │ Ground truth established as the 2/3 majority label.       │
│                       │              │ Dissenting rationale logged for failure analysis.         │
│ Three-Way Split (1/1/1│ Target: <1%  │ Escalated to Independent Chief Adjudicator for binding     │
│                       │              │ arbitration after field telemetry inspection.             │
└───────────────────────┴──────────────┴───────────────────────────────────────────────────────────┘
```

---

## 6. Empirical Fleiss' Kappa Calculation & Integrity Standard

1. **Strict Post-Execution Calculation:** Fleiss' Kappa ($\kappa$) is computed **strictly after all 240 cases have been independently annotated** by `ANN-01`, `ANN-02`, and `ANN-03`:
   $$\kappa = \frac{\bar{P} - \bar{P}_e}{1 - \bar{P}_e}$$
2. **Quality Gate:** A threshold of $\kappa \ge 0.80$ (*almost perfect agreement*) is required before authorizing baseline benchmarking. If $\kappa < 0.80$, guidelines are refined and ambiguous categories re-adjudicated.
3. **Prohibition on Pre-Reporting:** No deliverable may claim an empirical Fleiss' Kappa value until the physical annotation study has concluded and raw human session logs are sealed.

---
*Signed and Approved — Human-in-the-Loop AI Research Panel, November 2026.*

