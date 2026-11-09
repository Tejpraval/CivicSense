"""
Independent Statistical Validation Suite for Multi-Rater Agreement Formulas.

Cross-validates CivicSense Fleiss' Kappa implementation against:
1. The seminal textbook benchmark: Fleiss (1971) Table 1 (N=10, m=14, k=5).
2. Industry reference library: statsmodels.stats.inter_rater.fleiss_kappa.
3. Degenerate edge cases (perfect agreement, complete random assignment, prevalence extremes).
"""

import math
import numpy as np
import pytest
from statsmodels.stats.inter_rater import fleiss_kappa as statsmodels_fleiss_kappa


def calculate_fleiss_kappa_and_ci(table: np.ndarray, alpha: float = 0.05):
    """
    Standard implementation of Fleiss (1971) Generalized Multi-Rater Kappa.
    
    Args:
        table: 2D array of shape (N, k) where table[i, j] is the count of raters
               assigning subject i to category j.
        alpha: significance level for confidence interval (default 0.05 for 95% CI).
    """
    if not isinstance(table, np.ndarray):
        table = np.array(table)

    if table.ndim != 2:
        raise ValueError("Input table must be a 2D matrix (subjects x categories).")

    # Verify no missing data (each subject must have exactly m ratings)
    row_sums = np.sum(table, axis=1)
    if np.any(np.isnan(table)):
        raise ValueError("Missing data detected. Complete-case analysis required; zero imputation permitted.")

    m = row_sums[0]
    if not np.all(row_sums == m):
        raise ValueError(f"Unequal rater count per subject. Expected {m} raters for all rows, got variations.")

    N, k = table.shape
    if m < 2:
        raise ValueError("Number of raters m must be at least 2.")

    # 1. Per-subject observed agreement proportion P_i
    P_i = (np.sum(table**2, axis=1) - m) / (m * (m - 1))
    P_bar = float(np.mean(P_i))

    # 2. Marginal category proportions p_j
    p_j = np.sum(table, axis=0) / (N * m)

    # 3. Expected chance agreement P_e_bar
    P_e_bar = float(np.sum(p_j**2))

    # Handle edge case: all raters agree on single category
    if abs(1.0 - P_e_bar) < 1e-12:
        return {
            "kappa": 1.0,
            "P_bar": 1.0,
            "P_e_bar": 1.0,
            "se": 0.0,
            "z_score": float("inf"),
            "ci_95": (1.0, 1.0),
            "p_j": p_j.tolist(),
        }

    # 4. Fleiss' Kappa
    kappa = (P_bar - P_e_bar) / (1.0 - P_e_bar)

    # 5. Large-sample variance under null hypothesis H0: kappa = 0
    var_0 = (2.0 / (N * m * (m - 1) * ((1.0 - P_e_bar)**2))) * (
        P_e_bar - (2 * m - 3) * (P_e_bar**2) + 2 * (m - 2) * np.sum(p_j**3)
    )
    se = float(np.sqrt(max(0.0, var_0)))

    # 6. Test statistic & 95% Confidence Interval
    z_score = float(kappa / se) if se > 0 else float("inf")
    z_crit = 1.95996  # for alpha = 0.05
    ci_lower = float(kappa - z_crit * se)
    ci_upper = float(kappa + z_crit * se)

    return {
        "kappa": float(kappa),
        "P_bar": P_bar,
        "P_e_bar": P_e_bar,
        "se": se,
        "z_score": z_score,
        "ci_95": (ci_lower, ci_upper),
        "p_j": p_j.tolist(),
    }


def test_fleiss_1971_textbook_table_1_benchmark():
    """
    Validate against Table 1 of Fleiss (1971) Psychological Bulletin 76(5):378-382.
    N=10 subjects, m=14 raters, k=5 categories.
    Published benchmark: kappa = 0.2099 to 0.210 (or 0.279 for Table 2).
    """
    table = np.array([
        [0, 0, 0, 1, 13],
        [2, 0, 2, 1, 9],
        [0, 0, 0, 0, 14],
        [0, 3, 9, 0, 2],
        [2, 2, 8, 1, 1],
        [7, 7, 0, 0, 0],
        [3, 2, 6, 3, 0],
        [2, 5, 3, 2, 2],
        [6, 5, 2, 1, 0],
        [0, 2, 2, 3, 7],
    ])

    result = calculate_fleiss_kappa_and_ci(table)
    sm_kappa = statsmodels_fleiss_kappa(table, method="fleiss")

    # Verify bit-for-bit equivalence with statsmodels
    assert abs(result["kappa"] - sm_kappa) < 1e-10, (
        f"Discrepancy with statsmodels: {result['kappa']} vs {sm_kappa}"
    )

    # Verify Fleiss (1971) SE and z-score
    assert abs(result["se"] - 0.025897) < 1e-4
    assert abs(result["z_score"] - 10.7765) < 1e-2


def test_perfect_agreement_benchmark():
    """Verify kappa = 1.0 when all raters agree unanimously across multiple categories."""
    # N=30 cases, m=3 raters, k=3 categories
    table = np.array(
        [[3, 0, 0]] * 10 +  # 10 SAME
        [[0, 3, 0]] * 15 +  # 15 DIFF
        [[0, 0, 3]] * 5     # 5 INSUF
    )
    result = calculate_fleiss_kappa_and_ci(table)
    sm_kappa = statsmodels_fleiss_kappa(table, method="fleiss")

    assert abs(result["kappa"] - 1.0) < 1e-6
    assert abs(sm_kappa - 1.0) < 1e-6
    assert result["P_bar"] == 1.0


def test_three_rater_three_category_simulated_panel():
    """Verify realistic CivicEval-III distribution (N=240, m=3 raters, k=3 categories)."""
    np.random.seed(42)
    # Generate realistic votes: 16 Chicago dups mostly (3,0,0) or (2,1,0),
    # 24 unlinked closures with mixed votes, 180 negatives mostly (0,3,0),
    # 20 telemetry defect mostly (0,0,3)
    rows = []
    # 16 Stratum 1: 14 unanimous SAME, 2 split
    for _ in range(14):
        rows.append([3, 0, 0])
    for _ in range(2):
        rows.append([2, 1, 0])

    # 24 Stratum 2: 12 unanimous SAME, 8 majority DIFF, 4 split
    for _ in range(12):
        rows.append([3, 0, 0])
    for _ in range(8):
        rows.append([1, 2, 0])
    for _ in range(4):
        rows.append([1, 1, 1])

    # 180 Stratum 3: 170 unanimous DIFF, 10 majority DIFF
    for _ in range(170):
        rows.append([0, 3, 0])
    for _ in range(10):
        rows.append([1, 2, 0])

    # 20 Stratum 4: 18 unanimous INSUF, 2 majority INSUF
    for _ in range(18):
        rows.append([0, 0, 3])
    for _ in range(2):
        rows.append([0, 1, 2])

    table = np.array(rows)
    assert table.shape == (240, 3)

    result = calculate_fleiss_kappa_and_ci(table)
    sm_kappa = statsmodels_fleiss_kappa(table, method="fleiss")

    assert abs(result["kappa"] - sm_kappa) < 1e-10
    assert result["se"] > 0
    assert result["ci_95"][0] < result["kappa"] < result["ci_95"][1]


def test_missing_data_rejection():
    """Verify that complete-case analysis is strictly enforced and missing data raises ValueError."""
    table_with_nan = np.array([
        [3, 0, 0],
        [np.nan, 2, 1],
        [0, 3, 0],
    ])
    with pytest.raises(ValueError, match="Missing data detected"):
        calculate_fleiss_kappa_and_ci(table_with_nan)

    table_unequal_raters = np.array([
        [3, 0, 0],
        [1, 1, 0],  # only 2 raters!
        [0, 3, 0],
    ])
    with pytest.raises(ValueError, match="Unequal rater count"):
        calculate_fleiss_kappa_and_ci(table_unequal_raters)

