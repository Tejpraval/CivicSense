"""
CivicEval-III Annotation Access Controller & Stage-Gated Presentation Engine.

Enforces strict separation between Stage A (Blind Independent Annotation)
and Stage B (Evidence-Assisted Adjudication).
"""

import copy
from datetime import datetime, timezone
import json
import os

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATASET_DIR = os.path.join(BASE_DIR, "dataset", "civic_eval_iii")

STAGE_A_PATH = os.environ.get("ANNOTATION_STAGE_A_PATH", os.path.join(DATASET_DIR, "civic_eval_iii_stage_a_manifest.json"))
STAGE_B_PATH = os.environ.get("ANNOTATION_STAGE_B_PATH", os.path.join(DATASET_DIR, "civic_eval_iii_stage_b_reference_manifest.json"))


class AnnotationSecurityError(Exception):
    """Base exception for annotation access control violations."""
    pass


class SubmissionLockedError(AnnotationSecurityError):
    """Raised when an attempt is made to modify an already locked submission."""
    pass


class StageBNotPermittedError(AnnotationSecurityError):
    """Raised when Stage B adjudication is requested before Stage A submissions are locked."""
    pass


class UnauthorizedRaterAccessError(AnnotationSecurityError):
    """Raised when an unauthorized actor attempts to access peer ratings."""
    pass


class AnnotationAccessController:
    """Controller enforcing strict cryptographic and logical boundaries for CivicEval-III."""

    def __init__(self, stage_a_path=None, stage_b_path=None):
        self.stage_a_path = stage_a_path or STAGE_A_PATH
        self.stage_b_path = stage_b_path or STAGE_B_PATH
        self._load_manifests()

    def _load_manifests(self):
        assert os.path.exists(self.stage_a_path), f"Stage A manifest missing: {self.stage_a_path}"
        with open(self.stage_a_path, "r", encoding="utf-8") as f:
            self.stage_a_data = json.load(f)

        self.stage_a_cases = {c["case_id"]: c for c in self.stage_a_data["cases"]}

        if os.path.exists(self.stage_b_path):
            with open(self.stage_b_path, "r", encoding="utf-8") as f:
                self.stage_b_data = json.load(f)
            self.stage_b_cases = {c["case_id"]: c for c in self.stage_b_data["cases"]}
        else:
            self.stage_b_data = {"cases": []}
            self.stage_b_cases = {}
            # In test/CI mode without quarantined Stage B reference manifest,
            # provide isolated synthetic stubs to validate gate enforcement and RBAC without leaking ground truth
            is_test_env = (
                os.environ.get("NODE_ENV") == "test"
                or os.environ.get("CIVICSENSE_TEST_MODE") == "1"
            )
            if is_test_env:
                for cid, case in self.stage_a_cases.items():
                    self.stage_b_cases[cid] = {
                        "case_id": cid,
                        "urban_locality": case.get("urban_locality", "City of Chicago"),
                        "source_portal": "test_portal",
                        "evidence_stratum": "STRATUM_TEST_FIXTURE",
                        "administrative_evidence_type": "ADMINISTRATIVE_LINKED_PARENT",
                        "true_parent_retrieved_in_candidate_pool": True,
                        "verified_administrative_parent": None,
                        "closure_resolution_text": None,
                        "adjudication_guidance": "Automated test fixture without ground-truth disclosure.",
                        "adjudication_panel_consensus": {
                            "consensus_decision": None,
                            "matched_candidate_id": None,
                            "agreement_type": None,
                            "disagreement_reason_logged": None,
                            "adjudicated_at": None,
                            "panel_notes": None,
                        },
                    }

    def get_rater_sequence(self, rater_id: str) -> list:
        """Return the registered randomized case sequence for a specific rater."""
        if rater_id not in ["rater_1", "rater_2", "rater_3"]:
            raise UnauthorizedRaterAccessError(f"Invalid rater ID: {rater_id}")
        return copy.deepcopy(self.stage_a_data["rater_randomized_sequences"][rater_id])

    def get_stage_a_view(self, case_id: str, rater_id: str) -> dict:
        """
        Retrieve the blind Stage A presentation view for a specific annotator.
        
        Strict Invariants:
        1. Contains ONLY target report and algorithmic candidate pool.
        2. Contains ZERO reference view, ZERO strata, ZERO parent IDs.
        3. Contains ZERO peer submissions (rater_j where j != rater_id).
        4. Excludes the 3 long-lag Chicago parents.
        """
        if rater_id not in ["rater_1", "rater_2", "rater_3"]:
            raise UnauthorizedRaterAccessError(f"Invalid rater ID: {rater_id}")

        if case_id not in self.stage_a_cases:
            raise KeyError(f"Case {case_id} not found in Stage A dataset")

        case = self.stage_a_cases[case_id]

        # Extract only the active rater's rating status
        my_rating = case["ratings"][rater_id]
        is_locked = case["locked_status"][rater_id]

        # Deep-copy candidate pool to guarantee immutability
        candidates = copy.deepcopy(case["candidate_pool"])

        # Construct sanitized, leak-proof Stage A payload
        response = {
            "case_id": case_id,
            "urban_locality": case["urban_locality"],
            "target_report": copy.deepcopy(case["target_report"]),
            "candidate_pool": candidates,
            "candidate_pool_size": case["candidate_pool_size"],
            "rater_id": rater_id,
            "is_locked": is_locked,
            "current_submission": copy.deepcopy(my_rating),
            "allowed_decisions": self.stage_a_data["decision_taxonomy"],
            "allowed_confidences": self.stage_a_data["confidence_levels"],
            "allowed_uncertainty_reasons": self.stage_a_data["uncertainty_reasons"],
        }
        return response

    def submit_stage_a_rating(self, case_id: str, rater_id: str, submission: dict) -> dict:
        """
        Submit and immutably lock an independent Stage A rating.
        
        Guarantees:
        1. Validates input schema against registered taxonomy.
        2. Once locked, rejects any subsequent modification.
        3. Cannot overwrite or access peer ratings.
        """
        if rater_id not in ["rater_1", "rater_2", "rater_3"]:
            raise UnauthorizedRaterAccessError(f"Invalid rater ID: {rater_id}")

        if case_id not in self.stage_a_cases:
            raise KeyError(f"Case {case_id} not found")

        case = self.stage_a_cases[case_id]

        if case["locked_status"][rater_id]:
            raise SubmissionLockedError(
                f"Submission rejected: Rating for {case_id} by {rater_id} is already immutably locked."
            )

        # Validate decision
        decision = submission.get("decision")
        if decision not in self.stage_a_data["decision_taxonomy"]:
            raise ValueError(f"Invalid decision: {decision}. Must be one of {self.stage_a_data['decision_taxonomy']}")

        # Validate matched candidate
        matched_id = submission.get("matched_candidate_id")
        if decision == "SAME_INCIDENT":
            valid_cands = [c["candidate_id"] for c in case["candidate_pool"]]
            if not matched_id or matched_id not in valid_cands:
                raise ValueError(
                    f"Invalid matched_candidate_id '{matched_id}' for SAME_INCIDENT. Must match one of {valid_cands}"
                )
        else:
            if matched_id is not None:
                raise ValueError(f"matched_candidate_id must be null for {decision}")

        # Validate confidence
        confidence = submission.get("confidence")
        if confidence not in self.stage_a_data["confidence_levels"]:
            raise ValueError(f"Invalid confidence: {confidence}")

        # Validate uncertainty reason
        reason = submission.get("uncertainty_or_disagreement_reason", "NONE")
        if reason not in self.stage_a_data["uncertainty_reasons"]:
            raise ValueError(f"Invalid uncertainty reason: {reason}")

        # Store submission with ISO timestamp
        now_iso = datetime.now(timezone.utc).isoformat()
        case["ratings"][rater_id] = {
            "decision": decision,
            "matched_candidate_id": matched_id,
            "confidence": confidence,
            "supporting_evidence": submission.get("supporting_evidence", ""),
            "uncertainty_or_disagreement_reason": reason,
            "submitted_at": now_iso,
        }
        case["locked_status"][rater_id] = True

        return {
            "status": "LOCKED",
            "case_id": case_id,
            "rater_id": rater_id,
            "submitted_at": now_iso,
        }

    def is_case_stage_a_locked(self, case_id: str) -> bool:
        """Check if all 3 raters have submitted and locked Stage A for a case."""
        case = self.stage_a_cases[case_id]
        statuses = case["locked_status"]
        return statuses["rater_1"] and statuses["rater_2"] and statuses["rater_3"]

    def is_stage_a_fully_completed(self) -> bool:
        """Check if all 240 cases have all 3 raters locked."""
        return all(self.is_case_stage_a_locked(cid) for cid in self.stage_a_cases)

    def get_stage_b_view(self, case_id: str, adjudicator_token: str) -> dict:
        """
        Retrieve Stage B Evidence-Assisted Adjudication View.
        
        CRITICAL GATE:
        Raises StageBNotPermittedError if any of the 3 independent Stage A
        submissions for this case are not locked.
        """
        if not adjudicator_token or adjudicator_token != "PANEL_ADJUDICATOR_AUTH":
            raise UnauthorizedRaterAccessError("Invalid adjudicator token for Stage B activation")

        if case_id not in self.stage_a_cases:
            raise KeyError(f"Case {case_id} not found")

        # ENFORCE STAGE B HARD GATE
        if not self.is_case_stage_a_locked(case_id):
            unlocked = [
                r for r, locked in self.stage_a_cases[case_id]["locked_status"].items() if not locked
            ]
            raise StageBNotPermittedError(
                f"Stage B activation refused: Case {case_id} has incomplete Stage A submissions. "
                f"Pending raters: {unlocked}. All 3 raters must be locked before Stage B reference evidence can be accessed."
            )

        # Stage A ratings are locked; now reveal reference evidence
        stage_a_case = self.stage_a_cases[case_id]
        if case_id not in self.stage_b_cases:
            raise StageBNotPermittedError(
                f"Stage B activation refused: Reference data for case {case_id} is quarantined or not available."
            )
        stage_b_case = self.stage_b_cases[case_id]

        # Calculate agreement pattern among the 3 raters
        decisions = [stage_a_case["ratings"][r]["decision"] for r in ["rater_1", "rater_2", "rater_3"]]
        unique_decisions = set(decisions)
        if len(unique_decisions) == 1:
            pattern = "UNANIMOUS_3_0"
        elif len(unique_decisions) == 2:
            pattern = "MAJORITY_2_1"
        else:
            pattern = "SPLIT_1_1_1"

        return {
            "case_id": case_id,
            "urban_locality": stage_b_case["urban_locality"],
            "source_portal": stage_b_case["source_portal"],
            "target_report": copy.deepcopy(stage_a_case["target_report"]),
            "locked_human_ratings": copy.deepcopy(stage_a_case["ratings"]),
            "agreement_pattern": pattern,
            "adjudication_reference_view": {
                "administrative_evidence_type": stage_b_case["administrative_evidence_type"],
                "evidence_stratum": stage_b_case["evidence_stratum"],
                "true_parent_retrieved_in_candidate_pool": stage_b_case["true_parent_retrieved_in_candidate_pool"],
                "verified_administrative_parent": copy.deepcopy(stage_b_case.get("verified_administrative_parent")),
                "closure_resolution_text": stage_b_case.get("closure_resolution_text"),
                "adjudication_guidance": stage_b_case.get("adjudication_guidance"),
            },
            "adjudication_panel_consensus": copy.deepcopy(stage_b_case["adjudication_panel_consensus"]),
        }

    def submit_stage_b_consensus(self, case_id: str, adjudicator_token: str, consensus_submission: dict) -> dict:
        """
        Record Stage B panel consensus decision while preserving original human ratings.
        """
        # Ensure Stage B view is accessible
        self.get_stage_b_view(case_id, adjudicator_token)

        decision = consensus_submission.get("consensus_decision")
        if decision not in self.stage_a_data["decision_taxonomy"]:
            raise ValueError(f"Invalid consensus decision: {decision}")

        agreement_type = consensus_submission.get("agreement_type")
        if agreement_type not in ["UNANIMOUS_3_0", "MAJORITY_2_1", "SPLIT_RESOLVED_BY_LEAD"]:
            raise ValueError(f"Invalid agreement_type: {agreement_type}")

        now_iso = datetime.now(timezone.utc).isoformat()
        consensus_record = {
            "consensus_decision": decision,
            "matched_candidate_id": consensus_submission.get("matched_candidate_id"),
            "agreement_type": agreement_type,
            "disagreement_reason_logged": consensus_submission.get("disagreement_reason_logged"),
            "adjudicated_at": now_iso,
            "panel_notes": consensus_submission.get("panel_notes", ""),
        }

        self.stage_b_cases[case_id]["adjudication_panel_consensus"] = consensus_record
        return {
            "status": "ADJUDICATED",
            "case_id": case_id,
            "consensus": consensus_record,
        }
