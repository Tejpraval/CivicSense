# CIVICSENSE FORENSIC ARCHITECTURE AUDIT: CHATBOT, RAG PIPELINE, AND AGENTIC AI WORKFLOW
**Document Reference:** `docs/research/architecture/CIVICSENSE_CHATBOT_RAG_AGENTIC_ARCHITECTURE_AUDIT.md`
**Audit Date:** 2026-11-18
**Author:** Senior AI Architect & System Auditor
**Repository Working Tree:** Commit `fabf0c8` (`main`)
**Audit Status:** RECONCILED & CODE-GROUNDED (Read-Only Forensic Audit)

---

## EXECUTIVE SUMMARY

This audit provides a comprehensive, source-code-grounded forensic investigation into the conversational, retrieval, and autonomous mechanisms implemented across the CivicSense codebase. Every architectural claim, pipeline stage, and governance boundary documented herein has been verified against the physical source code in `frontend/`, `server/`, and `ai-services/`.

### Key Forensic Conclusions
1. **Chatbot Architecture:** **Hybrid Rule-Based + Database-Grounded + LLM Conversational Synthesis**. The chatbot does *not* query an ungrounded general LLM, nor does it perform vector RAG over municipal manuals. Instead, it combines deterministic regex intent classification, role-scoped MongoDB context gathering, constrained database-grounded prompt synthesis via Google Gemini (`gemini-3.1-flash-lite`) or local development Ollama (`llama3.2:3b`), and a deterministic Express fallback (`directAnswer`).
2. **CivicFix RAG Pipeline:** **Controlled In-Memory Document Retrieval-Augmented Generation**. CivicFix implements an 8-stage pipeline combining deterministic boundary checks, sentence-transformer semantic retrieval (`all-MiniLM-L6-v2`) over 6 Citizen Charter SOP markdown documents, and multi-agent evidence sufficiency (`EvidenceAgentC2`) and workflow decision (`DecisionAgentC3`) generation with strict deterministic safety guards.
3. **Similarity Engine Distinction:** **Multi-Signal Record Linkage & Deduplication**, *not* RAG. `api/similarity/engine.py` computes dense semantic, TF-IDF, Haversine spatial, and temporal decay scores to cluster duplicate citizen reports. It does not augment an LLM with external knowledge.
4. **Agentic AI Classification:** **Agentic Workflow with Mandatory Human-in-the-Loop Governance** (Semi-Autonomous Tier 2–3). The triage service (`agentTriageService.js`) autonomously scans reports and proposes structured actions (`ActionProposal`), but strict architectural and RBAC guardrails prohibit autonomous execution without explicit supervisor/administrator review and approval.
5. **Concurrency & Locking Reality:** Distributed lease locking (`AgentLock`) protects the execution of the triage scheduler cycle, and atomic state transitions protect proposal execution. However, **duplicate proposals for distinct reports arriving during cold-start novel bursts remain possible** (demonstrated in Phase 5.3 experiment EXP-08).
6. **Production Fallback Reality:** Local Ollama execution is a **development fallback only**. The Render production deployment relies entirely on Google Gemini; Ollama is not provisioned or reachable in the Render container environment.

---

## PART A — CHATBOT ARCHITECTURE INVESTIGATION

### 1. Architecture Classification
The CivicSense chatbot (`CivicAssistantModal.jsx` / `assistantService.js` / `agent.py`) is classified as a:
> **Hybrid Chatbot combining Deterministic Intent Routing, Role-Scoped Database Context Retrieval, Constrained LLM Synthesis, and Deterministic Fallback.**

It is **NOT** a standalone rule-based chatbot, **NOT** an unconstrained LLM API chatbot, and **NOT** a vector-RAG chatbot over document knowledge bases.

---

### 2. End-to-End Request Lifecycle & Source Code Trace

```
[Citizen / Supervisor / Worker / Authority UI]
                 │
                 ▼ (1) POST /api/assistant/chat { message, conversationHistory }
    [Express Web Gateway (Port 5000)]
                 │
                 ├── (2) protect Middleware (JWT verification & user hydration)
                 │
                 ├── (3) assistantController.handleAssistantChat
                 │
                 ├── (4) assistantService.handleAssistantChat
                 │         ├── classifyIntent (Regex & Role rules: 35+ intent classes)
                 │         ├── gatherContextFacts (Queries MongoDB: Report, Incident, Assignment, User, Proposal)
                 │         └── buildDirectAnswerFallback (Generates deterministic offline answer)
                 │
                 ▼ (5) POST ${AI_SERVICE_URL}/agent/chat (FastAPI Port 8000, 12s timeout)
    [FastAPI AI Microservice]
                 │
                 ├── (6) agent_chat Router (ai-services/api/routers/agent.py)
                 │         ├── get_inference_client (Gemini 3.1 Flash-Lite / dev Ollama Llama 3.2:3b)
                 │         ├── Dynamic System Prompt Construction (Role rules + facts_block)
                 │         └── Non-streaming Generation with temperature=0.2
                 │
                 ▼ (7) If LLM inference fails or circuit opens
                 └── Fallback to facts_block rule-based synthesis in FastAPI,
                     or directAnswer deterministic fallback in Express.
```

#### Detailed Stage-by-Stage Verification:

1. **Frontend Chat Component:**
   - **File:** `frontend/src/components/assistant/CivicAssistantModal.jsx` (Lines 219–265)
   - **Behavior:** The component captures user text, retains the last 6 messages (`conversationHistory.slice(-6)`), displays role-specific quick action chips, and handles interactive proposal reviews for operational supervisors.
   - **API Client:** `frontend/src/services/assistantService.js` (Lines 10–34) executes `api.post('/assistant/chat', { message, conversationHistory, context })`.

2. **Express Route & Authentication:**
   - **File:** `server/src/routes/assistantRoutes.js` (Lines 9–14)
   - **Middleware:** `protect` (`server/src/middleware/auth.js`) verifies the JWT bearer token, decrypts the payload, and binds `req.user` (including `_id`, `role`, and `department`).
   - **Controller:** `server/src/controllers/assistantController.js` (Lines 7–14) invokes `assistantService.handleAssistantChat(req.body, req.user)`.

3. **Intent Classification Engine:**
   - **File:** `server/src/services/assistantService.js` (Lines 88–410, `classifyIntent`)
   - **Mechanism:** Deterministic regex pattern matching tailored by user role (`citizen`, `field_worker`, `supervisor`, `authority`, `admin`).
   - **Recognized Intents:** Includes `report_status`, `incident_detail`, `submit_guidance`, `sla_tracking`, `worker_tasks`, `task_action`, `safety_guidelines`, `daily_route`, `team_workload`, `unassigned_backlog`, `rework_review`, `department_metrics`, `budget_forecast`, `system_health`, etc.

4. **Role-Scoped Database Retrieval (`gatherContextFacts`):**
   - **File:** `server/src/services/assistantService.js` (Lines 412–2248)
   - **Mechanism:** Before contacting any AI model, the Express service executes targeted, read-only Mongoose queries against the primary MongoDB cluster:
     - `Report.find({ userId: user._id })` (enforcing strict ownership for citizens)
     - `Incident.findById(...)`
     - `Assignment.find({ assignedWorkerId: user._id })` (scoped for field workers)
     - `ActionProposal.find({ status: 'pending_approval' })` (scoped for supervisors)
     - `Incident.find({ assignedDepartment: user.department })` (scoped for department authorities)
   - **Security Boundary:** Raw database IDs, password hashes, and cross-department records are filtered before prompt construction.

5. **FastAPI AI Dispatch & Timeout Contract:**
   - **File:** `server/src/services/assistantService.js` (Lines 2275–2315)
   - **Endpoint:** `POST ${AI_SERVICE_URL}/agent/chat`
   - **Request Payload:** `{ message, user_role, intent, verified_facts, department, conversation_history }`
   - **Resilience:** Wrapped in an `AbortController` with a strict 12,000ms deadline.

6. **FastAPI Inference Router:**
   - **File:** `ai-services/api/routers/agent.py` (Lines 40–223, `agent_chat`)
   - **Model Selection:** `get_inference_client(client_type="text")` retrieves `ProductionGeminiClient` (`gemini-3.1-flash-lite`) or `ProductionOllamaClient` (`llama3.2:3b`).
   - **Prompt Assembly (Lines 182–192):** The system prompt binds:
     1. User Role Persona & Boundaries
     2. Exact Intent Instructions (20+ specialized intent rule blocks)
     3. Anti-Hallucination Directive: *"You MUST ONLY state facts present in VERIFIED DATABASE FACTS. If information is absent, explicitly state that it is not available in municipal records."* (Constrained, database-grounded generation; not an ungrounded general LLM).
     4. Formatted `VERIFIED DATABASE FACTS:` text block.

7. **Multi-Tier Graceful Degradation:**
   - **Tier 1 (FastAPI LLM Failure):** If Gemini/Ollama throws an exception or quota limit, `agent.py` (Lines 210–223) synthesizes a deterministic response directly from `facts_block`.
   - **Tier 2 (FastAPI Network/Service Failure):** If FastAPI is unreachable or exceeds the 12s timeout, `assistantService.js` (Lines 2310–2323) catches the error and returns `directAnswer`, a deterministic string compiled in Express from MongoDB facts.

---

### 3. Forensic Answers to Specific Part A Questions

| Question | Forensic Answer | Exact Code Reference |
|---|---|---|
| **Chatbot Architecture Classification** | Hybrid (Rule-based routing + DB Fact Grounding + Constrained LLM Synthesis + Fallback) | `server/src/services/assistantService.js:88-410, 2250-2323` |
| **User Message Submission Handler** | `handleSend()` in React; `assistantService.chat()` in JS client | `frontend/src/components/assistant/CivicAssistantModal.jsx:219-265` |
| **Express Route & Controller** | `POST /api/assistant/chat` -> `assistantController.handleAssistantChat` | `server/src/routes/assistantRoutes.js:9`; `server/src/controllers/assistantController.js:7` |
| **Intent Classification Method** | Deterministic regex rule engine with role-based branching | `server/src/services/assistantService.js:88-410` |
| **System Prompt Construction** | Dynamic assembly of Role + Intent Rules + Formatted DB Facts Block | `ai-services/api/routers/agent.py:182-192` |
| **Conversation History Handling** | Frontend slices last 6 messages (`slice(-6)`); FastAPI passes to LLM | `CivicAssistantModal.jsx:225`; `agent.py:195-200` |
| **Database Retrieval Integration** | Live Mongoose queries on `Report`, `Incident`, `Assignment`, `User`, `Proposal` | `server/src/services/assistantService.js:412-2248` |
| **Municipal SOP Access** | **NO.** The chatbot has no access to SOP markdown files or vector embeddings. | Verified by audit of `assistantService.js` & `agent.py` |
| **Role-Based Scoping & Security** | Strict server-side RBAC: citizen scoped by ID, authority by department | `server/src/services/assistantService.js:412-460, 1020-1110` |
| **FastAPI Fallback Behavior** | Dual-tier fallback: FastAPI rule synthesis + Express `directAnswer` fallback | `agent.py:210-223`; `assistantService.js:2310-2323` |

---

### 4. Mermaid Sequence Diagram: Chatbot Interaction Lifecycle

```mermaid
sequenceDiagram
    autonumber
    actor User as Citizen / Official
    participant UI as CivicAssistantModal.jsx
    participant Express as Express Gateway (assistantService.js)
    participant Mongo as MongoDB Cluster
    participant FastAPI as FastAPI AI Microservice (agent.py)
    participant LLM as Google Gemini / Ollama (Dev)

    User->>UI: Types "What is the status of my report CS-REP-102?"
    UI->>Express: POST /api/assistant/chat { message, conversationHistory: slice(-6) }
    Note over Express: auth.js verifies JWT bearer token & extracts req.user
    Express->>Express: classifyIntent(message, user.role) -> "report_status"
    Express->>Mongo: Report.findOne({ referenceId: "CS-REP-102", userId: user._id })
    Mongo-->>Express: Return Report, linked Incident & Assignment state
    Express->>Express: gatherContextFacts -> compile verified_facts object
    Express->>Express: generate directAnswer fallback template

    alt FastAPI Healthy
        Express->>FastAPI: POST /agent/chat (12s timeout, Bearer token)
        FastAPI->>FastAPI: Assemble system prompt with Role + Intent + facts_block
        FastAPI->>LLM: generate_response(system_prompt, user_prompt, temp=0.2)
        LLM-->>FastAPI: Structured conversational response
        FastAPI-->>Express: HTTP 200 { reply, verified_facts_used, recommendations }
    else FastAPI Failure / Timeout
        Express->>Express: Catch timeout or 5xx -> use directAnswer
    end

    Express-->>UI: HTTP 200 { reply, intent, verifiedFacts, source: "ai" | "fallback" }
    UI-->>User: Displays grounded conversational answer & action chips
```

---

## PART B — CIVICFIX RAG PIPELINE INVESTIGATION

### 1. CivicFix Workflow Overview
CivicFix is a multi-agent workflow intelligence pipeline located in `ai-services/api/civicfix/`. Its role is to ingest citizen grievances, assess evidence sufficiency against official municipal citizen charters, and output safe, deterministic routing actions (`PROCEED`, `REQUEST_CLARIFICATION`, `ESCALATE`, `ABSTAIN`).

---

### 2. The 8 Stages of the CivicFix Pipeline

```mermaid
flowchart TD
    A["Raw Complaint Text + Visual Evidence"] --> Stage1["Stage 1: Complaint Agent C1<br/>(StructuredComplaint Extraction)"]
    Stage1 --> Stage2{"Stage 2: Boundary Checker<br/>(Deterministic Gatekeeper)"}

    Stage2 -- "allow_rag = False<br/>(e.g., ABSTAIN, ESCALATE)" --> ExitEarly["Early Pipeline Termination<br/>(Bypasses RAG & LLMs)"]

    Stage2 -- "allow_rag = True" --> Stage3["Stage 3: WorkflowRetriever<br/>(SentenceTransformer all-MiniLM-L6-v2)"]

    Stage3 --> Stage4["Stage 4: Evidence Agent C2<br/>(Sufficiency Classification)"]
    Stage4 --> Stage5["Stage 5: Evidence Guard<br/>(Deterministic Consistency Enforcement)"]

    Stage5 --> Stage6["Stage 6: Decision Agent C3<br/>(Workflow Action Selection)"]
    Stage6 --> Stage7["Stage 7: Decision Guard<br/>(Deterministic Action Invariant Enforcement)"]

    Stage7 --> Stage8["Stage 8: Assembly & Taxonomy Mapping<br/>(CivicSense Category Mapping)"]
    Stage8 --> FinalResponse["Structured CivicFixResponse"]
```

#### Detailed Stage Verification:

1. **Stage 1: Complaint Understanding (`ComplaintAgentC2`)**
   - **File:** `ai-services/api/civicfix/complaint/agent.py` (Lines 22–148)
   - **Function:** Parses unstructured citizen text into a `StructuredComplaint` model.
   - **Extracted Fields:** `category_hint`, `issue_information`, `location_hint`, `previous_complaint_unresolved`, `unsupported_claim_detected`, `ambiguity_detected`.

2. **Stage 2: Deterministic Workflow Boundary Checker**
   - **File:** `ai-services/api/civicfix/boundary/checker.py` (Lines 27–105, `check_workflow_boundary`)
   - **Mechanism:** Hard gatekeeper enforcing municipal boundary rules.
   - **Short-Circuit Logic:**
     - If `unsupported_claim_detected` == True -> `boundary_status = EXPLICITLY_UNSUPPORTED`, `action = ABSTAIN`, `allow_rag = False`.
     - If `previous_complaint_unresolved` == True -> `boundary_status = PREVIOUS_COMPLAINT_UNRESOLVED`, `action = ESCALATE`, `allow_rag = False`.
     - If `category` not supported -> `action = ABSTAIN`, `allow_rag = False`.
     - If `category == "Other"` and no issue information -> `action = REQUEST_CLARIFICATION`, `allow_rag = False`.
   - **Impact:** When `allow_rag=False`, stages 3 through 7 are completely skipped.

3. **Stage 3: RAG Document Retrieval (`WorkflowRetriever`)**
   - **File:** `ai-services/api/civicfix/rag/retriever.py` (Lines 18–108)
   - **Knowledge Source:** 6 official Citizen Charter SOP markdown documents located at `ai-services/knowledge/workflows/`:
     1. `roads_potholes.md`
     2. `water_sewerage.md`
     3. `sanitation.md`
     4. `street_light.md`
     5. `encroachment.md`
     6. `other.md`
   - **Embedding Model:** `SentenceTransformer("all-MiniLM-L6-v2")` producing 384-dimensional dense vectors.
   - **Storage:** Lazy-loaded in-memory `numpy.ndarray` (`_cached_embeddings`), protected by a thread lock.
   - **Retrieval Metric:** Cosine similarity via `sklearn.metrics.pairwise.cosine_similarity`. Returns the top-1 document (`top_k=1`).

4. **Stage 4: Evidence Sufficiency Assessment (`EvidenceAgentC2`)**
   - **File:** `ai-services/api/civicfix/evidence/agent.py` (Lines 27–145)
   - **Function:** Injects the structured complaint and the retrieved SOP document into an LLM prompt.
   - **Outputs:** Strictly one of: `SUFFICIENT`, `PARTIALLY_SUFFICIENT`, `INSUFFICIENT`, `CONFLICTING`, `UNSUPPORTED`.
   - **Core Rule:** RAG match does not prove sufficiency. If local context is missing or causes conflict, it marks `INSUFFICIENT` or `CONFLICTING`.

5. **Stage 5: Evidence Consistency Guard**
   - **File:** `ai-services/api/civicfix/guards/evidence_guard.py` (Lines 15–85)
   - **Function:** Overrides LLM sufficiency classifications when deterministic ground-truth violations occur (e.g. invalid locations, conflicting municipal jurisdictions).

6. **Stage 6: Workflow Decision Agent (`DecisionAgentC3`)**
   - **File:** `ai-services/api/civicfix/decision/agent.py` (Lines 25–173)
   - **Deterministic Fast-Paths (`check_deterministic_decision`):**
     - `previous_unresolved` -> `ESCALATE`
     - `UNSUPPORTED` -> `ABSTAIN`
     - `CONFLICTING` -> `REQUEST_CLARIFICATION`
     - `INSUFFICIENT` -> `REQUEST_CLARIFICATION`
   - **LLM Synthesis:** Only invoked for ambiguous or partially sufficient cases where remaining uncertainty may still allow a `PROCEED` action.

7. **Stage 7: Decision Guard**
   - **File:** `ai-services/api/civicfix/guards/decision_guard.py` (Lines 18–85)
   - **Function:** Final invariant checker. Prohibits `PROCEED` if evidence was flagged `INSUFFICIENT` or `CONFLICTING`.

8. **Stage 8: Assembly & Taxonomy Mapping**
   - **File:** `ai-services/api/civicfix/taxonomy.py` (Lines 12–84, `map_civicfix_to_civicsense`)
   - **Function:** Maps CivicFix research categories to CivicSense canonical Mongoose categories:
     - `Water/Sewerage` -> `water` (supply) or `drainage` (sewer/overflow)
     - `Roads/Potholes` -> `roads`
     - `Street Light` -> `streetlights`
     - `Sanitation` -> `garbage`
     - `Encroachment` -> `encroachment`
     - `Other` -> `other`
   - **Response Model:** Packages into `CivicFixResponse` (`schemas/models.py:168-195`).

---

### 3. Detailed Forensic Assessment of RAG Sub-Components

| RAG Sub-Component | Implementation Reality in CivicSense | Code Reference |
|---|---|---|
| **Ingestion** | Reads 6 static markdown files from disk (`ai-services/knowledge/workflows/`) at first retrieval call. | `api/civicfix/rag/retriever.py:46-65` |
| **Chunking** | **Whole-document level**. Each markdown file is treated as a single undivided text chunk (`top_k=1`). No token/sentence chunking. | `api/civicfix/rag/retriever.py:53-56` |
| **Embedding** | `SentenceTransformer("all-MiniLM-L6-v2")`, generating 384-dimensional dense float vectors. | `api/civicfix/rag/retriever.py:35-43` |
| **Vector Storage** | **In-memory NumPy array** (`WorkflowRetriever._cached_embeddings`). No FAISS, Chroma, Pinecone, or MongoDB Atlas Vector Search. | `api/civicfix/rag/retriever.py:27, 63` |
| **Retrieval Strategy** | Dense cosine similarity using `sklearn.metrics.pairwise.cosine_similarity`. Matches query embedding against the 6 document vectors. | `api/civicfix/rag/retriever.py:84-95` |
| **Augmentation** | Injects retrieved Markdown text directly into system/user prompts of `EvidenceAgentC2` and `DecisionAgentC3`. | `evidence/agent.py:100-140`; `decision/agent.py:123-149` |
| **Generation** | Gemini 3.1 Flash-Lite (production) or Ollama Llama 3.2:3b (dev) generating strict JSON schemas at temperature 0.0. | `client.py:68-113` |
| **Fallback Strategy** | Local development failover from Gemini to local Ollama (`client.py:84-106`). **In Render production, Ollama is unreachable; provider failure raises RuntimeError / HTTP 503**. | `api/civicfix/client.py:84-106` |

---

### 4. Production Fallback Verification: Gemini vs. Ollama on Render

A critical deployment reconciliation concerns whether Ollama is active as a secondary fallback in production:

1. **Configuration Baseline:**
   - In `ai-services/api/config.py`:
     ```python
     OLLAMA_BASE_URL = os.getenv("OLLAMA_BASE_URL", "http://localhost:11434")
     OLLAMA_MODEL = os.getenv("OLLAMA_MODEL", "llama3.2:3b")
     AI_PROVIDER = os.getenv("AI_PROVIDER", "auto").lower().strip()
     ```
2. **CivicFix Fallback Mechanism (`client.py:84-106`):**
   - When the primary Gemini client fails due to transient outages or rate limits, the code attempts:
     ```python
     ollama_url = os.getenv("OLLAMA_BASE_URL", OLLAMA_BASE_URL).strip()
     if ollama_url:
         ollama_client = ProductionOllamaClient(base_url=ollama_url, timeout=self.timeout)
     ```
3. **Render Deployment Topology:**
   - The production AI service is hosted on Render (`https://civicsense-1-lavp.onrender.com`).
   - The Render container runs the FastAPI application on standard CPU instances without an Ollama daemon or pre-loaded model weights.
   - Consequently, in Render production, requests to `http://localhost:11434` immediately throw `ConnectionRefusedError`.
   - The exception is caught at `client.py:106` (`logger.debug("Local Ollama fallback unavailable: %s", fb_err)`), and the method raises `RuntimeError("CivicFix LLM inference failed...")`, returning HTTP 503 to Express.
4. **Architectural Finding:**
   > **Ollama is strictly a local development fallback.**
   > It is **NOT** a viable production fallback on Render. Production resilience depends entirely on Google Gemini retries, the 45-second deadline, and the circuit breaker. Claims that the deployed system provides dual-cloud/local redundancy in Render are factually invalid.

---

## PART C — DISTINGUISHING INCIDENT SIMILARITY FROM RAG

A frequent point of architectural confusion is whether the Incident Similarity Engine (`ai-services/api/similarity/engine.py`) represents a RAG pipeline.

### Architectural Verdict:
> **The Similarity Engine is a Multi-Signal Record Linkage, Deduplication, and Semantic Ranking System. It is NOT a RAG pipeline.**

---

### 1. Detailed Comparison Table: Similarity Engine vs. CivicFix RAG

| Architectural Dimension | Incident Similarity Engine (`api/similarity/`) | CivicFix RAG Pipeline (`api/civicfix/rag/`) |
|---|---|---|
| **Primary Goal** | Cluster and deduplicate incoming citizen reports against existing database incidents. | Retrieve municipal Citizen Charter SOPs to evaluate grievance routing sufficiency. |
| **Input Data** | Two citizen reports (`ReportRepresentation` A and B with GPS, time, category, vision). | Citizen complaint text query + visual evidence normalization. |
| **Knowledge Base** | Dynamic MongoDB database records (active incidents and reports within 30 days). | Static municipal SOP markdown documents in `knowledge/workflows/`. |
| **Embedding Generation** | SentenceTransformer `all-MiniLM-L6-v2` or TF-IDF n-grams over `title + description`. | SentenceTransformer `all-MiniLM-L6-v2` over SOP document contents. |
| **Spatial Filtering** | **Haversine formula** with linear decay up to 200m; Null Island `[0,0]` rejection. | None (SOPs are municipal citywide policies). |
| **Temporal Filtering** | **Exponential decay** with 7-day half-life: $\text{score} = \exp(-\ln(2)\cdot\Delta\text{days} / 7.0)$. | None. |
| **Vision Corroboration** | Usability check, relevance filter, confidence $\ge 0.60$ gate. | Visual evidence normalization (`NormalizedVisualEvidence`). |
| **Scoring Formula** | Linear combination: $0.35\cdot\text{Text} + 0.30\cdot\text{Geo} + 0.15\cdot\text{Cat} + 0.10\cdot\text{Time} + 0.10\cdot\text{Vision}$. | Top-1 Cosine similarity match score. |
| **Augments an LLM?** | **NO.** The score and reasons are consumed directly by deterministic code (`agentTriageService.js`). | **YES.** The retrieved document is injected into LLM prompts for Agents 2 and 3. |
| **Output Type** | Numerical composite score (`float`), tier (`HIGH_CONFIDENCE`, `POSSIBLE`, `LOW`), reasons array. | Textual document content passed to downstream LLM prompts. |

---

### 2. Reconciliation of Distance Thresholds: 75m vs. 100m vs. 200m

The codebase and research documentation reference three distinct physical distance thresholds. Each serves a separate architectural function:

```
[0 meters] ───────────────── [75 meters] ─────────────── [100 meters] ────────────────────── [200 meters] ───> [Distance]
    │                               │                         │                                    │
    │◄── EXP-04 Research Ablation ──►                         │                                    │
    │    (75m Corridor Safety Gate)                           │                                    │
    │                                                         │                                    │
    │◄────────────── Production Triage Decision Gate ────────►│                                    │
    │                (duplicateMaxDistanceMeters = 100m)                                           │
    │                Eligible for auto-link proposal                                               │
    │                                                         │◄──── Routes to AMBIGUOUS ─────────►│
    │                                                                (manual_review_required)      │
    │                                                                                              │
    │◄────────────────────────── Similarity Engine Continuous Spatial Decay ──────────────────────►│
    │                            (SIMILARITY_MAX_DISTANCE_METERS = 200m)                           │
    │                            score = max(0, 1 - dist / 200.0)                                  │
    │                                                                                              └── Beyond 200m:
    │                                                                                                  Spatial score = 0.0
```

1. **200m Similarity-Engine Geographic Cutoff (`SIMILARITY_MAX_DISTANCE_METERS = 200.0`):**
   - **Location:** `ai-services/api/similarity/config.py:31` & `engine.py:220-225`.
   - **Purpose:** Represents the continuous spatial decay window. Using the Haversine formula, physical distance is mapped to a proximity score: $\text{score} = \max(0.0, 1.0 - \text{dist} / 200.0)$. Beyond 200 meters, the spatial component score is strictly 0.0.
2. **100m Production Triage Decision Boundary (`duplicateMaxDistanceMeters = 100`):**
   - **Location:** `server/src/services/agentTriageService.js:20, 373, 457`.
   - **Purpose:** Represents the operational threshold for automated action proposals. Even if a candidate has high composite similarity ($\ge 0.75$), if the distance exceeds 100 meters, the system refuses to propose a `link_report` and instead flags the report as `AMBIGUOUS` (`manual_review_required`).
3. **75m Historical Research Evaluation Gate:**
   - **Location:** Evaluated during Phase 7 baseline ablation experiments (`B8: Multimodal w/o 75m Gate`, `EXP-04: GPS Jitter Around 75m Boundary`, Hypothesis `H6`).
   - **Purpose:** An empirical research safety parameter evaluated on corridor probe datasets ($N=220$) to quantify the exact step-function for false-link elimination along arterial transit corridors.
   - **Integrity Rule:** This frozen research benchmark setting is not modified; it reflects historical evaluation findings, while 100m is the configured operational boundary in production backend code.

---

## PART D — AGENTIC AI SYSTEM CLASSIFICATION

### 1. Classification Verdict
The CivicSense operational backend (`server/src/services/agentTriageService.js`, `actionProposalService.js`, and `followUpEngine.js`) is classified as:
> **An Agentic Workflow with Mandatory Human-in-the-Loop Governance (Tier 2–3 Semi-Autonomous System).**

It is **NOT** an unconstrained autonomous agent that directly mutates production state, and it is **NOT** a simple rule-based script. It autonomously evaluates unstructured and structured multi-modal data, calculates multi-signal similarity, applies municipal operational policies, and creates persistent `ActionProposal` blueprints that require human supervisor/administrator approval before execution.

---

### 2. Autonomous Triage Lifecycle (`agentTriageService.js`)

```mermaid
flowchart TD
    Cron["Background Scheduler / API Trigger<br/>(runTriageCycle)"] --> Lock{"Acquire Distributed Lease Lock<br/>(AgentLock: 5 min TTL)"}
    Lock -- "Lock Held by Other Instance" --> Terminate["Exit Cycle (Status: Locked)"]
    Lock -- "Lock Acquired" --> Fetch["Fetch Untriaged Reports<br/>(status: 'submitted', incidentId: null, limit: 20)"]

    Fetch --> Eval["Evaluate Report against Candidates<br/>(getCandidatesForReport: 500m radius, 30 days)"]

    Eval --> DecisionMatrix{"Triage Decision Matrix"}

    DecisionMatrix -- "Score >= 0.75 & Distance <= 100m & Cat Match" --> LikelyDup["LIKELY_DUPLICATE<br/>Propose 'link_report' Action"]
    DecisionMatrix -- "Score in [0.50, 0.75) OR Dist > 100m OR Cat Mismatch" --> Ambiguous["AMBIGUOUS<br/>Flag 'manual_review_required'"]
    DecisionMatrix -- "All Scores < 0.50 & Title/Location Present" --> Novel["POTENTIALLY_NEW_INCIDENT<br/>Propose 'create_incident' Action"]
    DecisionMatrix -- "Missing Location or Category" --> LowConf["LOW_CONFIDENCE<br/>Flag 'manual_review_required'"]

    LikelyDup --> SaveProposal["Create ActionProposal<br/>(status: 'pending_approval')"]
    Novel --> SaveProposal

    SaveProposal --> Release["Release Distributed Lease Lock"]
    Ambiguous --> Release
    LowConf --> Release
```

---

### 3. Concurrency Protection & Locking Reconciliation

To prevent ungrounded claims regarding race condition prevention, the locking architecture must be explicitly distinguished across three tiers:

| Locking Tier | Implementation Mechanism | What It Protects | What It Does NOT Protect |
|---|---|---|---|
| **1. Report-Level Locking** | `Report.findOneAndUpdate({ 'aiMetadata.status': { $ne: 'processing' } }, { $set: { status: 'processing' } })` | Prevents simultaneous manual AI analysis calls (`/api/reports/:id/analyze`) on the **same single report document**. Tested in `concurrency.test.js`. | Does not lock reports during background batch triage in `agentTriageService.js`. |
| **2. Proposal-Level Idempotency** | MongoDB `unique: true` index on `idempotencyKey` in `ActionProposal` schema (`models/ActionProposal.js:127`). | Prevents duplicate action proposals for the **same report document** (`proposal:create_incident:report:${report._id}`). | **Does not prevent duplicate proposals across different reports of the same physical event**. |
| **3. Atomic Execution Locking** | `ActionProposal.findOneAndUpdate({ status: 'approved' }, { $set: { status: 'executing' } })` in `actionProposalService.js:408-422`. | Guarantees that only **one concurrent supervisor** can execute an approved proposal. Losers receive HTTP 409 Conflict (tested in `agentTriageWorkflow.test.js:603-632`). | Does not prevent sequential execution of duplicate proposals if two separate proposals were already approved. |
| **4. Scheduler Cycle Distributed Lock** | `AgentLock.findOneAndUpdate` with 5-minute lease and instance ID verification (`agentTriageService.js:68-120`). | Prevents multiple cluster instances from running `runTriageCycle` concurrently. | Does not prevent direct programmatic invocations of `triageSingleReport`. |

#### Cold-Start Novel Burst Vulnerability (EXP-08 Mode B Evidence):
In Phase 5.3 Stage 5 concurrency experiments (`EXP-08`, $N=250$, conditional pass):
- **Mode A (Existing Incident):** Achieved 100% linking (250/250) when reports arrived for an already active incident.
- **Mode B (Novel Burst):** When 50 reports for the same new incident arrived concurrently before any proposal was committed and executed, **245 duplicate incident proposals** were generated.
- **Root Cause:** Each citizen report is a separate MongoDB document with a distinct `report._id`. Thus, each proposal receives a unique `idempotencyKey`. Because proposal creation is decoupled from approval and execution, all 50 concurrent checks observe zero existing incidents in the database and independently propose new incident creation.
- **Definitive Conclusion:** True distributed race prevention for novel incident bursts is **NOT IMPLEMENTED**. Full prevention would require distributed spatial-temporal clustering locks (e.g., Redis Redlock on geohash bins) prior to proposal generation.

---

### 4. Action Proposal & Human-in-the-Loop Gateway (`actionProposalService.js`)

#### 7 Supported Action Types (`models/ActionProposal.js:3-11`):
1. `assign_worker` — Dispatch an approved field worker to an active assignment.
2. `send_notification` — Send targeted push/in-app alert to citizen or staff.
3. `escalate_issue` — Elevate incident priority (`low`, `medium`, `high`, `critical`).
4. `request_rework` — Reject unverified worker resolution and mandate rework.
5. `update_priority` — Recalibrate SLA target based on incoming reports.
6. `create_incident` — Graduate a novel citizen report into an official Incident.
7. `link_report` — Merge a duplicate citizen report into an active Incident.

#### Strict 3-Phase Separation of Powers:
1. **Proposal Phase (`proposeAction`, Lines 28–290):** Autonomous agent or operator creates a proposal in `pending_approval` status with an idempotency key.
2. **Review Phase (`reviewActionProposal`, Lines 330–386):** A human supervisor or administrator must explicitly review and set the status to `approved` or `rejected`. **Self-approval is strictly blocked** (`lines 349-353`).
3. **Execution Phase (`executeApprovedAction`, Lines 392–700):** Only `supervisor` or `admin` can trigger execution. Re-validates resource state, acquires an atomic `executing` lock, and applies the database mutations via transactional services (`incidentService`, `assignmentService`, `resolutionService`).

---

### 5. Remediation & Follow-Up Engine (`followUpEngine.js`)

`followUpEngine.js` acts as an automated municipal supervisor by scanning active operational documents against 4 deterministic temporal rules:
1. **Rule 1: Overdue Active Work Orders (`lines 108–156`):** Triggers `assignment_overdue` notifications when work orders pass their `dueDate` (`dueDate < now`).
2. **Rule 2: Missing Evidence After Work Completion (`lines 162–216`):** Identifies work orders marked `work_completed` that lack photographic evidence after 30 minutes.
3. **Rule 3: Pending Supervisor Verification Backlog (`lines 222–269`):** Flags resolutions awaiting verification for over 24 hours.
4. **Rule 4: Unactioned Rework (`lines 275–320`):** Escalates assignments returned for rework that have seen no action for 48 hours.

> **SLA Monitoring Reality:** SLA alerting is **deterministic rule-based monitoring** based on timestamp arithmetic. It does **NOT** use predictive machine learning models or statistical forecasting.

---

## PART E — ACTUAL AUTOMATION AND BUSINESS IMPACT

| Municipal Role | Manual Workflow (Pre-CivicSense) | Assisted CivicSense Feature | AI vs. Deterministic Component | Remaining Human Responsibility |
|---|---|---|---|---|
| **Intake Operator / CSR** | Reads complaints, manually guesses department, checks logs for duplicates. | **Automated Ingestion & Multi-Signal Triage** (`agentTriageService.js`). | **AI:** Semantic embeddings & classification.<br/>**Deterministic:** Boundary checks & Haversine distance decay. | Reviewing ambiguous reports flagged `manual_review_required`. |
| **Triage Team / Dispatcher** | Manually maps complaints to wards, creates work orders, contacts supervisors. | **Automated Action Proposals** (`create_incident` / `link_report`). | **AI:** CivicFix workflow recommendation.<br/>**Deterministic:** Category-to-Department routing matrix. | Reviewing and approving action proposals. |
| **Department Coordinator** | Balances worker queues via spreadsheets, tracks SLA breaches manually. | **Role-Scoped CivicAssistant** (`assistantService.js`) & Analytics. | **AI:** Conversational metric synthesis.<br/>**Deterministic:** MongoDB aggregation queries for department KPIs. | Resolving skill/equipment shortages during reassignment. |
| **Field Supervisor** | Physical on-site travel to verify pothole patching, paper logs. | **Automated Follow-Up & Verification Queue** (`followUpEngine.js`, `resolutionService.js`). | **AI:** Vision model before/after evidence validation.<br/>**Deterministic:** 24h/48h backlog reminders & distributed locks. | Assessing repair quality; approving or rejecting closure. |
| **Municipal Authority / Commissioner** | Monthly static summaries, delayed public escalations. | **Operational Intelligence Dashboard** & Department Oversight Assistant. | **AI:** Constrained conversational KPI queries.<br/>**Deterministic:** Audit trails & deterministic SLA breach monitoring. | Policy decisions, contractor penalties, budget allocation. |

> [!NOTE]
> **No Empirical Labor Savings Claimed:** While CivicSense automates candidate retrieval, similarity scoring, and notification dispatch, **no empirical labor savings or quantitative productivity gains are claimed** in this audit. Such claims require controlled municipal time-and-motion user studies.

---

## PART F — EXACT SOURCE-CODE MAP

```
CivicSense/
├── frontend/
│   └── src/
│       ├── components/
│       │   └── assistant/
│       │       └── CivicAssistantModal.jsx     # Frontend Chatbot UI, slice(-6) history, proposal review
│       └── services/
│           ├── assistantService.js             # Client API service for /api/assistant/chat
│           └── agentActionService.js           # Client API service for Action Proposal review/exec
│
├── server/
│   └── src/
│       ├── routes/
│       │   ├── assistantRoutes.js              # Express route definition for POST /chat
│       │   └── actionProposalRoutes.js         # Routes for proposing, reviewing, executing proposals
│       ├── controllers/
│       │   ├── assistantController.js          # Controller calling assistantService.handleAssistantChat
│       │   └── actionProposalController.js     # Controller handling proposal reviews & approvals
│       ├── services/
│       │   ├── assistantService.js             # Intent parsing (lines 88-410), DB context gathering (lines 412-2248)
│       │   ├── agentTriageService.js           # Autonomous Triage loop, distributed locking, decision matrix
│       │   ├── actionProposalService.js        # Action Proposal CRUD, review gates, atomic execution locks
│       │   ├── followUpEngine.js               # SLA tracking, overdue work orders, missing evidence alarms
│       │   ├── civicOpsAgentService.js         # Read-only role-scoped context provider
│       │   ├── aiService.js                    # Express-to-FastAPI HTTP client with timeouts & fallback
│       │   └── incidentService.js              # Incident CRUD, candidate fetching for reports
│       └── models/
│           ├── ActionProposal.js               # Mongoose schema for action blueprints & execution state
│           ├── FollowUpEvent.js                # Schema for follow-up queue and idempotency tracking
│           ├── Report.js                       # Citizen report schema with aiMetadata.triage fields
│           └── Incident.js                     # Canonical incident schema
│
└── ai-services/
    ├── api/
    │   ├── routers/
    │   │   ├── agent.py                        # FastAPI /agent/chat router, prompt construction, LLM synthesis
    │   │   ├── civicfix.py                     # FastAPI router mounting CivicFix workflow pipeline
    │   │   └── similarity.py                   # FastAPI router for report comparison and candidate ranking
    │   ├── civicfix/
    │   │   ├── pipeline/orchestrator.py        # 8-stage CivicFix workflow pipeline orchestrator
    │   │   ├── boundary/checker.py             # Deterministic boundary & short-circuit gatekeeper
    │   │   ├── complaint/agent.py              # ComplaintAgentC2: text parsing into StructuredComplaint
    │   │   ├── rag/retriever.py                # WorkflowRetriever: SentenceTransformer all-MiniLM-L6-v2 RAG
    │   │   ├── evidence/agent.py               # EvidenceAgentC2: sufficiency classification
    │   │   ├── guards/evidence_guard.py        # Deterministic guard for evidence consistency
    │   │   ├── decision/agent.py               # DecisionAgentC3: workflow action selection (PROCEED/ESCALATE/etc.)
    │   │   ├── guards/decision_guard.py        # Deterministic guard for decision actions
    │   │   ├── client.py                       # CivicFix LLM client with Gemini -> dev Ollama fallback
    │   │   ├── taxonomy.py                     # Category mapping from CivicFix to CivicSense canonical schemas
    │   │   └── schemas/models.py               # Pydantic schemas for structured complaints & decisions
    │   ├── similarity/
    │   │   ├── engine.py                       # Multi-signal similarity engine (TF-IDF, dense, geo, time, vision)
    │   │   ├── config.py                       # Similarity weights (0.35/0.30/0.15/0.10/0.10) & thresholds
    │   │   └── schemas.py                      # Pydantic schemas for candidate representation & scores
    │   └── clients/
    │       ├── factory.py                      # Factory pattern selecting Gemini or Ollama clients
    │       ├── gemini_client.py                # Production Gemini client with retry, deadline & circuit breaker
    │       └── ollama_client.py                # Production local Ollama client (development use)
    └── knowledge/
        └── workflows/                          # 6 Citizen Charter SOP Markdown documents
            ├── roads_potholes.md
            ├── water_sewerage.md
            ├── sanitation.md
            ├── street_light.md
            ├── encroachment.md
            └── other.md
```

---

## PART G — FINAL ARCHITECTURE VERDICT & RESEARCH CLAIMS

### 1. Classification Summary Table

| Subsystem | Architectural Classification | Implementation Status | Grounding Level |
|---|---|---|---|
| **Chatbot (`CivicAssistant`)** | Hybrid Rule-Based Intent Routing + DB Fact Grounding + Constrained LLM Synthesis + Fallback | **IMPLEMENTED** | High (Direct Mongoose queries; zero ungrounded facts) |
| **CivicFix RAG Pipeline** | In-Memory Document Retrieval-Augmented Generation | **IMPLEMENTED** | High (SentenceTransformer over 6 Citizen Charter SOPs) |
| **Incident Similarity Engine** | Multi-Signal Record Linkage & Deduplication | **IMPLEMENTED** | High (Dense text + Haversine geo + temporal + vision) |
| **Autonomous Triage System** | Agentic Workflow with Mandatory Human-in-the-Loop Governance | **IMPLEMENTED** | High (Proposals generated autonomously; execution gated by human) |
| **Follow-Up & Remediation Engine** | Event-Driven Policy Enforcement Engine | **IMPLEMENTED** | High (Distributed lock, 4 deterministic operational rules) |
| **Persistent Vector Database** | External Vector Database (Pinecone, Chroma, Atlas Vector) | **NOT IMPLEMENTED** | In-Memory NumPy arrays only |
| **Novel Burst Race Prevention** | Distributed Geographic Clustering Locks (e.g. Redlock) | **NOT IMPLEMENTED** | Known limitation (EXP-08 Mode B produces duplicate proposals) |
| **Production Local Ollama Fallback** | Local Model Execution in Cloud Containers | **NOT CONFIGURED** | Dev environment only; Render relies solely on Gemini |
| **Fully Autonomous Dispatch** | Unsupervised Database Mutation / Auto-Dispatch | **NOT IMPLEMENTED** | **Intentional Design Decision** (Prohibited by governance policy) |

---

### 2. Honest Claims Guide for Capstone Presentation and Research Paper

#### What You CAN Accurately Claim:
1. **"Constrained, Database-Grounded Generation":** The chatbot uses role-based access control and live database facts injection to constrain LLM responses to verified records.
2. **"Domain-Specific Citizen Charter RAG":** CivicFix retrieves official municipal workflow rules using semantic embeddings (`all-MiniLM-L6-v2`) to assess evidence sufficiency before workflow routing.
3. **"Multi-Signal Deduplication":** The platform incorporates Haversine spatial decay, exponential temporal decay, category compatibility, and vision safety gating alongside text embeddings to link duplicate civic reports.
4. **"Human-in-the-Loop Agentic Governance":** The autonomous triage agent formulates structured action proposals, but requires human supervisor approval prior to state mutation.

#### What You MUST NOT Claim (To Avoid Scrutiny):
1. **DO NOT claim:** *"The system guarantees 100% elimination of all hallucinations."*
   *Accurate phrasing:* The system employs constrained, database-grounded generation that strictly limits the model's factual context to verified Mongoose query results.
2. **DO NOT claim:** *"We use an enterprise vector database like Pinecone, Milvus, or Chroma."*
   *Truth:* Semantic retrieval uses an in-memory NumPy array with `SentenceTransformer`.
3. **DO NOT claim:** *"Our chatbot performs RAG over municipal manuals."*
   *Truth:* The chatbot performs database retrieval over MongoDB records. SOP RAG is exclusive to the CivicFix grievance pipeline.
4. **DO NOT claim:** *"Our AI autonomously dispatches workers and closes municipal complaints without humans."*
   *Truth:* The AI only creates proposals. Human supervisors retain mandatory execution authority.
5. **DO NOT claim:** *"We have a dual-cloud/local failover between Gemini and Ollama in production."*
   *Truth:* Ollama is a local development fallback. Render production relies entirely on Google Gemini.
6. **DO NOT claim:** *"The system provides predictive ML forecasting for SLA breaches or measured staff labor savings."*
   *Truth:* SLA monitoring uses deterministic date arithmetic (`dueDate < now`). Quantitative productivity improvements require empirical user studies.
7. **DO NOT claim:** *"The system prevents duplicate proposals under concurrent burst traffic."*
   *Truth:* While proposal execution and scheduler cycles are locked, concurrent novel report bursts (EXP-08 Mode B) generate duplicate proposals before initial commit.

---

### 3. RAG Limitations & Recommended Future Architectural Roadmap

#### Current RAG Limitations in Source Code:
1. **Whole-Document Chunking:** Six markdown documents are ingested as single, unchunked strings (`top_k=1`), causing coarse-grained document retrieval rather than targeting specific policy clauses.
2. **In-Memory Volatile Embeddings:** Embeddings reside in a NumPy array (`WorkflowRetriever._cached_embeddings`) in process RAM, requiring re-computation on worker cold starts.
3. **No Persistent Vector Database:** Lacks external vector indexing (such as MongoDB Atlas Vector Search, Chroma, or Milvus) for dynamic knowledge updates.
4. **No Formal Retrieval Benchmarks:** While the end-to-end pipeline was evaluated, retrieval sub-stage metrics (Recall@K, MRR, citation grounding) have not been independently benchmarked.

#### Recommended Future Roadmap:
1. **Section-Level Hierarchical Chunking:** Subdivide Citizen Charter SOPs by administrative procedure, SLA tier, and required evidentiary documents with metadata tagging.
2. **Persistent Vector Store Integration:** Transition `WorkflowRetriever` to MongoDB Atlas Vector Search or ChromaDB for dynamic policy ingestion without microservice redeployments.
3. **Retrieval Evaluation & Source Traceability:** Implement automated Recall@K and MRR evaluation on civic query test sets, and link explicit SOP section citations directly to the decision rationale.
4. **Distributed Concurrency Clustering (Redis Redlock):** Implement spatial-temporal grid cell locks to eliminate Mode B novel burst duplicate proposal creation.
5. **Secondary Cloud LLM Failover:** Provision a secondary managed endpoint (e.g., Anthropic Claude or secondary Gemini region) rather than assuming local Ollama in production containers.

---
**Audit Complete.**
*All findings confirmed from the working tree source code.*
