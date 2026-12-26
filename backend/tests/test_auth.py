from datetime import UTC, datetime, timedelta

import jwt
import pytest

from app.config import get_settings

CREDENTIALS = {"email": "user@example.com", "password": "correct-horse-battery"}


def register(client, **overrides):
    return client.post("/auth/register", json=CREDENTIALS | overrides)


def login(client, email=CREDENTIALS["email"], password=CREDENTIALS["password"]):
    return client.post("/auth/login", data={"username": email, "password": password})


def me(client, token):
    return client.get("/auth/me", headers={"Authorization": f"Bearer {token}"})


def test_register_then_login_then_me(client):
    created = register(client)
    assert created.status_code == 201
    assert set(created.json()) == {"id", "email", "created_at"}  # no password or hash

    token = login(client)
    assert token.status_code == 200
    assert token.json()["token_type"] == "bearer"

    profile = me(client, token.json()["access_token"])
    assert profile.status_code == 200
    assert profile.json()["email"] == CREDENTIALS["email"]


def test_password_is_stored_hashed(client):
    from sqlalchemy import select
    from sqlalchemy.orm import Session

    from app.db import get_engine
    from app.models import User

    register(client)
    with Session(get_engine()) as session:
        stored = session.scalar(select(User.password_hash))
    assert stored.startswith("$argon2")


def test_email_is_case_insensitive(client):
    assert register(client, email="User@Example.com").status_code == 201
    assert register(client).status_code == 409
    assert login(client, email="USER@EXAMPLE.COM").status_code == 200


@pytest.mark.parametrize(
    "overrides",
    [{"email": "not-an-email"}, {"password": "tiny-pw"}, {"password": "x" * 129}],
)
def test_register_rejects_bad_input(client, overrides):
    response = register(client, **overrides)
    assert response.status_code == 422
    (value,) = overrides.values()
    assert value not in response.text  # a refused password must not be sent back


def test_login_failures_look_the_same(client):
    register(client)
    wrong_password = login(client, password="wrong-password")
    unknown_email = login(client, email="nobody@example.com")
    assert wrong_password.status_code == unknown_email.status_code == 401
    assert wrong_password.json() == unknown_email.json()


def _token(secret=None, **claims):
    claims = {"sub": "1", "exp": datetime.now(UTC) + timedelta(minutes=5)} | claims
    return jwt.encode(claims, secret or get_settings().jwt_secret.get_secret_value(), "HS256")


def test_me_rejects_bad_tokens(client):
    user_id = str(register(client).json()["id"])
    assert me(client, _token(sub=user_id)).status_code == 200  # the helper itself is valid

    bad_tokens = [
        "garbage",
        _token(sub=user_id, secret="some-other-secret-that-is-long-enough-32"),
        _token(sub=user_id, exp=datetime.now(UTC) - timedelta(seconds=1)),
        _token(sub="999999"),  # user does not exist
    ]
    for token in bad_tokens:
        assert me(client, token).status_code == 401
    assert client.get("/auth/me").status_code == 401
