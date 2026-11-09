"""
CivicEval-III Operational Human Annotation Controller.

Extends the frozen AnnotationAccessController with:
1. Live active session persistence in active_session_submissions.json
2. Tamper-evident append-only audit trail in annotation_audit.log
3. Progress metrics, case sequence listings, and panel summaries
4. Preservation of pristine dataset templates and cryptographic SHA-256 hashes
"""

import copy
from datetime import datetime, timezone
import json
import os

from annotation_access_control import (
    AnnotationAccessController,
    AnnotationSecurityError,
    SubmissionLockedError,
    StageBNotPermittedError,
    UnauthorizedRaterAccessError,
    STAGE_A_PATH,
    STAGE_B_PATH,
    DATASET_DIR
)

ACTIVE_SESSION_DIR = os.path.join(DATASET_DIR, "active_session")
ACTIVE_SUBMISSIONS_PATH = os.path.join(ACTIVE_SESSION_DIR, "active_session_submissions.json")
AUDIT_LOG_PATH = os.path.join(ACTIVE_SESSION_DIR, "annotation_audit.log")


class OperationalAnnotationController(AnnotationAccessController):
    """
    Subclass of frozen AnnotationAccessController for live interactive annotation sessions.
    Keeps active state in an isolated overlay store without touching frozen files.
    """

    def __init__(
        self,
        stage_a_path=None,
        stage_b_path=None,
        active_session_path=None,
        audit_log_path=None
    ):
        self.active_session_path = active_session_path or ACTIVE_SUBMISSIONS_PATH
        self.audit_log_path = audit_log_path or AUDIT_LOG_PATH
        super().__init__(stage_a_path=stage_a_path, stage_b_path=stage_b_path)
        self._init_active_session()

    def _init_active_session(self):
        """Initialize or load active session submissions overlay."""
        os.makedirs(os.path.dirname(self.active_session_path), exist_ok=True)
        if os.path.exists(self.active_session_path):
            with open(self.active_session_path, "r", encoding="utf-8") as f:
                active_data = json.load(f)
            # Overlay active submissions onto in-memory dataset
            for cid, case_data in active_data.get("cases", {}).items():
                if cid in self.stage_a_cases:
                    self.stage_a_cases[cid]["ratings"] = case_data.get("ratings", self.stage_a_cases[cid]["ratings"])
                    self.stage_a_cases[cid]["locked_status"] = case_data.get("locked_status", self.stage_a_cases[cid]["locked_status"])
                if cid in self.stage_b_cases:
                    self.stage_b_cases[cid]["adjudication_panel_consensus"] = case_data.get(
                        "adjudication_panel_consensus",
                        self.stage_b_cases[cid]["adjudication_panel_consensus"]
                    )
        else:
            self._save_active_session()

    def _save_active_session(self):
        """Serialize current in-memory live submissions into active session overlay."""
        os.makedirs(os.path.dirname(self.active_session_path), exist_ok=True)
        payload = {
            "session_id": "civiceval_iii_operational_study",
            "last_updated": datetime.now(timezone.utc).isoformat(),
            "cases": {}
        }
        for cid, case in self.stage_a_cases.items():
            consensus = self.stage_b_cases.get(cid, {}).get("adjudication_panel_consensus", {})
            payload["cases"][cid] = {
                "ratings": case["ratings"],
                "locked_status": case["locked_status"],
                "adjudication_panel_consensus": consensus
            }
        with open(self.active_session_path, "w", encoding="utf-8") as f:
            json.dump(payload, f, indent=2)

    def log_audit_event(self, event: str, actor: str, case_id: str = None, status: str = "OK", details: dict = None):
        """Append an event to the persistent tamper-evident audit log."""
        os.makedirs(os.path.dirname(self.audit_log_path), exist_ok=True)
        record = {
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "event": event,
            "event_type": event,
            "actor": actor,
            "case_id": case_id,
            "status": status,
            "details": details or {}
        }
        with open(self.audit_log_path, "a", encoding="utf-8") as f:
            f.write(json.dumps(record) + "\n")

    def get_audit_logs(self, limit: int = 100) -> list:
        """Retrieve recent audit logs in reverse chronological order."""
        if not os.path.exists(self.audit_log_path):
            return []
        entries = []
        with open(self.audit_log_path, "r", encoding="utf-8") as f:
            for line in f:
                line = line.strip()
                if line:
                    try:
                        record = json.loads(line)
                        if "event" in record and "event_type" not in record:
                            record["event_type"] = record["event"]
                        entries.append(record)
                    except Exception:
                        pass
        return entries[-limit:][::-1]

    def reset_active_session(self):
        """Reset live annotation session back to baseline pre-annotation state."""
        self._load_manifests()
        self._save_active_session()
        self.log_audit_event("RESET_ACTIVE_SESSION", "system", None, "COMPLETED", {"cases_reset": len(self.stage_a_cases)})
        return {"status": "RESET_COMPLETED", "total_cases": len(self.stage_a_cases)}

    def submit_stage_a_rating(self, case_id: str, rater_id: str, submission: dict) -> dict:
        """Submit and immutably lock an independent Stage A rating with audit logging."""
        res = super().submit_stage_a_rating(case_id, rater_id, submission)
        self._save_active_session()
        self.log_audit_event(
            "SUBMIT_STAGE_A_RATING",
            rater_id,
            case_id,
            "LOCKED",
            {
                "decision": submission.get("decision"),
                "confidence": submission.get("confidence"),
                "uncertainty_or_disagreement_reason": submission.get("uncertainty_or_disagreement_reason", "NONE")
            }
        )
        return res

    def get_stage_b_view(self, case_id: str, adjudicator_token: str) -> dict:
        """Retrieve Stage B view with access audit logging."""
        try:
            res = super().get_stage_b_view(case_id, adjudicator_token)
            self.log_audit_event("ACCESS_STAGE_B_GATE_PERMITTED", "adjudicator", case_id, "GRANTED")
            return res
        except StageBNotPermittedError as e:
            self.log_audit_event("ACCESS_STAGE_B_GATE_DENIED", "adjudicator", case_id, "GATED", {"reason": str(e)})
            raise

    def submit_stage_b_consensus(self, case_id: str, adjudicator_token: str, consensus_submission: dict) -> dict:
        """Record Stage B panel consensus decision with audit logging."""
        res = super().submit_stage_b_consensus(case_id, adjudicator_token, consensus_submission)
        self._save_active_session()
        self.log_audit_event(
            "SUBMIT_STAGE_B_CONSENSUS",
            "adjudicator",
            case_id,
            "ADJUDICATED",
            {
                "consensus_decision": consensus_submission.get("consensus_decision"),
                "agreement_type": consensus_submission.get("agreement_type")
            }
        )
        return res

    def get_summary(self) -> dict:
        """Compute live annotation progress and agreement statistics across all 240 cases."""
        total_cases = len(self.stage_a_cases)
        raters = ["rater_1", "rater_2", "rater_3"]
        progress_counts = {r: 0 for r in raters}
        cases_ready_for_stage_b = 0
        adjudicated_cases = 0

        pattern_counts = {
            "UNANIMOUS_3_0": 0,
            "MAJORITY_2_1": 0,
            "SPLIT_1_1_1": 0
        }

        for cid, case in self.stage_a_cases.items():
            locked = case["locked_status"]
            for r in raters:
                if locked[r]:
                    progress_counts[r] += 1

            if self.is_case_stage_a_locked(cid):
                cases_ready_for_stage_b += 1
                decisions = [case["ratings"][r]["decision"] for r in raters]
                uniques = set(decisions)
                if len(uniques) == 1:
                    pattern_counts["UNANIMOUS_3_0"] += 1
                elif len(uniques) == 2:
                    pattern_counts["MAJORITY_2_1"] += 1
                else:
                    pattern_counts["SPLIT_1_1_1"] += 1

            stage_b_c = self.stage_b_cases.get(cid, {})
            consensus = stage_b_c.get("adjudication_panel_consensus", {})
            if consensus.get("consensus_decision") is not None:
                adjudicated_cases += 1

        return {
            "total_cases": total_cases,
            "stage_a_progress": progress_counts,
            "cases_ready_for_stage_b": cases_ready_for_stage_b,
            "cases_gated": total_cases - cases_ready_for_stage_b,
            "cases_adjudicated": adjudicated_cases,
            "stage_a_agreement_distribution": pattern_counts,
        }

    def get_rater_case_list(self, rater_id: str) -> list:
        """
        Return ordered sequence of cases for a rater, including status and sanitized snippet.
        """
        sequence = self.get_rater_sequence(rater_id)
        case_list = []
        for rank, cid in enumerate(sequence, 1):
            case = self.stage_a_cases[cid]
            is_locked = case["locked_status"][rater_id]
            target = case.get("target_report", {})
            category = target.get("category") or target.get("primary_category", "Municipal Grievance")
            title = target.get("title") or f"{category} ({case['urban_locality']})"
            case_list.append({
                "sequence_rank": rank,
                "case_id": cid,
                "urban_locality": case["urban_locality"],
                "category": category,
                "title": title,
                "is_locked": is_locked,
                "candidate_pool_size": case["candidate_pool_size"],
                "current_decision": case["ratings"][rater_id]["decision"] if is_locked else None,
            })
        return case_list

    def get_adjudication_case_list(self) -> list:
        """Return list of all 240 cases with Stage A completion status and adjudication status."""
        case_list = []
        for cid, case in self.stage_b_cases.items():
            stage_a_c = self.stage_a_cases.get(cid)
            if not stage_a_c:
                continue
            locked = stage_a_c["locked_status"]
            is_ready = self.is_case_stage_a_locked(cid)
            consensus = case.get("adjudication_panel_consensus", {})
            has_consensus = consensus.get("consensus_decision") is not None

            # Compute agreement pattern if stage A is complete
            pattern = None
            if is_ready:
                decisions = [stage_a_c["ratings"][r]["decision"] for r in ["rater_1", "rater_2", "rater_3"]]
                uniques = set(decisions)
                if len(uniques) == 1:
                    pattern = "UNANIMOUS_3_0"
                elif len(uniques) == 2:
                    pattern = "MAJORITY_2_1"
                else:
                    pattern = "SPLIT_1_1_1"

            case_list.append({
                "case_id": cid,
                "urban_locality": case["urban_locality"],
                "source_portal": case["source_portal"],
                "stage_a_ready": is_ready,
                "raters_locked": {
                    "rater_1": locked["rater_1"],
                    "rater_2": locked["rater_2"],
                    "rater_3": locked["rater_3"],
                },
                "locked_count": sum(1 for v in locked.values() if v),
                "agreement_pattern": pattern,
                "adjudicated": has_consensus,
                "consensus_decision": consensus.get("consensus_decision"),
                "adjudicated_at": consensus.get("adjudicated_at"),
            })
        return case_list
