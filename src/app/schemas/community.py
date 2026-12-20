
from datetime import datetime
from uuid import UUID

from pydantic import BaseModel


class EcoChallengeResponse(BaseModel):
    id: UUID
    title: str
    description: str
    category: str
    difficulty: str
    points: int
    badge_name: str | None = None
    badge_code: str | None = None
    is_active: bool
    created_at: datetime


class UserChallengeResponse(BaseModel):
    id: UUID
    user_id: UUID
    challenge_id: UUID
    status: str
    points_earned: int
    started_at: datetime
    completed_at: datetime | None = None


class ChallengeCompletionResponse(BaseModel):
    completed: bool
    message: str



class EcoLeaderboardEntry(BaseModel):
    user_id: UUID
    username: str | None = None
    avatar_path: str | None = None
    total_points: int
    challenges_completed: int
    badges_earned: int
    updated_at: datetime



class UserEcoStatsResponse(BaseModel):
    user_id: UUID
    total_points: int
    challenges_completed: int
    badges_earned: int
    updated_at: datetime | None = None

