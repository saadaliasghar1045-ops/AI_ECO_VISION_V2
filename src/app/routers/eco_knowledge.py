
import os

from uuid import UUID
from pathlib import Path
from dotenv import load_dotenv
from fastapi import APIRouter, Depends, HTTPException, Query
from supabase import acreate_client

from app.core.auth import get_authenticated_supabase
from app.core.supabase import SUPABASE_URL

from app.schemas.eco_knowledge import (
    KnowledgeCreate,
    KnowledgeUpdate,
    KnowledgeResponse,
)


BASE_DIR = Path(__file__).resolve().parents[3]
ENV_FILE = BASE_DIR / ".env"

load_dotenv(dotenv_path=ENV_FILE, override=True)

router = APIRouter(
    prefix="/community/knowledge",
    tags=["Eco Knowledge"],
)


KNOWLEDGE_FIELDS = (
    "id, title, description, category, content, "
    "image_url, read_time, is_published, "
    "created_at, updated_at"
)


# =========================================
# ADMIN AUTHENTICATION
# =========================================

async def get_knowledge_admin(
    auth=Depends(get_authenticated_supabase),
):
    user, _ = auth

    admin_ids = {
        value.strip()
        for value in os.getenv(
            "ECO_KNOWLEDGE_ADMIN_IDS", ""
        ).split(",")
        if value.strip()
    }

    if not admin_ids:
        raise HTTPException(
            status_code=403,
            detail="Eco Knowledge admin access is not configured",
        )

    if str(user.id) not in admin_ids:
        raise HTTPException(
            status_code=403,
            detail="Admin access required",
        )

    service_role_key = os.getenv(
        "SUPABASE_SERVICE_ROLE_KEY"
    )

    if not service_role_key:
        raise HTTPException(
            status_code=500,
            detail="Supabase service role key is not configured",
        )

    admin_supabase = await acreate_client(
        SUPABASE_URL,
        service_role_key,
    )

    return user, admin_supabase


# =========================================
# PUBLIC ENDPOINTS
# =========================================

@router.get(
    "/",
    response_model=list[KnowledgeResponse],
)
async def get_knowledge(
    category: str | None = Query(default=None),
    auth=Depends(get_authenticated_supabase),
):
    _, supabase = auth

    query = (
        supabase.table("eco_knowledge")
        .select(KNOWLEDGE_FIELDS)
        .eq("is_published", True)
        .order("created_at", desc=True)
    )

    if category:
        query = query.eq("category", category)

    response = await query.execute()

    return response.data or []




# =========================================
# ADMIN ENDPOINTS
# =========================================

@router.get(
    "/admin",
    response_model=list[KnowledgeResponse],
)
async def admin_get_all_knowledge(
    auth=Depends(get_knowledge_admin),
):
    _, supabase = auth

    response = await (
        supabase.table("eco_knowledge")
        .select(KNOWLEDGE_FIELDS)
        .order("created_at", desc=True)
        .execute()
    )

    return response.data or []


@router.get(
    "/admin/{lesson_id}",
    response_model=KnowledgeResponse,
)
async def admin_get_knowledge_lesson(
    lesson_id: UUID,
    auth=Depends(get_knowledge_admin),
):
    _, supabase = auth

    response = await (
        supabase.table("eco_knowledge")
        .select(KNOWLEDGE_FIELDS)
        .eq("id", str(lesson_id))
        .limit(1)
        .execute()
    )

    if not response.data:
        raise HTTPException(
            status_code=404,
            detail="Lesson not found",
        )

    return response.data[0]


@router.post(
    "/admin",
    response_model=KnowledgeResponse,
    status_code=201,
)
async def create_knowledge(
    lesson: KnowledgeCreate,
    auth=Depends(get_knowledge_admin),
):
    _, supabase = auth

    lesson_data = lesson.model_dump(mode="json")

    response = await (
        supabase.table("eco_knowledge")
        .insert(lesson_data)
        .select(KNOWLEDGE_FIELDS)
        .execute()
    )

    if not response.data:
        raise HTTPException(
            status_code=500,
            detail="Could not create lesson",
        )

    return response.data[0]


@router.patch(
    "/admin/{lesson_id}",
    response_model=KnowledgeResponse,
)
async def update_knowledge(
    lesson_id: UUID,
    lesson: KnowledgeUpdate,
    auth=Depends(get_knowledge_admin),
):
    _, supabase = auth

    update_data = lesson.model_dump(
        exclude_unset=True,
        mode="json",
    )

    response = await (
        supabase.table("eco_knowledge")
        .update(update_data)
        .eq("id", str(lesson_id))
        .select(KNOWLEDGE_FIELDS)
        .execute()
    )

    if not response.data:
        raise HTTPException(
            status_code=404,
            detail="Lesson not found",
        )

    return response.data[0]


@router.delete("/admin/{lesson_id}")
async def delete_knowledge(
    lesson_id: UUID,
    auth=Depends(get_knowledge_admin),
):
    _, supabase = auth

    response = await (
        supabase.table("eco_knowledge")
        .delete()
        .eq("id", str(lesson_id))
        .select("id")
        .execute()
    )

    if not response.data:
        raise HTTPException(
            status_code=404,
            detail="Lesson not found",
        )

    return {
        "message": "Lesson deleted successfully"
    }


@router.get(
    "/{lesson_id}",
    response_model=KnowledgeResponse,
)
async def get_knowledge_lesson(
    lesson_id: UUID,
    auth=Depends(get_authenticated_supabase),
):
    _, supabase = auth

    response = await (
        supabase.table("eco_knowledge")
        .select(KNOWLEDGE_FIELDS)
        .eq("id", str(lesson_id))
        .eq("is_published", True)
        .limit(1)
        .execute()
    )

    if not response.data:
        raise HTTPException(
            status_code=404,
            detail="Published lesson not found",
        )

    return response.data[0]
