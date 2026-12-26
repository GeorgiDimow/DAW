from datetime import datetime
from typing import Annotated, Any, Self

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator

STEPS_PER_BAR = 16

# Postgres cannot store a NUL character in text, and no name needs a control character.
_PRINTABLE = r"^[^\x00-\x1f\x7f]+$"

ProjectName = Annotated[
    str, StringConstraints(strip_whitespace=True, max_length=100, pattern=_PRINTABLE)
]
TrackName = Annotated[str, StringConstraints(max_length=50, pattern=_PRINTABLE)]
ShortId = Annotated[str, StringConstraints(max_length=32, pattern=r"^[A-Za-z0-9_-]+$")]


class _Document(BaseModel):
    """Unknown fields are refused: ignoring them would silently drop part of a user's work."""

    model_config = ConfigDict(strict=True, extra="forbid", allow_inf_nan=False)


class Track(_Document):
    id: ShortId
    name: TrackName
    # Any short ID. The list of sounds belongs to the browser.
    instrument: ShortId
    volume: float = Field(ge=-40, le=0)
    muted: bool
    steps: list[bool] = Field(min_length=STEPS_PER_BAR, max_length=STEPS_PER_BAR)


class Document(_Document):
    """A project as the studio uses it. Keep in step with frontend/src/domain/project.ts."""

    # Named as in the browser, so the document is stored exactly as the studio sends it.
    # Not Literal[1], which accepts true as well.
    schemaVersion: int = Field(ge=1, le=1)
    tempo: int = Field(ge=60, le=200)
    tracks: list[Track] = Field(min_length=1, max_length=16)

    @model_validator(mode="after")
    def track_ids_are_unique(self) -> Self:
        if len({track.id for track in self.tracks}) != len(self.tracks):
            raise ValueError("Track IDs must be unique")
        return self


class ProjectCreate(BaseModel):
    name: ProjectName
    document: Document


class ProjectUpdate(ProjectCreate):
    # The revision this version was made from.
    revision: int = Field(ge=1)


class ProjectSummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    updated_at: datetime


class ProjectRead(ProjectSummary):
    # Not checked again, so a stricter rule can never make a saved project impossible to open.
    document: dict[str, Any]
    revision: int
    created_at: datetime
