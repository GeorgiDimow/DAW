from collections.abc import Iterator
from functools import lru_cache

from sqlalchemy import Engine, create_engine
from sqlalchemy.orm import DeclarativeBase, Session

from app.config import get_settings


class Base(DeclarativeBase):
    pass


@lru_cache
def get_engine() -> Engine:
    return create_engine(get_settings().database_url, pool_pre_ping=True)


def get_session() -> Iterator[Session]:
    # By default the next read after a commit fetches the row again. After saving a project, that
    # could return the revision of a newer save, and with it the means to overwrite that save.
    with Session(get_engine(), expire_on_commit=False) as session:
        yield session
