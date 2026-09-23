"""
Production JSON Parsing Utility for LLM Outputs

Extracts and parses JSON structures from raw model responses.
Handles markdown fence stripping and raw JSON block extraction cleanly.
"""

import json
import re
from typing import Tuple, Optional, Dict, Any


def parse_llm_json(raw_text: str) -> Tuple[bool, Optional[Dict[str, Any]], str]:
    """
    Parses JSON from raw model output string.
    Returns: (is_valid, parsed_dict, error_message)
    """
    if not raw_text or not raw_text.strip():
        return False, None, "Raw output is empty"

    cleaned = raw_text.strip()

    # Strip markdown code fences (```json ... ``` or ``` ... ```)
    if cleaned.startswith("```"):
        lines = cleaned.splitlines()
        if lines and lines[0].startswith("```"):
            lines = lines[1:]
        if lines and lines[-1].startswith("```"):
            lines = lines[:-1]
        cleaned = "\n".join(lines).strip()

    # Direct JSON parsing
    try:
        data = json.loads(cleaned)
        if isinstance(data, dict):
            return True, data, ""
        return False, None, f"Parsed JSON is not an object (got {type(data).__name__})"
    except json.JSONDecodeError:
        pass

    # Regex extraction fallback for embedded JSON object {...}
    match = re.search(r"\{.*\}", cleaned, re.DOTALL)
    if match:
        try:
            data = json.loads(match.group(0))
            if isinstance(data, dict):
                return True, data, ""
        except json.JSONDecodeError as e:
            return False, None, f"Failed to parse extracted JSON object: {str(e)}"

    return False, None, "Model output does not contain a valid JSON object"
