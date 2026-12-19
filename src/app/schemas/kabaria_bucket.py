
from datetime import datetime
from decimal import Decimal
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field, model_validator


BucketUnit = Literal["kg", "g", "piece"]


class BucketItemCreate(BaseModel):
    waste_report_id: UUID

    # Index of the detected object in the original report
    object_index: int = Field(ge=0)

    quantity: Decimal = Field(default=Decimal("1"), gt=0)

    unit: BucketUnit = "piece"

    estimated_unit_price: Decimal | None = Field(
        default=None,
        ge=0
    )


class BucketItemUpdate(BaseModel):
    quantity: Decimal | None = Field(default=None, gt=0)

    unit: BucketUnit | None = None

    estimated_unit_price: Decimal | None = Field(
        default=None,
        ge=0
    )

    @model_validator(mode="after")
    def check_not_empty(self):
        if not self.model_fields_set:
            raise ValueError("Provide at least one field to update")

        return self


class BucketItemResponse(BaseModel):
    id: UUID
    user_id: UUID
    waste_report_id: UUID

    object_name: str
    material: str

    quantity: Decimal
    unit: str

    estimated_unit_price: Decimal | None = None
    estimated_total: Decimal | None = None

    created_at: datetime


class BucketResponse(BaseModel):
    items: list[BucketItemResponse]

    total_items: int

    total_estimated_value: Decimal

    unpriced_items: int
