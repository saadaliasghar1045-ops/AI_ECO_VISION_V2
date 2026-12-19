
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field


class DIYSuggestion(BaseModel):
    title: str
    description: str
    materials_needed: list[str] = Field(default_factory=list)
    tools_needed: list[str] = Field(default_factory=list)
    difficulty: Literal["Beginner", "Intermediate", "Advanced"]
    steps: list[str] = Field(default_factory=list)


class WasteReportCreate(BaseModel):
    image_path: str | None = None
    detected_objects: list[dict] = Field(default_factory=list)
    material_types: list[str] = Field(default_factory=list)
    disposal_guidance: str | None = None
    diy_suggestion: DIYSuggestion | None = None
    provider_used: Literal["gemini", "groq"] | None = None


class WasteReportResponse(BaseModel):
    id: str
    user_id: str
    image_path: str | None = None
    detected_objects: list[dict]
    material_types: list[str]
    disposal_guidance: str | None = None
    diy_suggestion: DIYSuggestion | None = None
    provider_used: str | None = None
    created_at: datetime
