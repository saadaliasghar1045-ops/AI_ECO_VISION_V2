
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from app.core.auth import get_authenticated_supabase

from app.schemas.community import (
    EcoChallengeResponse,
    UserChallengeResponse,
    EcoLeaderboardEntry,
    UserEcoStatsResponse,
)


router = APIRouter(
    prefix="/community",
    tags=["Community"]
)


# ============================================
# REQUEST SCHEMAS
# ============================================

class ChallengeAnswer(BaseModel):
    question_id: UUID
    selected_option: int = Field(ge=0)


class ChallengeSubmission(BaseModel):
    answers: list[ChallengeAnswer]


# ============================================
# 1. GET ACTIVE CHALLENGES
# ============================================

@router.get(
    "/challenges",
    response_model=list[EcoChallengeResponse]
)
async def get_eco_challenges(
    auth=Depends(get_authenticated_supabase)
):
    user, supabase = auth

    try:
        response = await (
            supabase.table("eco_challenges")
            .select("*")
            .eq("is_active", True)
            .order("created_at", desc=True)
            .execute()
        )

        return response.data

    except Exception as error:
        print("GET CHALLENGES ERROR:", repr(error))

        raise HTTPException(
            status_code=500,
            detail="Could not retrieve eco challenges"
        )


# ============================================
# 2. GET CURRENT USER CHALLENGE PROGRESS
# ============================================

@router.get(
    "/challenges/me",
    response_model=list[UserChallengeResponse]
)
async def get_my_challenges(
    auth=Depends(get_authenticated_supabase)
):
    user, supabase = auth

    try:
        response = await (
            supabase.table("user_challenges")
            .select("*")
            .eq("user_id", str(user.id))
            .order("started_at", desc=True)
            .execute()
        )

        return response.data

    except Exception as error:
        print("USER CHALLENGES ERROR:", repr(error))

        raise HTTPException(
            status_code=500,
            detail="Could not retrieve your challenge progress"
        )


# ============================================
# 3. START A CHALLENGE
# ============================================

@router.post("/challenges/{challenge_id}/start")
async def start_challenge(
    challenge_id: UUID,
    auth=Depends(get_authenticated_supabase)
):
    user, supabase = auth

    try:
        response = await supabase.rpc(
            "start_eco_challenge",
            {"p_challenge_id": str(challenge_id)}
        ).execute()

        return response.data

    except Exception as error:
        print("START CHALLENGE ERROR:", repr(error))

        raise HTTPException(
            status_code=400,
            detail="Unable to start challenge"
        )


# ============================================
# 4. GET CHALLENGE QUESTIONS
# ============================================

@router.get("/challenges/{challenge_id}/questions")
async def get_challenge_questions(
    challenge_id: UUID,
    auth=Depends(get_authenticated_supabase)
):
    user, supabase = auth

    try:
        response = await supabase.rpc(
            "get_eco_challenge_questions",
            {"p_challenge_id": str(challenge_id)}
        ).execute()

        return response.data

    except Exception as error:
        print("GET CHALLENGE QUESTIONS ERROR:", repr(error))

        raise HTTPException(
            status_code=400,
            detail="Unable to retrieve challenge questions"
        )


# ============================================
# 5. SUBMIT CHALLENGE ANSWERS
# ============================================

@router.post("/challenges/{challenge_id}/submit")
async def submit_challenge(
    challenge_id: UUID,
    submission: ChallengeSubmission,
    auth=Depends(get_authenticated_supabase)
):
    user, supabase = auth

    answers = [
        {
            "question_id": str(answer.question_id),
            "selected_option": answer.selected_option
        }
        for answer in submission.answers
    ]

    try:
        response = await supabase.rpc(
            "submit_eco_challenge",
            {
                "p_challenge_id": str(challenge_id),
                "p_answers": answers
            }
        ).execute()

        return response.data

    except Exception as error:
        print("SUBMIT CHALLENGE ERROR:", repr(error))

        raise HTTPException(
            status_code=400,
            detail="Unable to submit challenge answers"
        )


# ============================================
# 6. OLD COMPLETION ENDPOINT DISABLED
# ============================================

@router.post("/challenges/{challenge_id}/complete")
async def complete_challenge(
    challenge_id: UUID,
    auth=Depends(get_authenticated_supabase)
):
    raise HTTPException(
        status_code=410,
        detail="This endpoint is retired. Submit your challenge answers instead."
    )


# ============================================
# 7. GET GLOBAL LEADERBOARD
# ============================================

@router.get(
    "/leaderboard",
    response_model=list[EcoLeaderboardEntry]
)

@router.get(
    "/leaderboard",
    response_model=list[EcoLeaderboardEntry]
)
async def get_eco_leaderboard(
    limit: int = 50,
    auth=Depends(get_authenticated_supabase)
):
    user, supabase = auth

    if limit < 1 or limit > 100:
        raise HTTPException(
            status_code=400,
            detail="Leaderboard limit must be between 1 and 100"
        )

    try:
        response = await (
            supabase.table("user_eco_stats")
            .select(
                """
                user_id,
                total_points,
                challenges_completed,
                badges_earned,
                updated_at,
                profiles (
                    username,
                    avatar_path
                )
                """
            )
            .order("total_points", desc=True)
            .order("updated_at", desc=False)
            .limit(limit)
            .execute()
        )

        leaderboard = []

        for entry in response.data:
            profile = entry.get("profiles") or {}

            leaderboard.append({
                "user_id": entry["user_id"],
                "username": profile.get("username"),
                "avatar_path": profile.get("avatar_path"),
                "total_points": entry["total_points"],
                "challenges_completed": entry["challenges_completed"],
                "badges_earned": entry["badges_earned"],
                "updated_at": entry["updated_at"]
            })

        return leaderboard

    except Exception as error:
        print("LEADERBOARD ERROR:", repr(error))

        raise HTTPException(
            status_code=500,
            detail="Could not retrieve leaderboard"
        )

# ============================================
# 8. GET CURRENT USER ECO STATISTICS
# ============================================

@router.get(
    "/stats/me",
    response_model=UserEcoStatsResponse
)
async def get_my_eco_stats(
    auth=Depends(get_authenticated_supabase)
):
    user, supabase = auth

    try:
        response = await (
            supabase.table("user_eco_stats")
            .select("*")
            .eq("user_id", str(user.id))
            .limit(1)
            .execute()
        )

        if not response.data:
            return {
                "user_id": str(user.id),
                "total_points": 0,
                "challenges_completed": 0,
                "badges_earned": 0,
                "updated_at": None
            }

        return response.data[0]

    except Exception as error:
        print("USER ECO STATS ERROR:", repr(error))

        raise HTTPException(
            status_code=500,
            detail="Could not retrieve your eco statistics"
        )
