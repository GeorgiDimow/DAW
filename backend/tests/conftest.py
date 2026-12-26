import os
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import delete
from sqlalchemy.orm import Session

BACKEND_DIR = Path(__file__).resolve().parents[1]


@pytest.fixture(scope="session")
def database(tmp_path_factory):
    """Migrate a throwaway database.

    Uses SQLite unless TEST_DATABASE_URL is set (CI points it at Postgres).
    The tables are DROPPED afterwards, so never point it at data you care about.
    """
    sqlite_url = f"sqlite:///{tmp_path_factory.mktemp('db') / 'test.db'}"
    with pytest.MonkeyPatch.context() as env:
        env.setenv("DATABASE_URL", os.environ.get("TEST_DATABASE_URL", sqlite_url))
        env.setenv("JWT_SECRET", "test-only-secret-that-is-at-least-32-chars")
        config = Config(BACKEND_DIR / "alembic.ini")
        command.upgrade(config, "head")
        yield
        command.downgrade(config, "base")


@pytest.fixture
def client(database):
    from app.db import get_engine
    from app.main import app
    from app.models import Project, User

    with TestClient(app) as test_client:
        yield test_client
    with Session(get_engine()) as session:
        session.execute(delete(Project))
        session.execute(delete(User))
        session.commit()
