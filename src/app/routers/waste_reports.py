
from fastapi import APIRouter, Depends, HTTPException

from fastapi import UploadFile, File
from uuid import uuid4
from pathlib import Path
import traceback

from app.core.auth import get_authenticated_supabase
from app.services.gemini import analyze_waste_image

from app.schemas.waste_reports import (
    WasteReportCreate,
    WasteReportResponse,
)

router = APIRouter(prefix="/reports", tags=["Waste Reports"])

REPORT_FIELDS = (
    "id, user_id, image_path, detected_objects, "
    "material_types, disposal_guidance, diy_suggestion, "
    "provider_used, created_at"
)


@router.post("/", response_model=WasteReportResponse)
async def create_report(
    report: WasteReportCreate,
    auth=Depends(get_authenticated_supabase),
):
    user, supabase = auth

    report_data = report.model_dump()
    report_data["user_id"] = str(user.id)

    response = await (
        supabase.table("waste_reports")
        .insert(report_data)
        .select(REPORT_FIELDS)
        .execute()
    )

    return response.data[0]


@router.get("/", response_model=list[WasteReportResponse])
async def get_reports(
    auth=Depends(get_authenticated_supabase),
):
    user, supabase = auth

    response = await (
        supabase.table("waste_reports")
        .select(REPORT_FIELDS)
        .eq("user_id", str(user.id))
        .order("created_at", desc=True)
        .execute()
    )

    return response.data


@router.get("/{report_id}", response_model=WasteReportResponse)
async def get_report(
    report_id: str,
    auth=Depends(get_authenticated_supabase),
):
    user, supabase = auth

    response = await (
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
async def delete_report(
    report_id: str,
    auth=Depends(get_authenticated_supabase),
):
    user, supabase = auth

    # 1. Retrieve the report and its image path
    response = await (
        supabase.table("waste_reports")
        .select("id, image_path")
        .eq("id", report_id)
        .eq("user_id", str(user.id))
        .limit(1)
        .execute()
    )

    if not response.data:
        raise HTTPException(
            status_code=404,
            detail="Report not found"
        )

    report = response.data[0]
    image_path = report.get("image_path")

    # 2. Delete the database record
    try:
        await (
            supabase.table("waste_reports")
            .delete()
            .eq("id", report_id)
            .eq("user_id", str(user.id))
            .execute()
        )

    except Exception as error:
        print("REPORT DELETION ERROR:", repr(error))

        raise HTTPException(
            status_code=500,
            detail="Could not delete waste report"
        )

    # 3. Delete the associated image from Storage
    if image_path:
        try:
            await supabase.storage.from_("waste-images").remove(
                [image_path]
            )

        except Exception as error:
            print("STORAGE CLEANUP ERROR:", repr(error))

            return {
                "message": "Report deleted, but image cleanup failed",
                "report_id": report_id,
                "image_cleanup": "failed"
            }

    return {
        "message": "Report deleted successfully",
        "report_id": report_id,
        "image_cleanup": "successful" if image_path else "not_required"
    }

 

MAX_IMAGE_SIZE = 5 * 1024 * 1024  # 5 MB

ALLOWED_IMAGE_TYPES = {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
}


@router.post("/upload-image")
async def upload_waste_image(
    file: UploadFile = File(...),
    auth=Depends(get_authenticated_supabase),
):
    user, supabase = auth

    if file.content_type not in ALLOWED_IMAGE_TYPES:
        raise HTTPException(
            status_code=400,
            detail="Only JPEG, PNG and WEBP images are allowed"
        )

    image_data = await file.read(MAX_IMAGE_SIZE + 1)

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
        await supabase.storage.from_("waste-images").upload(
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


@router.post("/analyze", response_model=WasteReportResponse)
async def analyze_waste(
    file: UploadFile = File(...),
    auth=Depends(get_authenticated_supabase),
):
    user, supabase = auth

    if file.content_type not in ALLOWED_IMAGE_TYPES:
        raise HTTPException(
            status_code=400,
            detail="Only JPEG, PNG and WEBP images are allowed"
        )

    image_data = await file.read(MAX_IMAGE_SIZE + 1)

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
        
    profile_response = await (
        supabase.table("profiles")
        .select("diy_preferences")
        .eq("id", str(user.id))
        .limit(1)
        .execute()
    )

    user_preferences = None

    if profile_response.data:
        user_preferences = profile_response.data[0].get("diy_preferences")

    try:
        analysis = await analyze_waste_image(
            image_data=image_data,
            mime_type=file.content_type,
            user_preferences=user_preferences
        )

    except HTTPException:
        raise

    except Exception as error:
        print("GEMINI ANALYSIS ERROR:", repr(error))
        traceback.print_exc()

        raise HTTPException(
            status_code=502,
            detail="AI image analysis failed"
        ) from error

    extension = ALLOWED_IMAGE_TYPES[file.content_type]
    filename = f"{uuid4()}.{extension}"
    storage_path = f"{user.id}/{filename}"

    try:
        await supabase.storage.from_("waste-images").upload(
            path=storage_path,
            file=image_data,
            file_options={
                "content-type": file.content_type,
                "upsert": "false"
            }
        )

    except Exception as error:
        print("STORAGE UPLOAD ERROR:", repr(error))
        traceback.print_exc()

        raise HTTPException(
            status_code=500,
            detail="Image storage failed"
        )

    report_data = {
        "user_id": str(user.id),
        "image_path": storage_path,
        "detected_objects": analysis["detected_objects"],
        "material_types": analysis["material_types"],
        "disposal_guidance": analysis["disposal_guidance"],
        "diy_suggestion": analysis.get("diy_suggestion"),
        "provider_used": "gemini"
    }

    try:
        response = await (
            supabase.table("waste_reports")
            .insert(report_data)
            .select(REPORT_FIELDS)
            .execute()
        )

        if not response.data:
            raise ValueError("Database returned no report")

        return response.data[0]

    except Exception as error:
        print("DATABASE INSERT ERROR:", repr(error))
        traceback.print_exc()

        try:
            await supabase.storage.from_("waste-images").remove(
                [storage_path]
            )
        except Exception as cleanup_error:
            print("IMAGE CLEANUP ERROR:", repr(cleanup_error))

        raise HTTPException(
            status_code=500,
            detail="Could not save waste report"
        )

    



