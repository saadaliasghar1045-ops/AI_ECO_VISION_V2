import uuid

from fastapi import (
    APIRouter,
    Depends,
    HTTPException,
    Form,
    File,
    UploadFile,
)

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


async def add_avatar_url(profile: dict, supabase) -> dict:
    avatar_path = profile.get("avatar_path")

    profile["avatar_url"] = (
        await supabase.storage.from_(AVATAR_BUCKET).get_public_url(
            avatar_path
        )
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
        raise HTTPException(
            status_code=404,
            detail="Profile not found"
        )

    return await add_avatar_url(response.data, supabase)


@router.patch("/profile/me", response_model=ProfileResponse)
async def update_my_profile(
    username: str | None = Form(default=None),
    full_name: str | None = Form(default=None),
    bio: str | None = Form(default=None),
    diy_preferences: str | None = Form(default=None),
    avatar: UploadFile | None = File(default=None),
    auth=Depends(get_authenticated_supabase),
):
    user, supabase = auth

    profile_fields = {
        "username": username,
        "full_name": full_name,
        "bio": bio,
        "diy_preferences": diy_preferences,
    }

    profile_fields = {
        key: value
        for key, value in profile_fields.items()
        if value is not None
    }

    update_data = {}

    if profile_fields:
        try:
            validated = ProfileUpdate.model_validate(profile_fields)
            update_data = validated.model_dump(exclude_unset=True)
        except Exception as error:
            raise HTTPException(
                status_code=422,
                detail=str(error)
            )

    old_avatar_path = None
    new_avatar_path = None

    if avatar:
        extension = ALLOWED_TYPES.get(avatar.content_type)

        if not extension:
            raise HTTPException(
                status_code=400,
                detail="Only JPEG, PNG, and WEBP images are allowed"
            )

        image_bytes = await avatar.read()

        if len(image_bytes) > MAX_AVATAR_SIZE:
            raise HTTPException(
                status_code=400,
                detail="Image must be 5MB or smaller"
            )

        current = (
            await supabase.table("profiles")
            .select("avatar_path")
            .eq("id", user.id)
            .single()
            .execute()
        )

        old_avatar_path = current.data.get("avatar_path")

        new_avatar_path = f"{user.id}/{uuid.uuid4()}{extension}"

        try:
            await supabase.storage.from_(AVATAR_BUCKET).upload(
                new_avatar_path,
                image_bytes,
                {"content-type": avatar.content_type},
            )
        except Exception:
            raise HTTPException(
                status_code=500,
                detail="Could not upload profile picture"
            )

        update_data["avatar_path"] = new_avatar_path

    if not update_data:
        raise HTTPException(
            status_code=400,
            detail="No profile information provided"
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
            raise HTTPException(
                status_code=404,
                detail="Profile not found"
            )

    except Exception as error:
        if new_avatar_path:
            await supabase.storage.from_(AVATAR_BUCKET).remove(
                [new_avatar_path]
            )

        if getattr(error, "code", None) == "23505":
            raise HTTPException(
                status_code=409,
                detail="Username is already taken"
            )

        if isinstance(error, HTTPException):
            raise error

        raise HTTPException(
            status_code=500,
            detail="Could not update profile"
        )

    if new_avatar_path and old_avatar_path:
        await supabase.storage.from_(AVATAR_BUCKET).remove(
            [old_avatar_path]
        )

    return await add_avatar_url(response.data[0], supabase)