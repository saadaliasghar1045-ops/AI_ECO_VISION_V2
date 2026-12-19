from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field, model_validator


class ProfileResponse(BaseModel):
    id: str
    username: str | None = None
    full_name: str | None = None
    avatar_path: str | None = None
    avatar_url: str | None = None
    bio: str | None = None
    diy_preferences: str | None = None
    created_at: datetime
    updated_at: datetime


class ProfileUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    username: str | None = Field(
        default=None,
        min_length=3,
        max_length=30
    )

    full_name: str | None = Field(
        default=None,
        max_length=100
    )

    bio: str | None = Field(
        default=None,
        max_length=250
    )

    diy_preferences: str | None = Field(
        default=None,
        max_length=1000
    )

    @model_validator(mode="after")
    def check_not_empty(self):
        if not self.model_fields_set:
            raise ValueError("Provide at least one field to update")

        return self