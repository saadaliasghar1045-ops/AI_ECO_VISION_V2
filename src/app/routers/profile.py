
from fastapi import APIRouter, Depends, HTTPException

from app.core.auth import get_authenticated_supabase
from app.schemas.profile import ProfileResponse, ProfileUpdate


router = APIRouter(
    prefix="/profile",
    tags=["Profile"]
)



PROFILE_FIELDS = (
    "id, username, full_name, avatar_path, "
    "bio, created_at, updated_at"
)


@router.get("/me", response_model=ProfileResponse)
async def get_my_profile(
    auth=Depends(get_authenticated_supabase)
):
    user, supabase = auth

    response = await (
        supabase.table("profiles")
        .select(PROFILE_FIELDS)
        .eq("id", str(user.id))
        .limit(1)
        .execute()
    )

    if not response.data:
        raise HTTPException(
            status_code=404,
            detail="Profile not found"
        )

    return response.data[0]


@router.patch("/me", response_model=ProfileResponse)
async def update_my_profile(
    profile_data: ProfileUpdate,
    auth=Depends(get_authenticated_supabase)
):
    user, supabase = auth

    update_data = profile_data.model_dump(
        exclude_unset=True
    )

    try:
        response = await (
            supabase.table("profiles")
            .update(update_data)
            .eq("id", str(user.id))
            .execute()
        )

    except Exception as error:
        if getattr(error, "code", None) == "23505":
            raise HTTPException(
                status_code=409,
                detail="This username is already taken"
            )

        raise HTTPException(
            status_code=500,
            detail="Could not update profile"
        )

    if not response.data:
        raise HTTPException(
            status_code=404,
            detail="Profile not found"
        )

    return response.data[0]
