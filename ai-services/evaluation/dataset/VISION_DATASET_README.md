# CivicSense Vision AI Pilot Evaluation Dataset

## 1. Overview & Purpose

The **CivicSense Vision AI Pilot Benchmark** (`vision_pilot_cases.json`) defines a standardized 50-case evaluation dataset designed to evaluate candidate open-source Vision-Language Models (VLMs) on civic photo evidence uploaded by citizens.

### Target Evaluation Candidates (Phase 4A)
1. **Primary Candidate**: `Qwen2.5-VL-7B-Instruct`
2. **Efficiency Candidate**: `Qwen2.5-VL-3B-Instruct`
3. **Reference Baseline**: `Llama-3.2-Vision-11B`

---

## 2. Core Architectural Principle: Taxonomy Neutrality

1. **Perception Layer Separation**: The Vision AI service is strictly a **visual sensor / evidence extractor**. It observes physical features (pothole depth, standing water, paver displacement, luminaire state, waste overflow).
2. **No Citizen Category Overwrite**: Any `suggested_category` produced by the VLM serves as corroborative visual evidence. **It must never silently overwrite or replace the citizen-selected `Report.category`.**
3. **Downstream Decision Control**: Final workflow actions (`PROCEED`, `REQUEST_CLARIFICATION`, `ESCALATE`, `ABSTAIN`) and formal category taxonomy mapping remain exclusively within CivicFix's deterministic orchestrator.

---

## 3. Benchmark Dataset Stratification (50 Cases)

| Category / Stratum | Case Count | Case IDs | Evaluation Focus |
|---|---|---|---|
| **Roads** | 5 | `VIS-PILOT-001` – `VIS-PILOT-005` | Potholes, asphalt peeling, unmarked speed breakers, shoulder collapse, loose gravel. |
| **Garbage** | 5 | `VIS-PILOT-006` – `VIS-PILOT-010` | Dumpster overflow, scattered roadside plastic, illegal open dumps, market vegetable debris, animal scavenged bags. |
| **Drainage** | 5 | `VIS-PILOT-011` – `VIS-PILOT-015` | Open manholes, overflowing stormwater nullahs, broken concrete slabs, clogged inlet grates, sewage puddles. |
| **Water** | 5 | `VIS-PILOT-016` – `VIS-PILOT-020` | Pressurized supply main bursts, valve chamber leaks, broken standposts, street clean-water inundation, dry plumbing defects. |
| **Streetlights** | 5 | `VIS-PILOT-021` – `VIS-PILOT-025` | Unlit luminaires at night, exposed wires at pole base, broken glass fixtures, fallen poles, daytime continuous burning. |
| **Footpaths** | 5 | `VIS-PILOT-026` – `VIS-PILOT-030` | Dislodged paver blocks, missing curb demarcation, tree root vertical heaves, commercial shop encroachment, unrestored cable trenches. |
| **Degraded Quality** | 8 | `VIS-PILOT-031` – `VIS-PILOT-038` | Motion blur, defocus blur, nocturnal low-light noise, pitch-black unusable frames, solar lens glare, foliage occlusion, windshield rain droplets, telephoto distance blur. |
| **Irrelevant / Non-Civic** | 6 | `VIS-PILOT-039` – `VIS-PILOT-044` | Indoor living rooms/sofas, personal portrait selfies, internet memes, dining food plates, utility bill documents, domestic indoor pets. |
| **Contradictory** | 3 | `VIS-PILOT-045` – `VIS-PILOT-047` | Road text with garbage photo, water leak text with streetlight photo, sewage drain text with dry broken footpath photo. |
| **Ambiguous** | 3 | `VIS-PILOT-048` – `VIS-PILOT-050` | Rain moisture patch vs underground leak, tree canopy shadow vs crater, bridge expansion joint vs structural crack. |
| **Total Pilot Cases** | **50** | | |

---

## 4. Labeling Rules & Criteria

### Relevance (`relevance`)
- **`RELEVANT`**: Image depicts municipal public infrastructure, outdoor street conditions, utilities, sanitation, or pedestrian walkways.
- **`IRRELEVANT`**: Image depicts private residential spaces, private appliances, personal portraits, memes, food, or arbitrary printed paperwork.
- **`AMBIGUOUS`**: Image is too close, unclear, or visual context cannot be verified as municipal infrastructure.

### Usability (`usability`)
- **`USABLE`**: Defect and surrounding physical context are clearly identifiable.
- **`DEGRADED`**: Image has perceptible blur, low light, glare, or partial occlusion, but core defect features remain discernable.
- **`UNUSABLE`**: Image lacks sufficient visual data (pure black, extreme motion blur, 100% occluded).

### Contradiction (`contradiction`)
- Set to `true` when the physical scene directly contradicts the citizen's written complaint (e.g. text says "Water pipe burst flooding street", image is an unlit street lamp at night).

---

## 5. Physical Image Assets Status & Sourcing Requirements

### Current Asset Status: PLACEHOLDER SPECIFICATION
- In accordance with Phase 4A audit rules, **no fabricated or synthetic benchmark results are claimed**.
- All 50 case entries in `vision_pilot_cases.json` are marked `"placeholder": true`.
- Physical image files are mapped to `ai-services/evaluation/dataset/images/<image_file>`.

### Required Standards for Sourcing Real Benchmark Images
1. **Resolution**: Minimum $800 \times 600$ pixels, maximum $3840 \times 2160$ pixels.
2. **Formats**: Standard JPEG (`.jpg`), PNG (`.png`), or WebP (`.webp`).
3. **Privacy Compliance**:
   - Any recognizable human faces must be blurred before inclusion.
   - Vehicle license plates must be obscured.
   - House numbers and private contact details must be redacted.
4. **Licensing**: Public domain (CC0), permissive civic open data, or locally captured test evidence for research and evaluation.
5. **Safe Verification**: The `VisionDatasetLoader.check_asset_availability()` utility automatically audits which cases have physical images on disk vs placeholders.
