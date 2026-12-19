
import uuid
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException, Request, UploadFile
from app.core.auth import get_authenticated_supabase
from app.schemas.profile import ProfileResponse, ProfileUpdate

router = APIRouter()

AVATAR_BUCKET = "profile-images"
MAX_AVATAR_SIZE = 5 * 1024 * 1024

ALLOWED_TYPES = {
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
}


def add_avatar_url(profile: dict, supabase) -> dict:
    avatar_path = profile.get("avatar_path")

    profile["avatar_url"] = (
        supabase.storage.from_(AVATAR_BUCKET).get_public_url(avatar_path)
        if avatar_path
        else None
    )

    return profile


@router.get("/profile/me", response_model=ProfileResponse)
async def get_my_profile(
    auth=Depends(get_authenticated_supabase),
):
    user, supabase = auth

    response = (
        await supabase.table("profiles")
        .select("*")
        .eq("id", user.id)
        .single()
        .execute()
    )

    if not response.data:
        raise HTTPException(status_code=404, detail="Profile not found")

    return add_avatar_url(response.data, supabase)


@router.patch("/profile/me", response_model=ProfileResponse)
async def update_my_profile(
    request: Request,
    auth=Depends(get_authenticated_supabase),
):
    user, supabase = auth

    update_data = {}
    avatar_file = None

    # Read JSON or multipart form data
    content_type = request.headers.get("content-type", "")

    if "multipart/form-data" in content_type:
        form = await request.form()

        for key, value in form.items():
            if key == "avatar" and isinstance(value, UploadFile):
                avatar_file = value
            else:
                update_data[key] = value

    else:
        update_data = await request.json()

    # Validate profile fields
    profile_fields = {
        key: value
        for key, value in update_data.items()
        if key in {"username", "full_name", "bio"}
    }

    if profile_fields:
        try:
            validated = ProfileUpdate.model_validate(profile_fields)
            update_data = validated.model_dump(exclude_unset=True)
        except Exception as error:
            raise HTTPException(status_code=422, detail=str(error))

    else:
        update_data = {}

    # Get current avatar path if replacing the picture
    old_avatar_path = None

    if avatar_file:
        current = (
            await supabase.table("profiles")
            .select("avatar_path")
            .eq("id", user.id)
            .single()
            .execute()
        )

        if not current.data:
            raise HTTPException(status_code=404, detail="Profile not found")

        old_avatar_path = current.data.get("avatar_path")

        # Validate image
        extension = ALLOWED_TYPES.get(avatar_file.content_type)

        if not extension:
            raise HTTPException(
                status_code=400,
                detail="Only JPEG, PNG, and WEBP images are allowed",
            )

        image_bytes = await avatar_file.read()

        if len(image_bytes) > MAX_AVATAR_SIZE:
            raise HTTPException(
                status_code=400,
                detail="Image must be 5MB or smaller",
            )

        # Upload new avatar
        new_avatar_path = f"{user.id}/{uuid.uuid4()}{extension}"

        await supabase.storage.from_(AVATAR_BUCKET).upload(
            new_avatar_path,
            image_bytes,
            {"content-type": avatar_file.content_type},
        )

        update_data["avatar_path"] = new_avatar_path

    if not update_data:
        raise HTTPException(
            status_code=400,
            detail="No profile information provided",
        )

    try:
        response = (
            await supabase.table("profiles")
            .update(update_data)
            .eq("id", user.id)
            .select("*")
            .execute()
        )

        if not response.data:
            raise HTTPException(status_code=404, detail="Profile not found")

    except Exception as error:
        # Remove newly uploaded image if the database update fails
        if avatar_file and "new_avatar_path" in locals():
            await supabase.storage.from_(AVATAR_BUCKET).remove(
                [new_avatar_path]
            )

        if getattr(error, "code", None) == "23505":
            raise HTTPException(
                status_code=409,
                detail="Username is already taken",
            )

        if isinstance(error, HTTPException):
            raise error

        raise HTTPException(
            status_code=500,
            detail="Could not update profile",
        )

    # Delete previous avatar after successful replacement
    if avatar_file and old_avatar_path:
        await supabase.storage.from_(AVATAR_BUCKET).remove(
            [old_avatar_path]
        )

    return add_avatar_url(response.data[0], supabase)
