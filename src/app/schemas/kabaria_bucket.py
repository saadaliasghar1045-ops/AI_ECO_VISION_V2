
from datetime import datetime
from decimal import Decimal
from typing import Any, Literal
from uuid import UUID

from pydantic import BaseModel, Field


class BucketItemCreate(BaseModel):
    waste_report_id: UUID
    object_index: int = Field(ge=0)
    quantity: Decimal = Field(default=Decimal("1"), gt=0)
    unit: Literal["kg", "g", "piece"] = "piece"
    estimated_unit_price: Decimal | None = Field(
        default=None,
        ge=0
    )


class BucketItemUpdate(BaseModel):
    quantity: Decimal | None = Field(default=None, gt=0)
    unit: Literal["kg", "g", "piece"] | None = None
    estimated_unit_price: Decimal | None = Field(
        default=None,
        ge=0
    )


class BucketItemResponse(BaseModel):
    id: UUID
    user_id: UUID
    waste_report_id: UUID
    object_index: int | None = None

    object_name: str
    material: str

    quantity: Decimal
    unit: Literal["kg", "g", "piece"]

    estimated_unit_price: Decimal | None = None
    estimated_total: Decimal | None = None

    hazard_assessment: dict[str, Any] | None = None
    chemical_composition: dict[str, Any] | None = None
    environmental_profile: dict[str, Any] | None = None

    created_at: datetime


class BucketResponse(BaseModel):
    items: list[BucketItemResponse]
    total_items: int
    total_estimated_value: Decimal
    unpriced_items: int
