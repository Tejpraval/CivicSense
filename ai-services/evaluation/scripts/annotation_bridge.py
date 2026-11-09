#!/usr/bin/env python3
"""
Bridge CLI for Node.js Express integration with Python OperationalAnnotationController.
Communicates via JSON stdin/stdout.
"""

import json
import os
import sys

# Ensure this directory is in path
CURRENT_DIR = os.path.dirname(os.path.abspath(__file__))
if CURRENT_DIR not in sys.path:
    sys.path.insert(0, CURRENT_DIR)

from operational_annotation_controller import (
    OperationalAnnotationController,
    AnnotationSecurityError,
    SubmissionLockedError,
    StageBNotPermittedError,
    UnauthorizedRaterAccessError,
    ACTIVE_SUBMISSIONS_PATH as DEFAULT_ACTIVE_STORE_PATH,
    AUDIT_LOG_PATH as DEFAULT_AUDIT_LOG_PATH,
)


def get_controller(active_store_path=None, audit_log_path=None):
    store = active_store_path or os.environ.get("ANNOTATION_ACTIVE_STORE_PATH", DEFAULT_ACTIVE_STORE_PATH)
    audit = audit_log_path or os.environ.get("ANNOTATION_AUDIT_LOG_PATH", DEFAULT_AUDIT_LOG_PATH)
    return OperationalAnnotationController(
        active_session_path=store,
        audit_log_path=audit,
    )


def handle_request(payload):
    command = payload.get("command")
    params = payload.get("params", {})
    controller = get_controller(
        active_store_path=payload.get("active_store_path"),
        audit_log_path=payload.get("audit_log_path"),
    )

    if command in ("summary", "get_summary"):
        return controller.get_summary()

    elif command in ("rater_sequence", "get_rater_sequence"):
        rater_id = params.get("rater_id")
        return controller.get_rater_case_list(rater_id)

    elif command in ("stage_a_view", "get_stage_a_view"):
        case_id = params.get("case_id")
        rater_id = params.get("rater_id")
        controller.log_audit_event("VIEW_STAGE_A", rater_id, case_id, "SUCCESS")
        return controller.get_stage_a_view(case_id, rater_id)

    elif command in ("submit_stage_a", "submit_stage_a_rating"):
        case_id = params.get("case_id")
        rater_id = params.get("rater_id")
        submission = params.get("submission")
        return controller.submit_stage_a_rating(case_id, rater_id, submission)

    elif command in ("stage_b_case_list", "get_adjudication_cases"):
        return controller.get_adjudication_case_list()

    elif command in ("stage_b_view", "get_stage_b_view"):
        case_id = params.get("case_id")
        adjudicator_token = params.get("adjudicator_token", "PANEL_ADJUDICATOR_AUTH")
        view = controller.get_stage_b_view(case_id, adjudicator_token)
        controller.log_audit_event("VIEW_STAGE_B", "adjudicator", case_id, "SUCCESS")
        return view

    elif command in ("submit_stage_b", "submit_stage_b_consensus"):
        case_id = params.get("case_id")
        adjudicator_token = params.get("adjudicator_token", "PANEL_ADJUDICATOR_AUTH")
        consensus = params.get("consensus")
        return controller.submit_stage_b_consensus(case_id, adjudicator_token, consensus)

    elif command in ("audit_logs", "get_audit_logs"):
        limit = int(params.get("limit", 100))
        return controller.get_audit_logs(limit)

    elif command == "log_event":
        controller.log_audit_event(
            params.get("event_type", "GENERAL"),
            params.get("actor", "unknown"),
            params.get("case_id"),
            params.get("status", "INFO"),
            params.get("details", {}),
        )
        return {"logged": True}

    elif command in ("reset_session", "reset_active_session"):
        return controller.reset_active_session()

    else:
        raise ValueError(f"Unknown bridge command: {command}")


def main():
    try:
        if len(sys.argv) > 1 and sys.argv[1].startswith("{"):
            raw_input = sys.argv[1]
        elif not sys.stdin.isatty():
            raw_input = sys.stdin.read()
        elif len(sys.argv) > 1:
            raw_input = sys.argv[1]
        else:
            raw_input = "{}"

        payload = json.loads(raw_input) if raw_input else {}
        result = handle_request(payload)
        response = {"success": True, "data": result}
        print(json.dumps(response))
    except (
        SubmissionLockedError,
        StageBNotPermittedError,
        UnauthorizedRaterAccessError,
        ValueError,
        KeyError,
    ) as e:
        error_res = {
            "success": False,
            "error_type": type(e).__name__,
            "error": str(e),
        }
        print(json.dumps(error_res))
        sys.exit(0)
    except Exception as e:
        error_res = {
            "success": False,
            "error_type": type(e).__name__,
            "error": str(e),
        }
        print(json.dumps(error_res))
        sys.exit(1)


if __name__ == "__main__":
    main()
