
from datetime import datetime
from typing import Any

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    model_validator,
)


class KnowledgeSection(BaseModel):
    model_config = ConfigDict(extra="forbid")

    heading: str = Field(min_length=1, max_length=150)
    body: str = Field(min_length=1)


class KnowledgeContent(BaseModel):
    model_config = ConfigDict(extra="forbid")

    sections: list[KnowledgeSection] = Field(default_factory=list)
    key_facts: list[str] = Field(default_factory=list)
    practical_tips: list[str] = Field(default_factory=list)


class KnowledgeCreate(BaseModel):
    model_config = ConfigDict(
        extra="forbid",
        str_strip_whitespace=True,
    )

    title: str = Field(min_length=3, max_length=150)
    description: str = Field(min_length=10)
    category: str = Field(min_length=2, max_length=50)

    content: KnowledgeContent

    image_url: str | None = Field(
        default=None,
        max_length=2048,
    )

    read_time: int = Field(default=3, ge=1, le=60)

    is_published: bool = False


class KnowledgeUpdate(BaseModel):
    model_config = ConfigDict(
        extra="forbid",
        str_strip_whitespace=True,
    )

    title: str | None = Field(
        default=None,
        min_length=3,
        max_length=150,
    )

    description: str | None = Field(
        default=None,
        min_length=10,
    )

    category: str | None = Field(
        default=None,
        min_length=2,
        max_length=50,
    )

    content: KnowledgeContent | None = None

    image_url: str | None = Field(
        default=None,
        max_length=2048,
    )

    read_time: int | None = Field(
        default=None,
        ge=1,
        le=60,
    )

    is_published: bool | None = None

    @model_validator(mode="after")
    def validate_update(self):
        if not self.model_fields_set:
            raise ValueError("Provide at least one field to update")

        for field in ("title", "description", "category", "content",
                      "read_time", "is_published"):
            if field in self.model_fields_set and getattr(self, field) is None:
                raise ValueError(f"{field} cannot be null")

        return self


class KnowledgeResponse(BaseModel):
    id: str
    title: str
    description: str
    category: str
    content: dict[str, Any]
    image_url: str | None = None
    read_time: int
    is_published: bool
    created_at: datetime
    updated_at: datetime
