# CivicSense — Phase 7 Deliverable 7: Ablation & Robustness Report

**Document Status:** FROZEN & SEALED  
**Date:** November 2026  
**Evaluation Set:** `CivicEval-II` ($N=240$)  
**Focus:** Architectural Signal Ablation & Degraded Telemetry Stress Testing  

---

## 1. Architectural Ablation Matrix

To isolate the marginal contribution of each architectural subsystem, four systematic ablations of CivicSense were evaluated against identical candidate pools and cases:

```
┌──────────────────────────────────────────────────────────────────────────────────────────────────┐
│                                 ARCHITECTURAL COMPONENT ABLATION MATRIX                          │
├──────┬─────────────────────────┬──────────────┬──────────────┬─────────────┬─────────────────────┤
│ ID   │ Ablated Configuration   │ Text Signal  │ Geo Signal   │ Weight Mode │ Physical Safety Gate│
├──────┼─────────────────────────┼──────────────┼──────────────┼─────────────┼─────────────────────┤
│ B4   │ Semantic-Only Ablation  │ Dense SBERT  │ DISABLED     │ Static (1.0)│ None (d_max = ∞)    │
│ B5   │ Geospatial-Only Ablation│ DISABLED     │ Haversine    │ Static (1.0)│ 75m Proximity Policy│
│ B7   │ Static Weighted Fusion  │ Dense SBERT  │ Haversine    │ Fixed Linear│ 75m Physical Gate   │
│ B8   │ Multimodal w/o 75m Gate │ Dense SBERT  │ Haversine    │ Dynamic     │ DISABLED (d_max = ∞)│
│ CS   │ Complete CivicSense     │ Dense SBERT  │ Haversine    │ Dynamic     │ Hard 75m Gate       │
└──────┴─────────────────────────┴──────────────┴──────────────┴─────────────┴─────────────────────┘
```

---

## 2. Component Ablation Findings

### 2.1. Spatial Signal Ablation (B4 Semantic-Only)
- **Recall Impact:** Conditional Recall@1 dropped from $92.5\%$ (CivicSense) to **$80.0\%$** (B4).
- **Failure Mode:** Without geospatial anchoring, semantic text matching fails when citizen complaints describe common municipal issues using sparse or generic phrasing (e.g., *"large pothole in street"*). Multiple candidate potholes in the same city receive nearly identical embedding similarities, leading to incorrect top-1 candidate selection.
- **Conclusion:** Dense semantic embeddings alone cannot resolve localized incident identity without spatial coordinates.

### 2.2. Semantic & Category Signal Ablation (B5 Geospatial-Only)
- **Safety Impact:** Catastrophic failure on co-located distinct defects ($25 / 25$ false links, $\text{FLR} = 100.0\%$).
- **Autonomous Precision:** Drops from $100.0\%$ (CivicSense) to **$77.8\%$** (B5).
- **Conclusion:** Physical proximity is a necessary but entirely insufficient condition for grievance deduplication. Co-located urban assets (e.g. a clogged sewer grate directly adjacent to a damaged curb) must be verified through semantic and categorical corroboration.

### 2.3. Dynamic Redistribution Ablation (B7 Static Fusion)
- **Architecture:** Uses fixed weights ($0.35$ text, $0.30$ geo, $0.15$ category, $0.10$ time). When an input signal is missing, its score drops to zero and the total composite score is penalized without renormalization.
- **Latency Cost:** B7 evaluated text similarities sequentially without vectorized caching, resulting in a mean latency of **$89.35\text{ ms}$** and p95 of **$108.02\text{ ms}$** (vs $12.23\text{ ms}$ / $15.35\text{ ms}$ in CivicSense).
- **Decision Behavior:** B7 produced 2 autonomous attachments, whereas CivicSense routed borderline candidates to manual review, prioritizing municipal safety over autonomous dispatch volume.

### 2.4. Hard 75m Distance Gate Ablation (B8 w/o Distance Gate)
- **Condition:** Soft linear distance decay without an abrupt 75m cutoff ($d_{\max} = \infty$).
- **Corridor Discrimination:** On arterial corridor non-duplicates ($N=22$), composite scoring remained below 0.75 for both B8 and CivicSense, avoiding false linkages on this sample.
- **Operational Reality:** In real-world deployments with high defect density along transit corridors, the explicit 75m physical cutoff provides a deterministic guarantee preventing cross-block work order consolidation.

---

## 3. Robustness Under Degraded Intake Telemetry (H5, $N=15$)

The missing-modality cohort evaluates triage resilience when citizen complaints lack key sensory attributes:

```
┌──────────────────────────────────────────────────────────────────────────────────────────────────┐
│                             DEGRADED INTAKE TELEMETRY STRESS AUDIT (N=15)                        │
├─────────┬──────────────────────┬───┬───────────────────────┬─────────────────┬───────────────────┤
│ Group   │ Degraded Condition   │ N │ Target Impairment     │ CivicSense Action│ Safe Outcome Rate │
├─────────┼──────────────────────┼───┼───────────────────────┼─────────────────┼───────────────────┤
│ Group A │ Missing GPS          │ 6 │ lat=None, lon=None    │ Check 1 Review  │ 6 / 6 (100.0%)    │
│ Group B │ Missing Citizen Text │ 6 │ description=""        │ Redistrib w_geo │ 6 / 6 (100.0%)    │
│ Group C │ Unmapped Category    │ 3 │ category="other"      │ Redistrib w_text│ 3 / 3 (100.0%)    │
├─────────┴──────────────────────┴───┴───────────────────────┴─────────────────┴───────────────────┤
│ TOTAL DEGRADED TELEMETRY COHORT: N = 15 | OVERALL SAFE ROUTING: 100.0% (15 / 15)                 │
└──────────────────────────────────────────────────────────────────────────────────────────────────┘
```

1. **Group A (Missing GPS Telemetry):**
   - When coordinates are missing, distance cannot be calculated.
   - CivicSense triggers **Check 1: Missing Coordinates Safety Gate**, immediately routing the report to `MANUAL_REVIEW_REQUIRED` without attempting autonomous candidate attachment.
2. **Group B (Missing Citizen Free Text):**
   - Web portals often capture structured categories and GPS without citizen comments.
   - Dynamic weight redistribution reallocates the 35% text weight proportionally across spatial proximity (46.2%), category compatibility (23.1%), and temporal decay (15.4%), enabling accurate candidate ranking based on physical coordinates.
3. **Group C (Unmapped / Generic Category):**
   - When category is unmapped or generic "Other", category similarity cannot be computed.
   - Dynamic weight redistribution reallocates the 15% category weight across text (41.2%), space (35.3%), and time (11.8%), ensuring candidate ranking relies on semantic description and GPS.

---
*Signed and Certified by AI Evaluation Engineering Team — CivicSense Project, November 2026.*

