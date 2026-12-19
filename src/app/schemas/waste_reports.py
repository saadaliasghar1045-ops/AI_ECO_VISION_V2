
from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field


# --------------------------------------------------
# CHEMICAL COMPOSITION
# --------------------------------------------------

class ChemicalComponent(BaseModel):
    name: str

    estimated_percentage: float | None = Field(
        default=None,
        ge=0,
        le=100
    )

    source: str | None = None


class ChemicalComposition(BaseModel):
    components: list[ChemicalComponent] = Field(
        default_factory=list
    )

    assessment_basis: Literal[
        "not_assessed",
        "material_reference",
        "laboratory_verified"
    ] = "not_assessed"

    confidence: Literal[
        "low",
        "medium",
        "high",
        "unknown"
    ] = "unknown"


# --------------------------------------------------
# HAZARD ASSESSMENT
# --------------------------------------------------

class HazardAssessment(BaseModel):
    is_potentially_hazardous: bool | None = None

    hazard_level: Literal[
        "low",
        "moderate",
        "high",
        "unknown"
    ] = "unknown"

    hazard_notes: str | None = None


# --------------------------------------------------
# ENVIRONMENTAL POLLUTANTS
# --------------------------------------------------

class EnvironmentalSubstance(BaseModel):
    name: str

    chemical_formula: str | None = None

    category: Literal[
        "greenhouse_gas",
        "air_pollutant",
        "heavy_metal",
        "hazardous_chemical",
        "microplastic",
        "particulate",
        "nutrient_pollutant",
        "other"
    ]

    relationship: Literal[
        "material_component",
        "potential_emission",
        "potential_leachate",
        "decomposition_product",
        "combustion_product",
        "other"
    ]

    environmental_effects: list[str] = Field(
        default_factory=list
    )

    release_conditions: str | None = None

    confidence: Literal[
        "low",
        "medium",
        "high",
        "unknown"
    ] = "unknown"

    evidence_basis: str | None = None


class EnvironmentalProfile(BaseModel):
    identified_substances: list[EnvironmentalSubstance] = Field(
        default_factory=list
    )

    overall_environmental_concerns: list[str] = Field(
        default_factory=list
    )

    assessment_notes: str | None = None


# --------------------------------------------------
# DETECTED OBJECT
# --------------------------------------------------

class DetectedObject(BaseModel):
    object_name: str

    material: str

    recyclable: bool | None = None

    notes: str

    hazard_assessment: HazardAssessment = Field(
        default_factory=HazardAssessment
    )

    chemical_composition: ChemicalComposition = Field(
        default_factory=ChemicalComposition
    )

    environmental_profile: EnvironmentalProfile = Field(
        default_factory=EnvironmentalProfile
    )


# --------------------------------------------------
# DIY SUGGESTION
# --------------------------------------------------

class DIYSuggestion(BaseModel):
    title: str

    description: str

    materials_needed: list[str] = Field(
        default_factory=list
    )

    tools_needed: list[str] = Field(
        default_factory=list
    )

    difficulty: Literal[
        "Beginner",
        "Intermediate",
        "Advanced"
    ]

    steps: list[str] = Field(
        default_factory=list
    )


# --------------------------------------------------
# WASTE REPORT
# --------------------------------------------------

class WasteReportCreate(BaseModel):
    image_path: str | None = None

    detected_objects: list[DetectedObject] = Field(
        default_factory=list
    )

    material_types: list[str] = Field(
        default_factory=list
    )

    disposal_guidance: str | None = None

    diy_suggestion: DIYSuggestion | None = None

    provider_used: Literal[
        "gemini",
        "groq"
    ] | None = None


class WasteReportResponse(BaseModel):
    id: UUID

    user_id: UUID

    image_path: str | None = None

    detected_objects: list[DetectedObject] = Field(
        default_factory=list
    )

    material_types: list[str] = Field(
        default_factory=list
    )

    disposal_guidance: str | None = None

    diy_suggestion: DIYSuggestion | None = None

    provider_used: str | None = None

    created_at: datetime
