
from fastapi import APIRouter, Depends, HTTPException

from fastapi import UploadFile, File
from uuid import uuid4
from pathlib import Path
import traceback

from app.core.auth import get_authenticated_supabase
from app.schemas.waste_reports import (
    WasteReportCreate,
    WasteReportResponse,
)

router = APIRouter(prefix="/reports", tags=["Waste Reports"])

REPORT_FIELDS = (
    "id, user_id, image_path, detected_objects, "
    "material_types, disposal_guidance, provider_used, created_at"
)


@router.post("/", response_model=WasteReportResponse)
def create_report(
    report: WasteReportCreate,
    auth=Depends(get_authenticated_supabase),
):
    user, supabase = auth

    report_data = report.model_dump()
    report_data["user_id"] = str(user.id)

    response = (
        supabase.table("waste_reports")
        .insert(report_data)
        .select(REPORT_FIELDS)
        .execute()
    )

    return response.data[0]


@router.get("/", response_model=list[WasteReportResponse])
def get_reports(
    auth=Depends(get_authenticated_supabase),
):
    user, supabase = auth

    response = (
        supabase.table("waste_reports")
        .select(REPORT_FIELDS)
        .eq("user_id", str(user.id))
        .order("created_at", desc=True)
        .execute()
    )

    return response.data


@router.get("/{report_id}", response_model=WasteReportResponse)
def get_report(
    report_id: str,
    auth=Depends(get_authenticated_supabase),
):
    user, supabase = auth

    response = (
        supabase.table("waste_reports")
        .select(REPORT_FIELDS)
        .eq("id", report_id)
        .eq("user_id", str(user.id))
        .limit(1)
        .execute()
    )

    if not response.data:
        raise HTTPException(status_code=404, detail="Report not found")

    return response.data[0]


@router.delete("/{report_id}")
def delete_report(
    report_id: str,
    auth=Depends(get_authenticated_supabase),
):
    user, supabase = auth

    response = (
        supabase.table("waste_reports")
        .delete()
        .eq("id", report_id)
        .eq("user_id", str(user.id))
        .execute()
    )

    if not response.data:
        raise HTTPException(status_code=404, detail="Report not found")

    return {"message": "Report deleted successfully"}


# image uploading handling 

MAX_IMAGE_SIZE = 5 * 1024 * 1024  # 5 MB

ALLOWED_IMAGE_TYPES = {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
}


@router.post("/upload-image")
def upload_waste_image(
    file: UploadFile = File(...),
    auth=Depends(get_authenticated_supabase),
):
    user, supabase = auth

    if file.content_type not in ALLOWED_IMAGE_TYPES:
        raise HTTPException(
            status_code=400,
            detail="Only JPEG, PNG and WEBP images are allowed"
        )

    image_data = file.file.read(MAX_IMAGE_SIZE + 1)

    if not image_data:
        raise HTTPException(
            status_code=400,
            detail="Uploaded image is empty"
        )

    if len(image_data) > MAX_IMAGE_SIZE:
        raise HTTPException(
            status_code=413,
            detail="Image must be smaller than 5 MB"
        )

    extension = ALLOWED_IMAGE_TYPES[file.content_type]
    filename = f"{uuid4()}.{extension}"
    storage_path = f"{user.id}/{filename}"

    print("Upload user ID:", user.id)
    print("Storage upload path:", storage_path)

    try:
        supabase.storage.from_("waste-images").upload(
            path=storage_path,
            file=image_data,
            file_options={
                "content-type": file.content_type,
                "upsert": "false"
            }
        )

    except Exception as error:
        print("\n========== STORAGE ERROR ==========")
        print("Error:", repr(error))
        traceback.print_exc()
        print("===================================\n")

        raise HTTPException(
            status_code=500,
            detail="Image upload failed. Check server logs."
        )

    return {
        "message": "Image uploaded successfully",
        "image_path": storage_path
    }
