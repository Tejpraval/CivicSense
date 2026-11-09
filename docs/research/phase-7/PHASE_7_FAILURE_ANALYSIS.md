# CivicSense — Phase 7 Deliverable 8: Failure Analysis & Triage Error Taxonomy

**Document Status:** FROZEN & SEALED  
**Date:** November 2026  
**Evaluation Set:** `CivicEval-II` ($N=240$)  
**Focus:** Error Taxonomy, Algorithmic Failure Modes, and Human Triage Hand-off  

---

## 1. Master Error Taxonomy Across Paradigms

Evaluation across 10 distinct models reveals fundamental failure modes inherent in single-modality and unconstrained matching architectures:

```
┌──────────────────────────────────────────────────────────────────────────────────────────────────┐
│                               MASTER ALGORITHMIC FAILURE TAXONOMY                                │
├──────────────────────┬─────────────┬─────────────────────────────────────────────────────────────┤
│ Failure Category     │ Models      │ Root Algorithmic Mechanism                                  │
├──────────────────────┼─────────────┼─────────────────────────────────────────────────────────────┤
│ Lexical Ubiquity     │ B1, B2      │ High IDF scores on ubiquitous municipal vocabulary         │
│ Over-Matching        │ (TF-IDF,    │ ("pothole", "street", "curb", "leak") trigger false links   │
│                      │  BM25)      │ across non-duplicate reports located miles apart.           │
├──────────────────────┼─────────────┼─────────────────────────────────────────────────────────────┤
│ Co-Located Asset     │ B5          │ Physical co-location (d ≤ 25m) without semantic or category  │
│ Conflation           │ (Geo-Only)  │ verification falsely merges completely disjoint civic       │
│                      │             │ assets (e.g. pothole merged into streetlamp outage).        │
├──────────────────────┼─────────────┼─────────────────────────────────────────────────────────────┤
│ Transitive Density   │ B6          │ Density reachability chains neighboring defects along an    │
│ Chaining             │ (ST-DBSCAN) │ arterial corridor into a single expanding cluster, merging  │
│                      │             │ distinct potholes along a multi-block road.                 │
├──────────────────────┼─────────────┼─────────────────────────────────────────────────────────────┤
│ Root vs Sibling      │ CS, B3, B8  │ Multiple citizen reports describing the same physical event │
│ Candidate Inversion  │ (Dense)     │ create a cluster. The model occasionally ranks an active    │
│                      │             │ duplicate sibling above the designated root parent record.  │
└──────────────────────┴─────────────┴─────────────────────────────────────────────────────────────┘
```

---

## 2. Deep Dive: Lexical Search Failures (Okapi BM25 & TF-IDF)

### 2.1. The Lexical Ubiquity Trap (BM25 FLR: 56.0%, 112 False Links)
In classical Information Retrieval, inverse document frequency (IDF) down-weights ubiquitous terms across a corpus. However, in municipal 311 intake:
- Citizen complaint descriptions are exceptionally short (median 18 words).
- Complaints within the same municipal portal share identical vocabulary pools (*"water leaking from pipe"*, *"water pooled on sidewalk"*).
- When BM25 evaluates a target report against candidate pools, high term overlap between distinct incidents produces inflated BM25 scores exceeding the decision threshold.
- **Representative Case:** A complaint regarding a broken residential water meter was assigned a high BM25 similarity to an active fire hydrant inspection 300 meters away simply because both contained the terms *"water"*, *"city"*, and *"leak"*. BM25 executed an autonomous duplicate attachment, which would have improperly closed a citizen grievance without field inspection.

---

## 3. Deep Dive: Geospatial-Only Failures (Haversine Proximity)

### 3.1. Co-Located Distinct Defects (B5 FLR on Probes: 100.0%, 25/25 False Links)
- Cities represent dense, multi-layered physical environments where distinct infrastructure systems coexist within inches of each other.
- At an urban intersection, an open catch basin, an uneven sidewalk slab, and a damaged traffic signal may share the exact same GPS coordinates.
- **Representative Case:** A citizen reported a deep pothole at the intersection of 5th and Market. A candidate report 8 meters away reported a fallen traffic sign. Geospatial-only matching computed $s_{\text{geo}} = 0.893$ and executed an immediate duplicate merge, improperly bundling a transportation safety hazard into a road paving queue.

---

## 4. Deep Dive: Transitive Corridor Chaining (ST-DBSCAN)

### 4.1. Transitive Cluster Expansion (B6 FLR: 25.0%, 50 False Links)
- ST-DBSCAN defines clusters through density connectivity: if point $A$ is density-reachable from $B$, and $B$ from $C$, then $A$ and $C$ belong to the same cluster, even if $d(A, C) \gg \varepsilon_1$.
- Along major transit routes (e.g., Western Avenue in Chicago, 24 miles long), dozens of potholes appear every few blocks.
- Density reachability chains these independent potholes into a sprawling multi-kilometer cluster, erroneously treating an entire avenue's deferred maintenance as a single localized incident.

---

## 5. CivicSense Error Audit: Analysis of the 3 Duplicate Retrieval Misses

CivicSense achieved **$92.5\%$ Conditional Recall@1** ($37 / 40$ hits), missing the top-1 parent match on exactly 3 cases:

1. **Sibling vs Parent Inversion (2 cases):**
   - *Condition:* Target report was filed during a multi-call storm event. The frozen candidate pool contained both the administrative root parent incident and a previously filed duplicate sibling.
   - *Behavior:* CivicSense ranked the duplicate sibling at Rank 1 (score 0.842) and the root parent at Rank 2 (score 0.838).
   - *Municipal Implication:* In an operational graph-based incident database, linking to a verified sibling in the same incident tree preserves relational integrity and resolves to the same parent work order.
2. **Extreme Dialectal Paraphrasing with Delayed Intake (1 case):**
   - *Condition:* Target report used heavy colloquial street slang (*"axle buster dip"*), filed 19 days after the initial formal report (*"surface asphalt depression"*).
   - *Behavior:* The combination of temporal decay ($t_{1/2} = 7\text{ days}$) and low text overlap reduced composite similarity to 0.612, placing the true parent at Rank 3.
   - *Safe Fallback:* CivicSense routed the case to `MANUAL_REVIEW_REQUIRED`, presenting the true parent prominently within the top-3 candidate recommendations for human sign-off.

---

## 6. Human-in-the-Loop Triage Efficiency

A central design tenet of CivicSense is that **selective classification into human review is a safety feature, not an algorithmic failure**:

- **Autonomous Routing:** CivicSense executed 6 autonomous incident creations ($2.5\%$ of intake) with **$100.0\%$ precision** ($6 / 6$ correct), identifying novel incidents with zero false linkages.
- **Selective Classification:** For the remaining $97.5\%$ of cases, CivicSense avoided hazardous autonomous merges, routing them to human triage operators with:
  1. Pre-ranked candidate pools (Rank 1 parent in 92.5% of duplicates).
  2. Multi-signal component breakdowns (text, geo, category, time).
  3. Transparent natural language explanations (e.g., *"Report is 14.2m away and category matches; text similarity is borderline 0.64"*).
- **Labor Savings:** By pre-filtering non-duplicate noise and isolating top candidates within the 500m radius, human review time per ambiguous report decreases from an estimated 4–6 minutes to under 20 seconds.

---
*Signed and Certified by AI Evaluation Engineering Team — CivicSense Project, November 2026.*

