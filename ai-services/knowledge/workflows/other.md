# Other / Unsupported — Civic Workflow Knowledge

## Scope

This document represents complaints that do not reliably map to the supported municipal workflow categories in the CivicFix AI research dataset.

Supported municipal categories currently include:

- Water/Sewerage
- Encroachment
- Roads/Potholes
- Street Light
- Sanitation

---

## Workflow Status

No specific municipal workflow should be selected when the complaint cannot be reliably mapped to a supported category using the available evidence.

---

## Evidence Boundary

Do not invent:

- A responsible department
- A responsible officer
- A service timeline
- Mandatory evidence
- A registration procedure
- An operational workflow

when these are not supported by the available official sources.

---

## RAG Interpretation

Use this document when retrieved official knowledge does not establish a reliable supported workflow for the complaint.

The system may:

- Request clarification when the complaint could potentially map to a supported workflow but important information is missing.
- Abstain when the complaint cannot reliably be mapped to a supported municipal workflow.

The distinction between clarification and abstention is a research-system decision, not an official municipal rule.

---

## Source Boundary

If the available official sources do not establish a workflow for the complaint, return:

"Not specified in the available official source."

Do not invent a workflow.

---

## Source

CivicFix AI research knowledge-base boundary.

This document defines a research-system boundary rather than an official municipal service.
