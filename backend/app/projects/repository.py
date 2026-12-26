from collections.abc import Sequence

from sqlalchemy import Row, delete, func, select, update
from sqlalchemy.orm import Session

from app.models import Project, User
from app.projects.schemas import Document

MAX_PROJECTS_PER_USER = 50


class ProjectNotFound(Exception):
    """It does not exist, or it belongs to someone else."""


class StaleRevision(Exception):
    """The project was saved since this version was loaded."""


class TooManyProjects(Exception):
    pass


class ProjectRepository:
    """The projects of one user. Every query is limited to that user."""

    def __init__(self, session: Session, owner_id: int) -> None:
        self._session = session
        self._owner_id = owner_id

    def list(self) -> Sequence[Row]:
        return self._session.execute(
            select(Project.id, Project.name, Project.updated_at)
            .where(Project.owner_id == self._owner_id)
            .order_by(Project.updated_at.desc(), Project.id.desc())
        ).all()

    def get(self, project_id: int) -> Project:
        project = self._session.scalar(select(Project).where(*self._is(project_id)))
        if project is None:
            raise ProjectNotFound
        return project

    def create(self, name: str, document: Document) -> Project:
        # Locking the user makes simultaneous requests wait, so they cannot pass the limit together.
        self._session.execute(select(User.id).where(User.id == self._owner_id).with_for_update())
        count = self._session.scalar(
            select(func.count()).select_from(Project).where(Project.owner_id == self._owner_id)
        )
        if count >= MAX_PROJECTS_PER_USER:
            raise TooManyProjects
        project = Project(owner_id=self._owner_id, name=name, document=document.model_dump())
        self._session.add(project)
        self._session.commit()
        return project

    def save(self, project_id: int, name: str, document: Document, revision: int) -> Project:
        # The check and the update are one statement, so of two simultaneous saves only one wins.
        project = self._session.scalar(
            update(Project)
            .where(*self._is(project_id), Project.revision == revision)
            .values(
                name=name,
                document=document.model_dump(),
                revision=Project.revision + 1,
                updated_at=func.now(),
            )
            .returning(Project)
        )
        if project is None:
            self.get(project_id)  # raises if there is no such project
            raise StaleRevision
        self._session.commit()
        return project

    def delete(self, project_id: int) -> None:
        deleted = self._session.scalar(
            delete(Project).where(*self._is(project_id)).returning(Project.id)
        )
        if deleted is None:
            raise ProjectNotFound
        self._session.commit()

    def _is(self, project_id: int):
        return Project.id == project_id, Project.owner_id == self._owner_id
