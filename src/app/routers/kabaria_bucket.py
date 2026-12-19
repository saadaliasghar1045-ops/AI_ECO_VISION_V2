
from decimal import Decimal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException

from app.core.auth import get_authenticated_supabase

from app.schemas.kabaria_bucket import (
    BucketItemCreate,
    BucketItemUpdate,
    BucketItemResponse,
    BucketResponse,
)


router = APIRouter(
    prefix="/bucket",
    tags=["Kabaria Bucket"]
)


BUCKET_FIELDS = """
id,
user_id,
waste_report_id,
object_name,
material,
quantity,
unit,
estimated_unit_price,
created_at
"""


def format_bucket_item(item: dict) -> dict:
    quantity = Decimal(str(item["quantity"]))

    price = item.get("estimated_unit_price")

    estimated_total = None

    if price is not None:
        estimated_total = quantity * Decimal(str(price))

    return {
        **item,
        "estimated_total": estimated_total
    }


# --------------------------------------------------
# ADD ITEM
# --------------------------------------------------

@router.post("/", response_model=BucketItemResponse)
async def add_bucket_item(
    payload: BucketItemCreate,
    auth=Depends(get_authenticated_supabase)
):
    user, supabase = auth

    report_response = await (
        supabase.table("waste_reports")
        .select("id, detected_objects")
        .eq("id", str(payload.waste_report_id))
        .eq("user_id", user.id)
        .limit(1)
        .execute()
    )

    if not report_response.data:
        raise HTTPException(
            status_code=404,
            detail="Waste report not found"
        )

    report = report_response.data[0]

    detected_objects = report.get("detected_objects") or []

    if payload.object_index >= len(detected_objects):
        raise HTTPException(
            status_code=400,
            detail="Invalid detected object index"
        )

    detected_object = detected_objects[payload.object_index]

    object_name = detected_object.get("object_name")
    material = detected_object.get("material")

    if not object_name or not material:
        raise HTTPException(
            status_code=400,
            detail="Detected object has incomplete information"
        )

    new_item = {
        "user_id": user.id,
        "waste_report_id": str(payload.waste_report_id),
        "object_name": object_name,
        "material": material,
        "quantity": str(payload.quantity),
        "unit": payload.unit,
        "estimated_unit_price": (
            str(payload.estimated_unit_price)
            if payload.estimated_unit_price is not None
            else None
        )
    }

    response = await (
        supabase.table("kabaria_bucket_items")
        .insert(new_item)
        .select(BUCKET_FIELDS)
        .execute()
    )

    if not response.data:
        raise HTTPException(
            status_code=500,
            detail="Could not add item to bucket"
        )

    return format_bucket_item(response.data[0])


# --------------------------------------------------
# GET ALL ITEMS
# --------------------------------------------------

@router.get("/", response_model=BucketResponse)
async def get_bucket_items(
    auth=Depends(get_authenticated_supabase)
):
    user, supabase = auth

    response = await (
        supabase.table("kabaria_bucket_items")
        .select(BUCKET_FIELDS)
        .eq("user_id", user.id)
        .order("created_at", desc=True)
        .execute()
    )

    items = [
        format_bucket_item(item)
        for item in (response.data or [])
    ]

    total_value = sum(
        (
            item["estimated_total"]
            for item in items
            if item["estimated_total"] is not None
        ),
        Decimal("0")
    )

    unpriced_items = sum(
        1 for item in items
        if item["estimated_total"] is None
    )

    return {
        "items": items,
        "total_items": len(items),
        "total_estimated_value": total_value,
        "unpriced_items": unpriced_items
    }


# --------------------------------------------------
# UPDATE ITEM
# --------------------------------------------------

@router.patch("/{item_id}", response_model=BucketItemResponse)
async def update_bucket_item(
    item_id: UUID,
    payload: BucketItemUpdate,
    auth=Depends(get_authenticated_supabase)
):
    user, supabase = auth

    update_data = payload.model_dump(exclude_unset=True)

    if not update_data:
        raise HTTPException(
            status_code=400,
            detail="Provide at least one field to update"
        )

    if "quantity" in update_data:
        quantity = update_data["quantity"]

        if quantity is None:
            raise HTTPException(
                status_code=400,
                detail="Quantity cannot be null"
            )

        update_data["quantity"] = str(quantity)

    if "unit" in update_data and update_data["unit"] is None:
        raise HTTPException(
            status_code=400,
            detail="Unit cannot be null"
        )

    if "estimated_unit_price" in update_data:
        price = update_data["estimated_unit_price"]

        update_data["estimated_unit_price"] = (
            str(price) if price is not None else None
        )

    response = await (
        supabase.table("kabaria_bucket_items")
        .update(update_data)
        .eq("id", str(item_id))
        .eq("user_id", user.id)
        .select(BUCKET_FIELDS)
        .execute()
    )

    if not response.data:
        raise HTTPException(
            status_code=404,
            detail="Bucket item not found"
        )

    return format_bucket_item(response.data[0])


# --------------------------------------------------
# DELETE ITEM
# --------------------------------------------------

@router.delete("/{item_id}")
async def delete_bucket_item(
    item_id: UUID,
    auth=Depends(get_authenticated_supabase)
):
    user, supabase = auth

    response = await (
        supabase.table("kabaria_bucket_items")
        .delete()
        .eq("id", str(item_id))
        .eq("user_id", user.id)
        .select("id")
        .execute()
    )

    if not response.data:
        raise HTTPException(
            status_code=404,
            detail="Bucket item not found"
        )

    return {
        "message": "Bucket item deleted successfully"
    }
