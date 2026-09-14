# CivicSense

## AI-Powered Civic Issue Intelligence & Resolution Platform

CivicSense is an AI-powered civic issue intelligence and resolution platform designed to improve how civic problems are reported, understood, grouped, routed, tracked, and resolved.

Instead of treating every citizen complaint as an isolated ticket, CivicSense aims to identify the underlying real-world civic incident that may generate multiple related reports.

The platform combines a responsive React web application, Node.js/Express backend services, Python-based AI services, open-source LLMs through Ollama, LangGraph-based agentic orchestration, similarity detection, RAG-based civic knowledge retrieval, spatial/location intelligence, and human-in-the-loop decision making.

> **Project Status:** Active Development  
> **Project Type:** Academic Capstone Project  
> **Development Stage:** Software Implementation  
> **Primary Stack:** React + Node.js/Express + MongoDB + Python/FastAPI + Ollama

---

# 1. Project Overview

Civic problems such as potholes, garbage accumulation, drainage failures, broken streetlights, damaged footpaths, water leakage, illegal encroachment, and similar issues are often reported through fragmented channels.

Citizens may face difficulties such as:

- Identifying the correct department
- Finding the appropriate reporting platform
- Providing complete information
- Tracking complaint progress
- Knowing whether an issue has actually been resolved
- Receiving timely updates
- Reporting the same issue through different channels

At the administration level, multiple citizens may independently report the same underlying problem.

For example:


```text
Citizen A → "Large pothole near the main road"
Citizen B → "Road damaged near the bus stop"
Citizen C → "Dangerous pothole at the same location"
Citizen D → "Vehicles having difficulty because of road damage"

                    ↓

          Potentially ONE real-world incident  

```
CivicSense aims to recognize this relationship and help authorities manage the underlying incident rather than treating every report as completely independent.

2. Core Concept

The central distinction in CivicSense is:

Complaint ≠ Incident

A Report/Complaint represents what a citizen submitted.

An Incident represents the underlying real-world civic problem.

Multiple reports may therefore be associated with one incident.

This incident-oriented approach is a major design principle of the project. 
<img width="1703" height="2607" alt="mermaid-diagram (2)" src="https://github.com/user-attachments/assets/2049d37e-4d9b-47b2-8090-6b3c612c81f2" />


3. Project Objectives

CivicSense aims to:

Simplify civic issue reporting.
Understand citizen-submitted reports using AI.
Classify civic issues.
Detect potentially related or duplicate reports.
Group reports around underlying incidents.
Recommend responsible authorities/departments.
Recommend issue priority.
Retrieve relevant civic knowledge using RAG.
Coordinate multi-step AI processing through an agentic workflow.
Support authority officers in reviewing AI recommendations.
Assign work to field workers.
Collect resolution evidence.
Support AI-assisted resolution verification.
Keep humans involved in consequential decisions.
Provide citizens with lifecycle tracking and updates.
Support analytics for civic issue patterns. 

4. High-Level CivicSense Workflow

<img width="565" height="3175" alt="mermaid-diagram (3)" src="https://github.com/user-attachments/assets/607d99bf-2e41-4dfe-abfc-721ebfb1701f" />

5. System Architecture

CivicSense is designed as a modular web platform.

<img width="1703" height="2532" alt="mermaid-diagram (4)" src="https://github.com/user-attachments/assets/544c3e8d-3f12-4106-8a18-b1d31499afe7" />

6. Technology Stack
Frontend
React
JavaScript
Vite
Responsive web design
React Router
API integration

The project uses one React application for desktop and mobile-browser experiences.

Backend
Node.js
Express.js
JavaScript
REST APIs
Authentication
Authorization / RBAC
Business logic
Database
MongoDB

Potential core entities include:

Users
Reports
Incidents
Departments / Authorities
Assignments
Field Worker Tasks
Evidence
Notifications
Civic Knowledge
Audit Logs

The final schema will be refined during implementation.

AI Services
Python
FastAPI
Ollama
Open-source LLM
LangGraph
RAG
Similarity Search
Spatial/Location Intelligence  


Deployment
| Component               | Target Platform   |
| ----------------------- | ----------------- |
| React Frontend          | Vercel            |
| Node.js/Express Backend | Render            |
| AI Inference            | AWS GPU           |
| LLM Runtime             | Ollama            |
| Database                | MongoDB           |
| Development             | Local Environment |

The architecture is intentionally modular so that another LLM provider can potentially be integrated later if required.

7. AI Architecture

The LLM is primarily a backend intelligence component.

It is not intended to operate as a direct citizen-facing chatbot.

Potential AI responsibilities include:

Report Understanding

Extract meaningful information from:

Citizen text
Uploaded images
Location
Other structured information
Issue Classification

Identify categories such as:

Roads
Garbage
Drainage
Water
Streetlights
Footpaths
Public facilities
Traffic
Encroachment
Stray animals
Other civic categories
Similarity / Related Report Detection

Determine whether a new report may refer to an existing incident.

Priority Recommendation

Provide an AI-supported assessment based on relevant issue characteristics.

Authority Recommendation

Recommend a potentially responsible department or authority.

RAG

Retrieve relevant information from a controlled civic knowledge base.

Agentic Workflow

Coordinate multiple AI steps and tools using LangGraph.

Resolution Verification

Analyze submitted resolution evidence and provide a verification recommendation.

8. Agentic AI Workflow

CivicSense should use agentic orchestration where it provides meaningful value.

The intended conceptual workflow is:  

The system should not be considered agentic merely because an LLM is called once.
<img width="953" height="2107" alt="mermaid-diagram (5)" src="https://github.com/user-attachments/assets/46d02d2d-2f55-4b45-ac69-1e3eb9667544" />

The agentic component should demonstrate meaningful:

State
Multi-step processing
Tool usage
Retrieval
Conditional workflow
Structured outputs
Human review
Traceability
9. Human-in-the-Loop AI

CivicSense is designed around AI-assisted decision support.
<img width="3302" height="552" alt="mermaid-diagram (6)" src="https://github.com/user-attachments/assets/751f96a2-bbcc-4495-91a3-2422c41f88c6" />

AI recommendations should not automatically make consequential decisions without appropriate human oversight.
Human review may be required for:

Incident linking
Authority/department routing
Priority
Resolution verification
Closure
Reopening/disputes

This provides an additional governance layer and prevents the AI system from becoming the sole decision-maker.

10. User Roles

CivicSense has four primary user types.

Citizen

Citizens can:

Register/login
Submit civic reports
Upload evidence
Provide location
Track reports
View incident/report status
Receive updates
View resolution evidence
Reopen/dispute where supported
Authority / Department Officer

Officers can:

View incoming reports
Review AI recommendations
Review related incidents
Confirm or modify classifications
Review priority
Review responsible authority
Assign field workers
Track work
Review resolution evidence
Confirm closure
Field Worker

Field workers can:

View assigned tasks
Access issue details
View location
Perform field work
Submit notes
Upload before/after evidence
Submit work for verification
System Administrator

Administrators can:

Manage users
Manage roles
Manage departments
Manage system configuration
Monitor system activity
Review audit information
11. User Workflow
Citizen Workflow
          <img width="767" height="2507" alt="mermaid-diagram (7)" src="https://github.com/user-attachments/assets/e5c951ab-1675-4505-befd-572de881aaf1" />
12. Authority Workflow 
          <img width="2143" height="2472" alt="mermaid-diagram (8)" src="https://github.com/user-attachments/assets/891fdad8-3390-42ce-a96d-df0444b67c58" />

13. Field Worker Workflow  
<img width="530" height="2352" alt="mermaid-diagram (9)" src="https://github.com/user-attachments/assets/a089ab67-f116-4153-b830-9928a56840c3" />

14. Frontend Architecture

CivicSense uses a single responsive React application.

frontend/
├── src/
│   ├── components/
│   ├── pages/
│   ├── layouts/
│   ├── services/
│   ├── hooks/
│   ├── utils/
│   └── ...
├── public/
├── package.json
└── ...

The frontend supports:

Citizen interfaces
Authority interfaces
Field worker interfaces
Administrator interfaces
Desktop/laptop layouts
Mobile-browser layouts
Desktop Focus

Caleb primarily works on:

Authority dashboards
Tables
Maps
Incident management
Assignment interfaces
Desktop citizen experience
Reusable components
Responsive/Mobile Focus

Sai Ganesh primarily works on:

Mobile citizen reporting
Responsive layouts
Mobile navigation
Mobile report tracking
Touch-friendly components
Mobile-browser usability

Both work inside the same React application.

15. Backend Architecture

Target structure: backend/
└── src/
    ├── config/
    ├── controllers/
    ├── middleware/
    ├── models/
    ├── routes/
    ├── services/
    ├── utils/
    └── app.js

The backend is responsible for:

Authentication
Authorization
User management
Report management
Incident management
Assignments
Evidence metadata
Notifications
Business rules
API security
Database interaction
AI-service integration
16. AI Service Architecture

Target structure:

ai-services/
└── app/
    ├── api/
    ├── models/
    ├── services/
    ├── agents/
    ├── rag/
    ├── similarity/
    └── main.py

The AI service should remain modular and independently deployable.

The Node.js backend communicates with the Python AI service through defined APIs.  
<img width="2962" height="1638" alt="mermaid-diagram (10)" src="https://github.com/user-attachments/assets/45678e9c-c650-400c-8c1e-8d610060dfa4" />


17. Data Model Concept

A simplified conceptual relationship is:  
<img width="2029" height="1477" alt="mermaid-diagram (11)" src="https://github.com/user-attachments/assets/2f14763c-91a6-4dc9-89bd-cd11761dc279" />
The actual database schema will be finalized during implementation.

18. API Design Principles

Frontend and backend development will proceed in parallel.

Where a backend endpoint is not yet implemented, frontend developers may use mock data against an agreed API contract.

API contracts should define:

HTTP method
Endpoint
Authentication requirements
Request body
Query parameters
Response structure
HTTP status codes
Error structure
Validation rules

Example:

POST /api/reports

Potential request:

{
  "title": "Large pothole near bus stop",
  "description": "A large pothole is causing difficulty for vehicles.",
  "category": "roads",
  "latitude": 31.0,
  "longitude": 75.0
}

Potential response:

{
  "success": true,
  "report": {
    "id": "REPORT_ID",
    "status": "submitted"
  }
}

This is an illustrative example only. Actual contracts will be established during implementation.

19. Development Strategy

CivicSense will use incremental vertical development rather than completing each technology layer independently.

Not preferred
Backend 100%
      ↓
AI 100%
      ↓
Frontend 100%
      ↓
Integration
Preferred
Foundation
    ↓
Small Working Slice
    ↓
Backend + Frontend Integration
    ↓
AI Integration
    ↓
Expanded Workflow
    ↓
Testing
    ↓
Next Working Slice

This allows the team to continuously maintain a working system.

20. Initial Implementation Slice

The first meaningful implementation target is:    
<img width="3593" height="167" alt="mermaid-diagram (12)" src="https://github.com/user-attachments/assets/a8cdfa06-ff36-41c2-bd40-f30dcb362db5" />
21. Development Phases

The implementation roadmap is expected to progress approximately as follows.

Phase 0 — Project Foundation
Repository setup
Git workflow
Frontend foundation
Backend foundation
AI service foundation
Environment configuration
Database connection
Health endpoints
Local development setup
Phase 1 — Authentication & RBAC
User model
Registration
Login
Authentication
Role-based access
Protected routes
Authorization middleware
Phase 2 — Citizen Reporting
Report creation
Description
Category
Location
Image upload
Reference ID
Report status
My Reports
Report details
Phase 3 — AI Report Understanding
Text analysis
Structured extraction
Issue classification
AI service integration
Structured AI output
Phase 4 — Related Report / Incident Detection
Similarity search
Related-report detection
Incident model
Candidate incident linking
Officer review
Phase 5 — AI Recommendations
Priority recommendation
Authority recommendation
Civic knowledge retrieval
RAG
Human review
Phase 6 — Agentic Workflow
LangGraph state
Multi-step orchestration
AI tools
Retrieval
Conditional workflow
Human-in-the-loop checkpoints
Phase 7 — Authority Workflow
Authority dashboard
Incoming reports
Incident management
Review AI recommendations
Assignment
Phase 8 — Field Worker Workflow
Task management
Location
Work status
Notes
Before/after evidence
Completion submission
Phase 9 — Resolution Verification
Evidence analysis
AI-assisted verification
Officer confirmation
Citizen update
Reopen/dispute
Phase 10 — Analytics

Potential analytics include:

Issue categories
Incident frequency
Geographic distribution
Resolution times
Department workload
Repeated incidents
Status distribution
Phase 11 — Testing & Evaluation
Frontend testing
Backend/API testing
Integration testing
End-to-end testing
AI evaluation
Security testing
Performance testing
Usability testing
Phase 12 — Deployment
React
  ↓
Vercel

Node.js / Express
  ↓
Render

Python AI Services
  ↓
AWS GPU

Ollama
  ↓
Open-Source LLM
22. Git Workflow

The repository uses feature branches.  
<img width="944" height="739" alt="mermaid-diagram (13)" src="https://github.com/user-attachments/assets/a68f75ab-7c71-4605-b471-9e3b4b88cf07" />
Recommended structure:

main
└── develop
    ├── feature/backend-auth
    ├── feature/backend-reports
    ├── feature/ai-classification
    ├── feature/ai-similarity
    ├── feature/frontend-citizen
    ├── feature/frontend-authority
    ├── feature/frontend-responsive
    └── feature/testing
Rules
Do not directly develop on main.
Use feature branches.
Push completed work to the appropriate branch.
Use pull requests where possible.
develop is the integration branch.
main should contain stable/release-ready work.
Final merges into important branches should be reviewed by the project lead.
Avoid modifying another member's area unnecessarily.
23. Team Responsibilities  
| Member                     | Responsibility                                                            |
| -------------------------- | ------------------------------------------------------------------------- |
| **Pula Tej Praval**        | Project leadership, architecture, backend, AI, integration, DevOps        |
| **Pathi Caleb**            | React, desktop/laptop UI, authority dashboard, frontend API integration   |
| **Khanumantha Sai Ganesh** | React, responsive/mobile UI, citizen experience, frontend API integration |
| **Vignesh Billakanti**     | AI/ML, similarity, RAG, agentic AI, AI evaluation                         |
| **Karthikeya Avadhanam**   | QA, Postman, API/UI testing, test cases, AI evaluation support            |
No team member is intended to be documentation-only.

24. Coding-Agent Development Workflow

The project uses AI coding agents such as Codex or Antigravity to accelerate implementation.

The project coordination process is:  
<img width="1250" height="2347" alt="mermaid-diagram (14)" src="https://github.com/user-attachments/assets/6bbae6cf-daa9-4748-8ec5-5e090d99e3c1" />
Coding agents should:

Inspect the repository before modifying it.
Preserve existing functionality.
Avoid unrelated refactoring.
Follow existing architecture.
Test their changes.
Report modified files.
Report commands/tests executed.
Report remaining issues.

25. Security Principles

Security is considered throughout development.

The system should address:

Authentication
Authorization
Role-based access control
Password security
Secure session/token handling
Input validation
File upload validation
API authorization
CORS configuration
Rate limiting where appropriate
Environment variables
Secret management
Secure production configuration
Safe logging

API keys, credentials, and secrets must never be committed to the repository.

26. AI Evaluation

AI functionality will not be considered successful simply because it produces plausible output.

The project intends to evaluate AI components using appropriate metrics.

Potential evaluation areas include:

Classification
Precision
Recall
F1-score
Similarity / Related Incident Detection
Precision
Recall
F1-score
Threshold analysis
RAG
Retrieval relevance
Groundedness
Answer correctness
Priority Recommendation
Consistency
Agreement with defined evaluation criteria
Resolution Verification
True positives
False positives
False negatives

Actual performance values will only be reported after evaluation.

27. Testing Strategy

Testing will cover multiple levels.

Frontend
Component testing
UI functionality
Responsive testing
Browser testing
Usability testing
Backend
API testing
Validation testing
Authentication testing
Authorization testing
Error handling
Integration testing
AI
Model evaluation
Classification evaluation
Similarity evaluation
RAG evaluation
Agent workflow testing
Verification evaluation
End-to-End

Example:

Citizen
→ Login
→ Submit Report
→ AI Analysis
→ Authority Review
→ Assignment
→ Field Worker
→ Evidence
→ Verification
→ Closure
→ Citizen Update
28. Project Progress

Current implementation progress will be tracked during development.

[ ] Repository foundation
[ ] Git workflow
[ ] Frontend foundation
[ ] Backend foundation
[ ] AI service foundation
[ ] Database
[ ] Authentication
[ ] RBAC
[ ] Citizen reporting
[ ] Report lifecycle
[ ] AI classification
[ ] Similarity detection
[ ] Incident model
[ ] Authority recommendation
[ ] Priority recommendation
[ ] RAG
[ ] Agentic workflow
[ ] Authority dashboard
[ ] Field worker workflow
[ ] Evidence upload
[ ] AI verification
[ ] Citizen notifications
[ ] Reopen/dispute
[ ] Analytics
[ ] Testing
[ ] AI evaluation
[ ] Security hardening
[ ] Deployment
[ ] End-to-end integration

This checklist should be updated as actual implementation progresses.

29. Research Context

The project was preceded by a research and project-definition phase covering:

Digital civic reporting systems
Citizen-generated data
Smart-city complaint systems
AI-assisted civic issue analysis
Computer vision
Similarity/duplicate detection
GIS and spatial analysis
RAG
Agentic AI
Civic issue resolution workflows

A primary exploratory survey was also conducted.

The survey contained 17 respondents and used a convenience sample.

Therefore, survey findings should be interpreted as exploratory signals from the surveyed respondents and not as statistically representative of the general population.

Important findings included difficulties with:

Identifying responsible departments
Finding the correct reporting platform
Providing report details
Receiving updates
Tracking resolution

The research informed the platform's focus on:

Simplified reporting
Authority identification
Tracking
Confirmation/reference IDs
Resolution visibility
Similar incident detection
Evidence-based resolution
30. Project Limitations

CivicSense recognizes several limitations.

Survey limitations

The primary survey had only 17 respondents and was not statistically representative.

The sample was also relatively young and student-heavy.

AI limitations

AI capabilities are proposed and must be experimentally evaluated.

AI recommendations may contain errors and therefore require appropriate human oversight.

Existing-system analysis

The review of existing systems provides research context but is not intended to represent an exhaustive review of every civic platform.

Prototype limitations

The final implementation may have limitations related to:

Dataset size
Model capability
Hardware availability
Deployment resources
API/service availability
Time constraints
Evaluation data
31. Design Principles

CivicSense follows these principles:

1. Citizen-centric

Reporting should require minimal unnecessary effort.

2. Incident-oriented

The system should distinguish individual reports from underlying incidents.

3. AI-assisted

AI should improve understanding and coordination rather than replace human responsibility.

4. Human-in-the-loop

Consequential decisions should retain authorized human review.

5. Modular

AI providers and infrastructure components should remain replaceable where practical.

6. Evidence-based

Resolution should be supported by evidence wherever possible.

7. Explainable

AI recommendations should provide useful reasoning/context where feasible.

8. Testable

Major AI and software components should have measurable evaluation criteria.

9. Practical

The architecture should remain achievable for a five-person academic capstone team.

32. Future Possibilities

Potential future extensions include:

Predictive civic issue detection
More advanced GIS intelligence
Community-level issue trends
Automated escalation
Multilingual citizen reporting
Additional multimodal models
Advanced civic analytics
Integration with external government systems
Additional AI model providers
Public dashboards
Community/NGO participation

These are future possibilities and are not necessarily part of the initial MVP.

33. Academic Project

Project: CivicSense — AI-Powered Civic Issue Intelligence & Resolution Platform

Course: CSE339 CAPSTONE PROJECT-I

Department: Computer Science and Engineering (AI/ML)

Project Type: Academic Capstone Project

Team
Pula Tej Praval
Pathi Caleb
Karthikeya Avadhanam
Khanumantha Sai Ganesh
Vignesh Billakanti
34. Repository Structure

The target repository structure is:

civicsense/
│
├── frontend/
│
├── backend/
│
├── ai-services/
│
├── tests/
│
├── docs/
│
├── .gitignore
├── README.md
└── docker-compose.yml

The structure may evolve as implementation progresses, provided architectural changes are justified and documented.

35. Development Philosophy

CivicSense is being developed as a real software system rather than as a collection of disconnected demonstrations.

The project prioritizes:

Working features
Clean architecture
Incremental integration
AI evaluation
Human oversight
Security
Testing
Maintainability
Demonstrability
Academic defensibility

The project will avoid adding technologies merely to increase the technology count.

The goal is to build a system that the team can:

Implement
Test
Deploy
Demonstrate
Explain
Evaluate
Defend during the final academic evaluation
36. Status

CivicSense is currently in the implementation phase following the completion of the initial research and project-definition phase.

The next development activities focus on establishing the project foundation and progressively building the first working end-to-end slice.

License

This project is developed as an academic capstone project.

License details can be added once the team's preferred licensing approach is finalized.
