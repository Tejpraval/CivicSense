# CivicSense — Final Human Annotation Protocol & Statistical Pre-Registration

**Document Status:** FORMAL RESEARCH SPECIFICATION & PRE-REGISTERED EXPERIMENTAL PROTOCOL  
**Version:** 3.1.0-audited  
**Date:** November 3, 2026  
**Dataset Reference:** `CivicEval-III` ($N=240$) — 100% Authentic Empirical Municipal Benchmark  
**Candidate Corpus:** 7,508 Authentic Municipal Service Records (Chicago, SF, NYC)  
**Governance Authority:** AI Evaluation Engineering & Research Data Integrity Panel  

---

## 1. Research Mission & Empirical Dataset Context

### 1.1. Context & Epistemic Motivation
The CivicSense research program evaluates multi-modal municipal duplicate detection and epistemic decision routing across diverse urban environments. In Phase 7.2, to remediate methodological vulnerabilities identified during earlier audits, the synthetic benchmark was formally retired and replaced with **`CivicEval-III` ($N=240$)**, constructed exclusively from authentic, public open data service requests acquired from:
1. **City of Chicago 311** (`v6vf-nfxy`): 96 evaluation cases + 2,508 historical candidate corpus records.
2. **San Francisco DataSF 311** (`vw6y-z8j6`): 72 evaluation cases + 2,500 historical candidate corpus records.
3. **New York City 311** (`erm2-nwe9`): 72 evaluation cases + 2,500 historical candidate corpus records.

### 1.2. Protocol Objectives
This protocol establishes the formal methodological rules governing the independent **three-rater human annotation study** for `CivicEval-III`. Specifically, this document:
- Enforces strict two-view separation between algorithmic candidate evaluation and administrative reference evidence.
- Codifies the relationship-label taxonomy, confidence scales, and uncertainty categorization.
- Guarantees triple blinding (model blindness, ground-truth blindness, peer blindness) and order randomization.
- Formally pre-registers the mathematical definitions of Fleiss' multi-rater Kappa ($\kappa$), per-class agreement, prevalence adjustments, and disagreement adjudication rules.
- Pre-registers downstream model evaluation rules for candidate generation (Stage A) versus ranking/routing (Stage B).
- Mandates zero synthetic, simulated, or premature reporting of inter-rater reliability.

---

## 2. Operational Definition of Incident Duplication

### 2.1. Ground-Truth Duplicate Definition
Two municipal service requests $R_{\text{target}}$ and $R_{\text{candidate}}$ represent the **`SAME_INCIDENT`** if and only if:
> **Core Criterion:** Both requests report the identical physical, real-world defect, hazard, condition, or municipal issue situated at the exact same physical location (or within the continuous physical footprint of the defect) during an active, overlapping operational remediation window.

#### Concrete Inclusion Examples:
- **Pothole on Roadway:** A citizen reports a deep pothole in front of 1200 N Clark St at 09:00; a second citizen reports the same roadway depression in front of 1202 N Clark St at 14:30 on the same day.
- **Alley Light Outage:** A resident calls 311 reporting an alley light failure behind their building; three hours later, a neighbor calls regarding the identical unlit alley fixture.
- **Building-Wide Heating Failure:** Multiple apartment tenants in the same residential building submit complaints regarding a boiler shutdown on the same freezing morning.
- **Graffiti on Public Asset:** Two reports filed within 48 hours referencing the same tagged bus shelter or retaining wall.

### 2.2. Operational Definition of Distinct Incidents
A request is classified as **`DIFFERENT_INCIDENT`** when:
> **Novelty Criterion:** The request reports a separate, distinct physical event, location, or infrastructure element, even if temporally proximate or categorially identical.

#### Concrete Negative / Hard-Negative Examples:
- **Adjacent Infrastructure:** A complaint reporting an alley light out behind 1000 N Keystone Ave versus a candidate ticket reporting a street light out on the front roadway of 1000 N Keystone Ave (separate electrical circuits and fixtures).
- **Recurrent Complaints at Same Address:** A loud music complaint filed at an address on Friday evening versus a separate noise complaint filed at the same address on Sunday evening (distinct transient events).
- **Clustered Potholes:** Two separate potholes located 150 meters apart on the same major arterial boulevard (distinct physical repairs required by road crews).

### 2.3. Operational Definition of Insufficient Evidence
A request is classified as **`INSUFFICIENT_EVIDENCE`** when:
> **Ambiguity Criterion:** The evidentiary content provided in the municipal intake telemetry, address string, coordinates, and textual description is fundamentally inadequate to objectively prove or disprove duplicate linkage to any candidate ticket.

#### Concrete Insufficient Evidence Scenarios:
- **Telemetry Missing GPS:** Geographic coordinates are completely null ($(\text{lat}, \text{lon}) = \text{null}$), and the address is an unparseable or generic text string (e.g., "UNKNOWN INTERSECTION").
- **Generic Vague Prose with Multiple Plausible Matches:** Description is completely blank or says only "maintenance needed", with 15 active tickets in the immediate vicinity and no distinguishing asset numbers.
- **Unlinked Duplicate Closures without Parent ID:** The municipal dispatch notes state "Closed - duplicate ticket", but no parent ticket ID is recorded, and the candidate pool contains multiple equally plausible preceding tickets or zero matching tickets.

---

## 3. Relationship Label Schema & Data Model

Each annotator review records five discrete attributes per case:

```
┌───────────────────────────────────────────────────────────────────────────────────────────────────────┐
│                                CIVICEVAL-III ANNOTATION DATA MODEL                                    │
├────────────────────────────────────────┬───────────────────────┬──────────────────────────────────────┤
│ Attribute                              │ Data Type             │ Permitted Domain / Taxonomy          │
├────────────────────────────────────────┼───────────────────────┼──────────────────────────────────────┤
│ 1. Administrative Evidence Type        │ Categorical String    │ ADMINISTRATIVE_LINKED_PARENT         │
│                                        │                       │ ADMIN_UNLINKED_DUPLICATE_CLOSURE     │
│                                        │                       │ PROVISIONAL_NEGATIVE                 │
│                                        │                       │ INSUFFICIENT_EVIDENCE_TELEMETRY      │
├────────────────────────────────────────┼───────────────────────┼──────────────────────────────────────┤
│ 2. Human Decision                      │ Categorical Enum      │ SAME_INCIDENT                        │
│                                        │                       │ DIFFERENT_INCIDENT                   │
│                                        │                       │ INSUFFICIENT_EVIDENCE                │
├────────────────────────────────────────┼───────────────────────┼──────────────────────────────────────┤
│ 3. Matched Candidate ID                │ String or Null        │ INC-C-CE3-XXXX-YY (if SAME_INCIDENT) │
│                                        │                       │ null (if DIFFERENT or INSUFFICIENT)  │
├────────────────────────────────────────┼───────────────────────┼──────────────────────────────────────┤
│ 4. Annotator Confidence                │ Ordinal Enum          │ HIGH, MEDIUM, LOW                    │
├────────────────────────────────────────┼───────────────────────┼──────────────────────────────────────┤
│ 5. Uncertainty / Disagreement Reason   │ Categorical Enum      │ NONE                                 │
│                                        │                       │ TEMPORAL_LAG_EXCEEDS_WINDOW          │
│                                        │                       │ VAGUE_DESCRIPTION                    │
│                                        │                       │ MISSING_COORDINATES                  │
│                                        │                       │ MULTIPLE_PLAUSIBLE_CANDIDATES        │
│                                        │                       │ NO_MATCHING_CANDIDATE                │
│                                        │                       │ OUTSIDE_SPATIAL_RADIUS               │
│                                        │                       │ INSUFFICIENT_CONTEXT                 │
│                                        │                       │ CROSS_CATEGORY_AMBIGUITY             │
├────────────────────────────────────────┼───────────────────────┼──────────────────────────────────────┤
│ 6. Supporting Evidence Notes           │ Free-form Text String │ Annotator rationalization string     │
└────────────────────────────────────────┴───────────────────────┴──────────────────────────────────────┘
```

---

## 4. Two-View Architecture: Candidate Pool vs Reference Evidence Separation

To eliminate oracle leakage while providing adjudicators with full evidentiary context, the annotation harness implements **two strictly segregated views**:

```mermaid
flowchart TD
    subgraph MunicipalSource["Municipal Open Data Ground Reality"]
        RawIntake["Raw Target Service Request"]
        RawParents["Chicago Parent Foreign Keys (N=16)"]
        RawClosures["SF & NYC Duplicate Closure Notes (N=24)"]
    end

    subgraph CandidateGeneration["Candidate Generation Pipeline (Stage A)"]
        CorpusQuery["Spatiotemporal Corpus Query (d <= 500m, dt <= 30d)"]
        CapTruncation["Capacity Cap (K <= 20 Nearest)"]
        EvalPool["Frozen Evaluation Candidate Pool"]
    end

    subgraph AnnotationManifest["CivicEval-III Manifest Architecture"]
        ViewEval["EVALUATION VIEW (Blinded to Algorithms)
        - Original K <= 20 Candidates
        - Zero Oracle Injections
        - Excludes 3 Long-Lag Chicago Parents"]

        ViewAdj["ADJUDICATION REFERENCE VIEW (Adjudicators Only)
        - Official Chicago Parent Ticket Details
        - Spatial Distance & Reporting Lag
        - Explicit Flag: retrieved_in_candidate_pool = false/true
        - Exclusion Reason for Long-Lag Tickets"]
    end

    RawIntake --> CorpusQuery
    CorpusQuery --> CapTruncation --> EvalPool --> ViewEval
    RawParents --> ViewAdj
    RawClosures --> ViewAdj
```

### 4.1. Evaluation View Specifications
- **Contents:** Exactly the candidate pool generated by the Stage A spatiotemporal retrieval pipeline ($d \le 500.0\text{m}$, $\Delta t \le 30.0\text{d}$, $t_{\text{cand}} \le t_{\text{target}}$, $K \le 20$).
- **Strict Invariant:** The 3 Chicago administrative duplicate relationships excluded by the 30-day temporal window (`CE3-0004` lag $61.4\text{d}$, `CE3-0005` lag $51.1\text{d}$, `CE3-0014` lag $39.2\text{d}$) **must remain strictly excluded** from the evaluation pool.
- **Oracle Prohibition:** Never silently inject missing ground-truth parents into the candidate pool. Doing so would invalidate the empirical evaluation of Stage A candidate retrieval.

### 4.2. Adjudication Reference View Specifications
- **Contents:** The verified administrative linkage from official municipal records (Chicago parent ticket foreign key, exact coordinates, created date, physical distance, reporting lag, and municipal closure notes).
- **Visibility:** Marked visibly as external administrative evidence to assist panel adjudicators in understanding official municipal handling.
- **Integrity Tag:** Each case records `true_parent_retrieved_in_candidate_pool: bool`:
  - Exactly **13 cases** = `True` (Chicago confirmed pairs retrieved in candidate pool).
  - Exactly **3 cases** = `False` (`CE3-0004`, `CE3-0005`, `CE3-0014`, with reason `"EXCLUDED_TEMPORAL_WINDOW_EXCEEDS_30_DAYS"`).
  - Remaining **224 cases** = `False` (24 unlinked closures, 180 provisional negatives, 20 telemetry defects).

### 4.3. Strict Two-Stage Physical Separation & Access-Control Engine
To guarantee zero ground-truth leakage, CivicSense implements physical file separation and programmatic gating:
1. **Stage A Blind Manifest (`civic_eval_iii_stage_a_manifest.json`):**
   - Distributed to annotators.
   - Contains exclusively public intake telemetry and algorithmically retrieved candidate complaints.
   - Contains ZERO `adjudication_reference_view` structures, ZERO verified parent IDs, ZERO evidence strata tags, and ZERO peer submissions.
2. **Stage B Reference Manifest (`civic_eval_iii_stage_b_reference_manifest.json`):**
   - Stored in a separate reference partition.
   - Contains verified administrative parent records, reporting lags, and physical distances.
   - **Hard Adjudication Gate:** Accessible exclusively via `AnnotationAccessController.get_stage_b_view()` after all three independent Stage A submissions for a case are cryptographically locked.
3. **Interface Implementation Note:**
   - Dedicated web-based annotation UI remains unimplemented in the repository (production code in `server/` and `frontend/` remains untouched).
   - All blinding and access control is enforced via the verified programmatic engine in `ai-services/evaluation/scripts/annotation_access_control.py` and validated by `test_annotation_leakage_and_access_control.py`.

---

## 5. Blinding & Anti-Bias Verification Architecture

To preserve complete scientific integrity, the annotation harness enforces triple blinding:

```
┌───────────────────────────────────────────────────────────────────────────────────────────────────────┐
│                                TRIPLE BLINDING ENFORCEMENT MATRIX                                     │
├───────────────────────┬─────────────────────────────────────────────────┬─────────────────────────────┤
│ Blinding Dimension    │ Information Hidden from Human Raters            │ Verification Mechanism      │
├───────────────────────┼─────────────────────────────────────────────────┼─────────────────────────────┤
│ 1. Model Blindness    │ Model predictions, similarity scores, ranks,    │ Automated schema audit;     │
│                       │ decision boundaries, pipeline confidences       │ JSON keys strictly purged   │
├───────────────────────┼─────────────────────────────────────────────────┼─────────────────────────────┤
│ 2. Ground-Truth Blind │ Algorithmic ground-truth labels, evidence       │ Rater UI hides stratum;     │
│                       │ stratum ID, candidate is_true_parent flags      │ is_true_parent removed      │
├───────────────────────┼─────────────────────────────────────────────────┼─────────────────────────────┤
│ 3. Peer Blindness     │ Peer decisions, peer confidences, partial vote  │ Independent isolated rater  │
│                       │ tallies, consensus counters                     │ sessions & immutable storage│
└───────────────────────┴─────────────────────────────────────────────────┴─────────────────────────────┘
```

### 5.1. Randomized Case Presentation Sequences
To eliminate presentation order effects, fatigue bias, and cross-rater collusion, each rater evaluates cases in a distinct pseudorandom permutation of all 240 cases:
- **Rater 1 Order:** Generated with deterministic PRNG Seed `101`. First 5 cases: `CE3-0127`, `CE3-0209`, `CE3-0186`, `CE3-0083`, `CE3-0214`.
- **Rater 2 Order:** Generated with deterministic PRNG Seed `102`. First 5 cases: `CE3-0008`, `CE3-0191`, `CE3-0120`, `CE3-0037`, `CE3-0052`.
- **Rater 3 Order:** Generated with deterministic PRNG Seed `103`. First 5 cases: `CE3-0187`, `CE3-0232`, `CE3-0181`, `CE3-0049`, `CE3-0161`.

### 5.2. Epistemic Freedom & Immutability
- **Zero-Penalty Abstention:** Raters are explicitly instructed that choosing `INSUFFICIENT_EVIDENCE` is a valid, high-integrity decision whenever evidence is ambiguous or degraded.
- **Append-Only Immutability:** Once a rater submits their decision for a case, the submission is cryptographically timestamped and immutable. Revisions cannot be made based on subsequent cases or peer discussions.

---

## 6. Pre-Registered Statistical Protocol

### 6.1. Fleiss' Multi-Rater Kappa ($\kappa$) Mathematical Formulation
Let $N = 240$ be the total number of evaluation cases.  
Let $m = 3$ be the number of independent human raters per case.  
Let $k = 3$ be the number of mutually exclusive categories:
$$\mathcal{C} = \{1: \text{SAME\_INCIDENT},\ 2: \text{DIFFERENT\_INCIDENT},\ 3: \text{INSUFFICIENT\_EVIDENCE}\}$$

Let $n_{ij}$ denote the number of raters who assigned the $i$-th case ($i = 1, \dots, N$) to the $j$-th category ($j = 1, \dots, k$), such that:
$$\sum_{j=1}^k n_{ij} = m \quad \forall i \in \{1, \dots, N\}$$

#### 1. Per-Case Observed Agreement Proportion ($P_i$):
$$P_i = \frac{1}{m(m - 1)} \sum_{j=1}^k n_{ij}(n_{ij} - 1) = \frac{1}{m(m - 1)} \left( \sum_{j=1}^k n_{ij}^2 - m \right)$$
For $m = 3$:
$$P_i = \frac{1}{3 \times 2} \left( \sum_{j=1}^3 n_{ij}^2 - 3 \right) = \frac{1}{6} \left( \sum_{j=1}^3 n_{ij}^2 - 3 \right)$$
Possible values of $P_i$ for $m=3$:
- Unanimous vote $(3, 0, 0)$: $P_i = \frac{1}{6}(9 - 3) = 1.0$
- Split vote $(2, 1, 0)$: $P_i = \frac{1}{6}(4 + 1 - 3) = \frac{2}{6} \approx 0.3333$
- Complete split $(1, 1, 1)$: $P_i = \frac{1}{6}(1 + 1 + 1 - 3) = 0.0$

#### 2. Mean Observed Agreement Across All Cases ($\bar{P}$):
$$\bar{P} = \frac{1}{N} \sum_{i=1}^N P_i$$

#### 3. Overall Proportion of Assignments to Category $j$ ($p_j$):
$$p_j = \frac{1}{N m} \sum_{i=1}^N n_{ij}$$
Note that $\sum_{j=1}^k p_j = 1.0$.

#### 4. Expected Agreement by Chance ($\bar{P}_e$):
$$\bar{P}_e = \sum_{j=1}^k p_j^2 = p_1^2 + p_2^2 + p_3^2$$

#### 5. Fleiss' Multi-Rater Kappa ($\kappa$):
$$\kappa = \frac{\bar{P} - \bar{P}_e}{1 - \bar{P}_e}$$

#### 6. Large-Sample Variance and Standard Error under Null Hypothesis ($H_0: \kappa = 0$):
$$\text{Var}_0(\kappa) = \frac{2}{N m (m - 1) (1 - \bar{P}_e)^2} \left[ \bar{P}_e - (2m - 3)\bar{P}_e^2 + 2(m - 2)\sum_{j=1}^k p_j^3 \right]$$
For $m = 3$:
$$\text{Var}_0(\kappa) = \frac{2}{6 N (1 - \bar{P}_e)^2} \left[ \bar{P}_e - 3\bar{P}_e^2 + 2\sum_{j=1}^k p_j^3 \right] = \frac{1}{3 N (1 - \bar{P}_e)^2} \left[ \bar{P}_e - 3\bar{P}_e^2 + 2\sum_{j=1}^3 p_j^3 \right]$$

$$\text{SE}(\kappa) = \sqrt{\text{Var}_0(\kappa)}$$

#### 7. Test Statistic and 95% Confidence Interval:
$$z = \frac{\kappa}{\text{SE}(\kappa)}$$
$$\text{CI}_{95\%} = \left[ \kappa - 1.96 \cdot \text{SE}(\kappa),\ \kappa + 1.96 \cdot \text{SE}(\kappa) \right]$$

#### 8. Interpretation Standard (Fleiss, 1971; Landis & Koch, 1977):
```
┌─────────────────────────┬───────────────────────────────────────────────┐
│ Fleiss' Kappa Range     │ Qualitative Interpretation of Agreement       │
├─────────────────────────┼───────────────────────────────────────────────┤
│ < 0.00                  │ Poor agreement (less than chance)             │
│ 0.00 – 0.20             │ Slight agreement                              │
│ 0.21 – 0.40             │ Fair agreement                                │
│ 0.41 – 0.60             │ Moderate agreement                            │
│ 0.61 – 0.80             │ Substantial agreement                         │
│ 0.81 – 1.00             │ Almost perfect / Excellent agreement          │
└─────────────────────────┴───────────────────────────────────────────────┘
```

### 6.2. Per-Class Specific Agreement Metrics
Because global $\kappa$ summarizes across all three classes, per-class specific agreement will be reported for each category $j \in \{\text{SAME}, \text{DIFF}, \text{INSUF}\}$:
$$P_{pos, j} = \frac{2 \sum_{i=1}^N \binom{n_{ij}}{2}}{m \sum_{i=1}^N n_{ij}} = \frac{\sum_{i=1}^N n_{ij}(n_{ij} - 1)}{(m - 1) N m p_j}$$
This measures rater reliability specifically on identifying duplicates versus negatives without distortion by the majority negative class.

### 6.3. Prevalence Paradox Consideration
Given that municipal 311 data is heavily skewed toward non-duplicates ($p_{\text{DIFF}} \approx 0.75$), the high chance agreement $\bar{P}_e$ can artificially depress $\kappa$ even when observed agreement $\bar{P}$ is high (Feinstein & Cicchetti, 1990). Therefore, the study pre-registers the simultaneous reporting of:
1. Raw Percent Agreement ($\bar{P}$).
2. Fleiss' Multi-Rater Kappa ($\kappa$) with 95% CI.
3. Per-class positive agreement for all three categories.

### 6.4. Missing Data & Rater Non-Completion Protocol
- **Complete-Case Requirement:** Every case in the evaluation benchmark ($N=240$) must have complete ratings from all 3 raters.
- **Zero Imputation Policy:** Under no circumstances will missing annotations be filled via algorithmic imputation, synthetic sampling, or prior distribution averages.
- **Rater Replacement Protocol:** If a rater fails to complete all 240 evaluations, their incomplete batch will be fully invalidated, and an alternate qualified human annotator will execute the entire 240-case randomized sequence anew.

---

## 7. Disagreement Adjudication & Downstream Evaluation Rules

### 7.1. Adjudication Workflow
Once all three raters have submitted their complete evaluations ($3 \times 240 = 720$ individual reviews), cases will be adjudicated as follows:

```
┌───────────────────────────────────────────────────────────────────────────────────────────────────────┐
│                               DISAGREEMENT ADJUDICATION WORKFLOW                                      │
├─────────────────────┬───────────────┬─────────────────────────────────────────────────────────────────┤
│ Rater Vote Pattern  │ Agreement Type│ Adjudication Procedure & Consensus Assignment                   │
├─────────────────────┼───────────────┼─────────────────────────────────────────────────────────────────┤
│ 3–0 Unanimous       │ UNANIMOUS_3_0 │ Direct consensus adoption of unanimous label.                   │
├─────────────────────┼───────────────┼─────────────────────────────────────────────────────────────────┤
│ 2–1 Majority        │ MAJORITY_2_1  │ Majority label adopted as consensus. Minority rater's           │
│                     │               │ uncertainty reason logged for qualitative error analysis.       │
├─────────────────────┼───────────────┼─────────────────────────────────────────────────────────────────┤
│ 1–1–1 Complete Split│ SPLIT_LEAD_REV│ Escalated to Senior Research Adjudicator. Adjudicator inspects  │
│                     │               │ both Evaluation View and Adjudication Reference View.           │
│                     │               │ If physical ambiguity remains irreconcilable, designated as     │
│                     │               │ INSUFFICIENT_EVIDENCE.                                          │
└─────────────────────┴───────────────┴─────────────────────────────────────────────────────────────────┘
```

### 7.2. Downstream Model Evaluation Protocol
Adjudicated labels will serve as the benchmark for evaluating all nine baseline models and CivicSense under two distinct evaluation stages:

#### Stage A: Candidate Generation Retrieval Evaluation
- **Metric:** Recall@$K_{\text{gen}}$ ($K=20, d \le 500\text{m}, \Delta t \le 30\text{d}$).
- **Evaluation Rule:** Evaluates whether the ground-truth parent was successfully retrieved into the candidate pool.
- **Preserved Finding:** The 3 Chicago cases with reporting lag $>30\text{d}$ (`CE3-0004`, `CE3-0005`, `CE3-0014`) count strictly as unretrieved ($13/16 = 81.25\%$).

#### Stage B: Candidate Ranking & Decision Routing Evaluation
1. **Adjudicated `SAME_INCIDENT` Cases:**
   - **Evaluated On:** Ranking Recall@1, MRR, Decision Routing Accuracy.
   - **Target Behavior:** Model ranks true parent at Rank 1 and outputs `ATTACH_TO_EXISTING`.
2. **Adjudicated `DIFFERENT_INCIDENT` Cases:**
   - **Evaluated On:** Novelty Detection Specificity, False Positive Rate.
   - **Target Behavior:** Model rejects all candidates and outputs `CREATE_NEW_INCIDENT`.
3. **Adjudicated `INSUFFICIENT_EVIDENCE` Cases:**
   - **Evaluated On:** Epistemic Abstention Accuracy, Telemetry Defect Routing.
   - **Target Behavior:** Model identifies information deficit and outputs `MANUAL_REVIEW_REQUIRED` or `ABSTAIN`.
   - **Penalty:** System is penalized if it autonomously merges an ambiguous ticket without human verification.

---

## 8. Research Integrity Mandate: Zero Premature Kappa Reporting

To protect the empirical authenticity of the CivicSense research record:
- **`fleiss_kappa_status` is explicitly set to `"PENDING_COMPLETION_OF_HUMAN_STUDY"`** in all manifests.
- Under no circumstances will a simulated, synthetic, or estimated Fleiss' $\kappa$ be reported as empirical finding.
- The mathematical formulas pre-registered in Section 6 will be executed via automated calculation scripts only when all 720 empirical ratings have been collected and verified.

---

## 9. Sign-Off & Governance Authority

- **Protocol Specification Version:** 3.1.0-audited
- **Lead Research Data Governance Officer:** AI Evaluation Engineering & Research Governance Panel
- **Status:** APPROVED AND FROZEN FOR HUMAN STUDY LAUNCH

