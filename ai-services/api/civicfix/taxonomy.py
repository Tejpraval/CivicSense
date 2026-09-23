"""
CivicFix to CivicSense Category Taxonomy Mapping Layer

Provides deterministic bidirectional mapping between CivicFix research categories
and CivicSense production categories with documented justifications.
"""

from typing import Tuple
from api.civicfix.schemas.models import TaxonomyMapping, CivicFixCategory


def map_civicfix_to_civicsense(
    civicfix_category: CivicFixCategory,
    issue_information: str = ""
) -> TaxonomyMapping:
    """
    Maps CivicFix category to CivicSense category with documented semantic rationale.

    Mapping Rules:
    - Water/Sewerage: Maps to 'water' for clean water supply/leakages, or 'drainage' if sewer/overflow is indicated.
    - Roads/Potholes: Direct 1:1 match to 'roads'.
    - Street Light: Direct 1:1 match to 'streetlights'.
    - Sanitation: Maps to 'garbage' (covers municipal waste, trash, cleanliness, animal carcass removal).
    - Encroachment: Direct match to Mongoose 'encroachment' (or 'footpaths' for strict 6 canonical).
    - Other: Direct match to Mongoose 'other'.
    """
    category_clean = civicfix_category.strip()
    issue_lower = issue_information.lower()

    if category_clean == "Water/Sewerage":
        drainage_indicators = ["sewer", "sewerage", "drain", "drainage", "stormwater", "overflow", "manhole"]
        if any(ind in issue_lower for ind in drainage_indicators):
            return TaxonomyMapping(
                civicfix_category=category_clean,
                civicsense_category="drainage",
                is_exact_match=False,
                mapping_rule="Water/Sewerage with sewer/drainage indicators mapped to 'drainage'."
            )
        return TaxonomyMapping(
            civicfix_category=category_clean,
            civicsense_category="water",
            is_exact_match=True,
            mapping_rule="Water/Sewerage water supply/leakage mapped to canonical 'water'."
        )

    if category_clean == "Roads/Potholes":
        return TaxonomyMapping(
            civicfix_category=category_clean,
            civicsense_category="roads",
            is_exact_match=True,
            mapping_rule="Direct 1:1 semantic match to canonical 'roads'."
        )

    if category_clean == "Street Light":
        return TaxonomyMapping(
            civicfix_category=category_clean,
            civicsense_category="streetlights",
            is_exact_match=True,
            mapping_rule="Direct 1:1 semantic match to canonical 'streetlights'."
        )

    if category_clean == "Sanitation":
        return TaxonomyMapping(
            civicfix_category=category_clean,
            civicsense_category="garbage",
            is_exact_match=False,
            mapping_rule="Sanitation (waste, cleanliness, animal carcass) mapped to canonical 'garbage'."
        )

    if category_clean == "Encroachment":
        return TaxonomyMapping(
            civicfix_category=category_clean,
            civicsense_category="encroachment",
            is_exact_match=True,
            mapping_rule="Direct match to Mongoose Report 'encroachment' category."
        )

    # Category is 'Other'
    return TaxonomyMapping(
        civicfix_category=category_clean,
        civicsense_category="other",
        is_exact_match=True,
        mapping_rule="Direct match to Mongoose Report 'other' category for unsupported or unidentifiable issues."
    )
