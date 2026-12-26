import json
from datetime import UTC, datetime

import pytest
from sqlalchemy import update
from sqlalchemy.orm import Session


def track(instrument="kick", name="Kick", pattern="x---x---x---x---", **overrides):
    steps = [step == "x" for step in pattern]
    return {
        "id": instrument,
        "name": name,
        "instrument": instrument,
        "volume": -6,
        "muted": False,
        "steps": steps,
    } | overrides


def document(**overrides):
    """The beat a new project starts with, from createProject in the frontend."""
    return {
        "schemaVersion": 1,
        "tempo": 120,
        "tracks": [
            track(),
            track("snare", "Snare", "----x-------x---"),
            track("hihat", "Hi-hat", "--x---x---x---x-"),
            track("clap", "Clap", "---------------x"),
        ],
    } | overrides


def without(data, field):
    return {key: value for key, value in data.items() if key != field}


class Api:
    """The projects API, as one signed-in user."""

    def __init__(self, client, email):
        from app.db import get_engine
        from app.models import User
        from app.security import create_access_token

        # Straight into the database: test_auth covers logging in, and hashing passwords is slow.
        with Session(get_engine()) as session:
            user = User(email=email, password_hash="unused")
            session.add(user)
            session.commit()
            token = create_access_token(user.id)
        self.headers = {
            "Authorization": f"Bearer {token}",
            "Content-Type": "application/json",  # for tests that send their own bytes
        }
        self.client = client

    def request(self, method, path="", **kwargs):
        return self.client.request(method, f"/api/projects{path}", headers=self.headers, **kwargs)

    def create(self, **overrides):
        body = {"name": "Untitled", "document": document()} | overrides
        return self.request("POST", json=body)

    def list(self):
        return self.request("GET").json()

    def open(self, project_id):
        return self.request("GET", f"/{project_id}")

    def save(self, project_id, **overrides):
        body = {"name": "Untitled", "document": document(), "revision": 1} | overrides
        return self.request("PUT", f"/{project_id}", json=body)

    def delete(self, project_id):
        return self.request("DELETE", f"/{project_id}")


@pytest.fixture
def api(client):
    return Api(client, "user@example.com")


@pytest.fixture
def other(client):
    return Api(client, "other@example.com")


def test_create_and_open(api):
    created = api.create(name="  My beat ")
    assert created.status_code == 201
    project = created.json()
    assert set(project) == {"id", "name", "document", "revision", "created_at", "updated_at"}
    assert project["name"] == "My beat"
    assert project["document"] == document()
    assert project["revision"] == 1
    assert api.open(project["id"]).json() == project


def test_save(api):
    project_id = api.create().json()["id"]
    saved = api.save(project_id, name="Faster", document=document(tempo=140))
    assert saved.status_code == 200
    assert saved.json()["revision"] == 2
    assert saved.json()["name"] == "Faster"
    assert saved.json()["document"]["tempo"] == 140
    assert api.open(project_id).json() == saved.json()
    assert api.save(project_id, revision=2).json()["revision"] == 3


def test_a_stale_save_changes_nothing(api):
    project_id = api.create().json()["id"]
    first = api.save(project_id, name="First tab").json()
    assert api.save(project_id, name="Second tab").status_code == 409
    assert api.save(project_id, name="From the future", revision=9).status_code == 409
    assert api.open(project_id).json() == first


def test_delete(api):
    project_id = api.create().json()["id"]
    deleted = api.delete(project_id)
    assert deleted.status_code == 204
    assert deleted.content == b""
    assert api.open(project_id).status_code == 404
    assert api.save(project_id).status_code == 404
    assert api.delete(project_id).status_code == 404


def test_list_has_the_last_saved_first_and_no_beats(api):
    from app.db import get_engine
    from app.models import Project

    assert api.list() == []
    ids = [api.create(name=name).json()["id"] for name in ("Old", "New", "Middle")]
    # Set by hand, because SQLite only counts whole seconds.
    with Session(get_engine()) as session:
        for project_id, day in zip(ids, (1, 3, 2), strict=True):
            saved_at = datetime(2026, 1, day, tzinfo=UTC)
            session.execute(
                update(Project).where(Project.id == project_id).values(updated_at=saved_at)
            )
        session.commit()

    projects = api.list()
    assert [project["name"] for project in projects] == ["New", "Middle", "Old"]
    assert set(projects[0]) == {"id", "name", "updated_at"}

    api.save(ids[0], name="Old")
    assert api.list()[0]["name"] == "Old"


def test_users_cannot_reach_each_others_projects(api, other):
    project = api.create().json()
    missing = other.open(999_999)
    assert missing.status_code == 404

    # The same answer as for a project that does not exist.
    for response in (
        other.open(project["id"]),
        other.save(project["id"], name="Mine now"),
        other.delete(project["id"]),
    ):
        assert response.status_code == 404
        assert response.json() == missing.json()
    assert other.list() == []
    assert api.open(project["id"]).json() == project


@pytest.mark.parametrize(
    ("method", "path"),
    [("GET", ""), ("POST", ""), ("GET", "/1"), ("PUT", "/1"), ("DELETE", "/1")],
)
def test_every_endpoint_needs_a_login(client, method, path):
    body = {"name": "Untitled", "document": document(), "revision": 1}
    response = client.request(method, f"/api/projects{path}", json=body)
    assert response.status_code == 401


def test_a_user_can_have_50_projects(api, other):
    ids = [api.create().json()["id"] for _ in range(50)]
    refused = api.create()
    assert refused.status_code == 409
    assert "50 projects" in refused.json()["detail"]
    assert other.create().status_code == 201

    api.delete(ids[0])
    assert api.create().status_code == 201


LONGEST = track("i" * 32, "🥁" * 50, "x" * 16, volume=-40)


@pytest.mark.parametrize(
    "valid",
    [
        {"name": "n" * 100},
        {"name": "Бийт 🥁"},
        {"document": document(tempo=60)},
        {"document": document(tempo=200)},
        {"document": document(tracks=[track(volume=0)])},
        {"document": document(tracks=[track(volume=-12.5)])},
        {"document": document(tracks=[track(instrument="not-invented-yet")])},
        {"document": document(tracks=[LONGEST | {"id": f"{n:032}"} for n in range(16)])},
    ],
)
def test_accepts_everything_inside_the_limits(api, valid):
    created = api.create(**valid)
    assert created.status_code == 201, created.json()
    for field, value in valid.items():
        assert created.json()[field] == value


INVALID = {
    "empty name": {"name": ""},
    "blank name": {"name": "   "},
    "long name": {"name": "n" * 101},
    "NUL in the name": {"name": "a\x00b"},
    "half a character in the name": {"name": "\ud800"},
    "no document": {"document": None},
    "unknown version": {"document": document(schemaVersion=2)},
    "version as a boolean": {"document": document(schemaVersion=True)},
    "no version": {"document": without(document(), "schemaVersion")},
    "unknown field": {"document": document(swing=0.5)},
    "half a character in a field": {"document": document() | {"\ud800": 1}},
    "slow tempo": {"document": document(tempo=59)},
    "fast tempo": {"document": document(tempo=201)},
    "fraction of a tempo": {"document": document(tempo=120.5)},
    "tempo as text": {"document": document(tempo="120")},
    "no tracks": {"document": document(tracks=[])},
    "17 tracks": {"document": document(tracks=[track(id=f"t{n}") for n in range(17)])},
    "the same track twice": {"document": document(tracks=[track(), track()])},
    "unknown track field": {"document": document(tracks=[track(pan=0)])},
    "loud": {"document": document(tracks=[track(volume=0.1)])},
    "quiet": {"document": document(tracks=[track(volume=-41)])},
    "volume that is no number": {"document": document(tracks=[track(volume=float("nan"))])},
    "infinite volume": {"document": document(tracks=[track(volume=float("-inf"))])},
    "15 steps": {"document": document(tracks=[track(steps=[True] * 15)])},
    "17 steps": {"document": document(tracks=[track(steps=[True] * 17)])},
    "steps as numbers": {"document": document(tracks=[track(steps=[1] * 16)])},
    "long track name": {"document": document(tracks=[track(name="n" * 51)])},
    "NUL in a track name": {"document": document(tracks=[track(name="a\x00b")])},
    "half a character in a track name": {"document": document(tracks=[track(name="\ud800")])},
    "long instrument": {"document": document(tracks=[track(instrument="i" * 33)])},
    "instrument with a space": {"document": document(tracks=[track(instrument="big kick")])},
}


@pytest.mark.parametrize("invalid", INVALID.values(), ids=INVALID.keys())
def test_refuses_an_invalid_project(api, invalid):
    project = api.create().json()
    # json.dumps, because the client refuses to send some of these itself.
    body = json.dumps({"name": "Untitled", "document": document(), "revision": 1} | invalid)
    field = next(iter(invalid))
    for response in (
        api.request("POST", content=body),
        api.request("PUT", f"/{project['id']}", content=body),
    ):
        assert response.status_code == 422
        assert {tuple(error["loc"][:2]) for error in response.json()["detail"]} == {("body", field)}
    assert api.open(project["id"]).json() == project
    assert len(api.list()) == 1


@pytest.mark.parametrize("project_id", ["0", "-1", "abc", str(2**31), "9" * 5000])
def test_refuses_an_impossible_id(api, project_id):
    assert api.open(project_id).status_code == 422
    assert api.save(project_id).status_code == 422
    assert api.delete(project_id).status_code == 422


def test_refuses_a_large_request(api):
    from app.main import MAX_BODY_BYTES

    def padded(size):
        body = json.dumps({"name": "Untitled", "document": document()}).encode()
        return body + b" " * (size - len(body))

    def chunks(body):
        for start in range(0, len(body), 1000):
            yield body[start : start + 1000]

    assert api.request("POST", content=padded(MAX_BODY_BYTES)).status_code == 201
    assert api.request("POST", content=padded(MAX_BODY_BYTES + 1)).status_code == 413
    # Sent in chunks, a request does not announce its size.
    assert api.request("POST", content=chunks(padded(MAX_BODY_BYTES))).status_code == 201
    assert api.request("POST", content=chunks(padded(MAX_BODY_BYTES + 1))).status_code == 413
    assert len(api.list()) == 2


def test_the_size_limit_covers_logins_too(client):
    form = {"username": "user@example.com", "password": "x" * 100_000}
    assert client.post("/auth/login", data=form).status_code == 413


def test_deleting_a_user_deletes_their_projects(api, other):
    from sqlalchemy import delete, func, select

    from app.db import get_engine
    from app.models import Project, User

    if get_engine().dialect.name == "sqlite":
        pytest.skip("SQLite ignores foreign keys by default")
    api.create()
    other.create()
    with Session(get_engine()) as session:
        session.execute(delete(User).where(User.email == "user@example.com"))
        session.commit()
        assert session.scalar(select(func.count()).select_from(Project)) == 1
