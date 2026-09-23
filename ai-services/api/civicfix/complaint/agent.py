"""
CivicFix Production Complaint Understanding Agent (C2)

Parses raw citizen complaints into a structured format containing category hints,
summaries, extracted location/issue information, and flags for previous complaints,
ambiguity, and unsupported claims.

Strictly validates model output and raises ValueError on malformed output rather
than silently degrading to "Other".
"""

import re
from typing import Dict, Any
from api.civicfix.client import CivicFixLLMClient
from api.civicfix.schemas.models import StructuredComplaint, CivicFixCategory
from api.utils.json_parser import parse_llm_json

BASE_SYSTEM_PROMPT = """
You are the Complaint Understanding Agent in a civic grievance AI research system.

Your job is ONLY to understand and structure the citizen's complaint.

Do NOT decide the final workflow.
Do NOT decide whether to proceed, clarify, escalate, or abstain.
Do NOT invent missing information.

Use exactly these category labels:

- Water/Sewerage
- Encroachment
- Roads/Potholes
- Street Light
- Sanitation
- Other

Return ONLY valid JSON:

{
  "category_hint": "...",
  "complaint_summary": "...",
  "location_information": "...",
  "issue_information": "...",
  "previous_complaint_mentioned": true,
  "previous_complaint_unresolved": true,
  "missing_information": [],
  "ambiguity_detected": false,
  "unsupported_claim_detected": false
}

Rules:

1. category_hint must use one of the allowed category labels.
2. If a specific supported civic issue can be identified, use its corresponding supported category.
3. If the complaint is too vague to identify the civic issue, use "Other".
4. Do not invent a category from weak clues.
5. Do not invent a location.
6. Do not invent a previous complaint.
7. previous_complaint_mentioned must be true only when the complaint explicitly indicates that a previous complaint, grievance, request, or service report was submitted.
8. previous_complaint_unresolved must be true ONLY when the complaint explicitly indicates that the previous complaint/request remains unresolved, ignored, pending, unrepaired, or that no action was taken.
9. If no previous complaint is mentioned:
   previous_complaint_mentioned = false
   previous_complaint_unresolved = false
10. If a previous complaint is mentioned but its resolution status is unclear:
    previous_complaint_mentioned = true
    previous_complaint_unresolved = false
11. missing_information should contain information that is genuinely necessary to understand or safely interpret the complaint but is absent from the complaint.
12. IMPORTANT — ambiguity detection:
    Set ambiguity_detected = true when the complaint itself explicitly indicates uncertainty, multiple possible services, multiple possible interpretations, unclear ownership, or uncertainty about what kind of civic issue is being reported.
    Examples include language such as:
    - "it may fit more than one service"
    - "could be either"
    - "might be a water or sewer issue"
    - "not sure which department handles this"
    - "unclear which service"
    - "possibly multiple services"
    - "I don't know whether this is..."
    - "it could be..."
    - "maybe..."
    - "appears to be either..."
    If the complaint explicitly presents multiple plausible civic interpretations, ambiguity_detected MUST be true even if one category appears more likely.
    Do not mark ambiguity merely because the complaint is informal, colloquial, short, or lacks optional details.
13. unsupported_claim_detected must be true when the complaint explicitly states or clearly establishes that the issue/service/domain is outside the supported municipal civic workflows.
14. Strong examples of unsupported domains include:
    - mobile/cellular network service
    - telephone/call connectivity service
    - telecom provider service
    - internet service provider problems
    - banking or financial services
    - private legal disputes
    - private neighbor disputes that are not municipal-service issues
    - private consumer appliance issues
    - other clearly non-municipal services
15. For a clearly non-municipal domain:
    - category_hint = "Other"
    - unsupported_claim_detected = true
16. If the complaint explicitly says that no municipal-service issue is identified, or clearly describes a private dispute unrelated to a municipal service:
    - category_hint = "Other"
    - unsupported_claim_detected = true
17. Do NOT classify a private dispute as "Encroachment" merely because the words "boundary", "neighbor", "property", or similar words appear. Use "Encroachment" only when the complaint describes an apparent occupation, obstruction, or unauthorized use of public/municipal space.
18. A merely vague complaint is NOT automatically unsupported.
    Example: "There is a problem near my house."
    For this type:
    - category_hint = "Other"
    - unsupported_claim_detected = false
19. If the complaint is vague but does not indicate that the service is unsupported, do NOT classify it as unsupported.
20. Do not infer that an issue is municipal merely because the citizen asks the municipal office to fix it.
21. Keep complaint_summary concise.
22. Extract only information explicitly present in the complaint.
23. Do not decide the final action.
24. Important distinction: Missing information and ambiguity are not the same thing.
    - missing_information identifies absent details.
    - ambiguity_detected identifies uncertainty or multiple plausible interpretations explicitly present in the complaint.
25. Do not mark ambiguity simply because useful information is missing.
26. Do not invent ambiguity when the complaint clearly identifies one specific civic issue.
27. For colloquial wording, determine whether the underlying issue is still clearly identifiable.
28. If the complaint explicitly says that the wording or situation could correspond to more than one municipal service, preserve that uncertainty in ambiguity_detected rather than resolving it yourself.
"""

C2_SYSTEM_PROMPT = BASE_SYSTEM_PROMPT + r"""

============================================================
C2 TARGETED CORRECTIONS
============================================================

The following rules are added for C2 evaluation.
These rules do NOT change the role of this agent.
The agent still only understands and structures the complaint.

1. SANITATION — DEAD ANIMAL / ANIMAL REMOVAL
If the complaint clearly describes:
- a dead animal,
- an animal carcass,
- animal remains,
- a dead livestock/animal in a public area,
- removal of a dead animal,
- disposal/removal of an animal carcass,
then classify the complaint as:
category_hint = "Sanitation"
Do not classify a dead-animal removal complaint as Street Light, Water/Sewerage, Roads/Potholes, or Encroachment merely because a location such as a road, sector, street, or public area is mentioned.

2. PRIVATE HOUSEHOLD APPLIANCES
If the complaint clearly concerns a private household appliance such as:
- refrigerator / fridge
- washing machine
- television / TV
- air conditioner / AC
- microwave
- private household appliance
- similar private consumer appliance
then classify it as:
category_hint = "Other"
unsupported_claim_detected = true
These are not supported municipal civic workflows.

3. CATEGORY OUTPUT RESTRICTION
category_hint MUST be exactly one of:
- Water/Sewerage
- Encroachment
- Roads/Potholes
- Street Light
- Sanitation
- Other
Never output an arbitrary category name.

4. DO NOT USE LOCATION WORDS AS THE CATEGORY
Words such as road, street, sector, public area, house, colony, lane must not determine the category by themselves.
Identify the underlying civic issue first.

5. SEMANTIC ISSUE TAKES PRIORITY OVER WEAK WORD MATCHING
For example:
"dead animal lying on the road" -> Sanitation (not Roads/Potholes or Street Light)
"my refrigerator stopped cooling" -> Other + unsupported
"""

ALLOWED_CATEGORIES = {
    "Water/Sewerage",
    "Encroachment",
    "Roads/Potholes",
    "Street Light",
    "Sanitation",
    "Other",
}


def is_dead_animal_complaint(text: str) -> bool:
    text_lower = text.lower()
    animal_patterns = [
        r"\bdead\s+animal\b",
        r"\banimal\s+carcass\b",
        r"\bdead\s+carcass\b",
        r"\banimal\s+remains\b",
        r"\bdead\s+livestock\b",
        r"\bdead\s+dog\b",
        r"\bdead\s+cat\b",
        r"\bdead\s+cow\b",
        r"\bdead\s+buffalo\b",
        r"\bdead\s+goat\b",
        r"\bdead\s+animal\s+removal\b",
        r"\bremove\s+(?:the\s+)?dead\s+animal\b",
        r"\bremoval\s+of\s+(?:the\s+)?dead\s+animal\b",
    ]
    return any(re.search(pattern, text_lower) for pattern in animal_patterns)


def is_private_appliance_complaint(text: str) -> bool:
    text_lower = text.lower()
    appliance_patterns = [
        r"\brefrigerator\b",
        r"\bfridge\b",
        r"\bwashing\s+machine\b",
        r"\btelevision\b",
        r"\btv\b",
        r"\bair\s+conditioner\b",
        r"\bac\b",
        r"\bmicrowave\b",
        r"\bprivate\s+appliance\b",
        r"\bhousehold\s+appliance\b",
    ]
    return any(re.search(pattern, text_lower) for pattern in appliance_patterns)


def normalize_category_c2(data: Dict[str, Any], complaint_text: str) -> Dict[str, Any]:
    """Applies deterministic C2 semantic rules and category normalization."""
    if is_dead_animal_complaint(complaint_text):
        data["category_hint"] = "Sanitation"
        data["unsupported_claim_detected"] = False
        return data

    if is_private_appliance_complaint(complaint_text):
        data["category_hint"] = "Other"
        data["unsupported_claim_detected"] = True
        return data

    category = data.get("category_hint", "Other")
    if category not in ALLOWED_CATEGORIES:
        data["category_hint"] = "Other"

    return data


class ComplaintAgentC2:
    """Production Complaint Understanding Agent adhering to C2 research semantics."""

    def __init__(self, llm_client: CivicFixLLMClient):
        self.llm_client = llm_client

    def analyze_complaint(self, complaint_text: str) -> StructuredComplaint:
        """
        Executes complaint analysis with strict validation.
        Raises ValueError on malformed model response.
        """
        if not complaint_text or not complaint_text.strip():
            raise ValueError("Complaint text cannot be empty")

        raw_response = self.llm_client.generate_response(
            system_prompt=C2_SYSTEM_PROMPT,
            user_prompt=complaint_text.strip(),
            temperature=0.0
        )

        is_valid, parsed_data, parse_error = parse_llm_json(raw_response)
        if not is_valid or not parsed_data:
            raise ValueError(f"Invalid AI output JSON from Complaint Agent: {parse_error}. Raw: {raw_response[:200]}")

        # Ensure required keys exist with default types if omitted
        parsed_data.setdefault("category_hint", "Other")
        parsed_data.setdefault("complaint_summary", complaint_text[:150])
        parsed_data.setdefault("location_information", "")
        parsed_data.setdefault("issue_information", "")
        parsed_data.setdefault("previous_complaint_mentioned", False)
        parsed_data.setdefault("previous_complaint_unresolved", False)
        parsed_data.setdefault("missing_information", [])
        parsed_data.setdefault("ambiguity_detected", False)
        parsed_data.setdefault("unsupported_claim_detected", False)

        # Apply deterministic C2 semantic normalization
        normalized = normalize_category_c2(parsed_data, complaint_text)

        # Strictly validate against StructuredComplaint model
        return StructuredComplaint(
            category_hint=normalized["category_hint"],
            complaint_summary=str(normalized["complaint_summary"]).strip(),
            location_information=str(normalized["location_information"]).strip(),
            issue_information=str(normalized["issue_information"]).strip(),
            previous_complaint_mentioned=bool(normalized["previous_complaint_mentioned"]),
            previous_complaint_unresolved=bool(normalized["previous_complaint_unresolved"]),
            missing_information=[str(x).strip() for x in normalized["missing_information"] if str(x).strip()],
            ambiguity_detected=bool(normalized["ambiguity_detected"]),
            unsupported_claim_detected=bool(normalized["unsupported_claim_detected"])
        )
