from collections.abc import Sequence
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Path, status
from sqlalchemy import Row
from sqlalchemy.orm import Session

from app.auth import get_current_user
from app.db import get_session
from app.models import Project, User
from app.projects.repository import (
    MAX_PROJECTS_PER_USER,
    ProjectNotFound,
    ProjectRepository,
    StaleRevision,
    TooManyProjects,
)
from app.projects.schemas import ProjectCreate, ProjectRead, ProjectSummary, ProjectUpdate

router = APIRouter(prefix="/api/projects", tags=["projects"])

# The largest number that fits in the column. Postgres fails on a larger one.
ProjectId = Annotated[int, Path(ge=1, le=2**31 - 1)]


def get_repository(
    user: User = Depends(get_current_user), session: Session = Depends(get_session)
) -> ProjectRepository:
    return ProjectRepository(session, user.id)


def _not_found() -> HTTPException:
    return HTTPException(status.HTTP_404_NOT_FOUND, "Project not found")


@router.get("", response_model=list[ProjectSummary])
def list_projects(projects: ProjectRepository = Depends(get_repository)) -> Sequence[Row]:
    return projects.list()


@router.post("", response_model=ProjectRead, status_code=status.HTTP_201_CREATED)
def create_project(
    data: ProjectCreate, projects: ProjectRepository = Depends(get_repository)
) -> Project:
    try:
        return projects.create(data.name, data.document)
    except TooManyProjects:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            f"You can have at most {MAX_PROJECTS_PER_USER} projects. Delete one first.",
        ) from None


@router.get("/{project_id}", response_model=ProjectRead)
def get_project(
    project_id: ProjectId, projects: ProjectRepository = Depends(get_repository)
) -> Project:
    try:
        return projects.get(project_id)
    except ProjectNotFound:
        raise _not_found() from None


@router.put("/{project_id}", response_model=ProjectRead)
def save_project(
    project_id: ProjectId,
    data: ProjectUpdate,
    projects: ProjectRepository = Depends(get_repository),
) -> Project:
    try:
        return projects.save(project_id, data.name, data.document, data.revision)
    except ProjectNotFound:
        raise _not_found() from None
    except StaleRevision:
        raise HTTPException(
            status.HTTP_409_CONFLICT, "This project was saved somewhere else since you opened it."
        ) from None


@router.delete("/{project_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_project(
    project_id: ProjectId, projects: ProjectRepository = Depends(get_repository)
) -> None:
    try:
        projects.delete(project_id)
    except ProjectNotFound:
        raise _not_found() from None
