"""Register / login / logout / me, against a per-test SQLite database."""

from unittest.mock import AsyncMock

import pytest
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError

from app.auth import security, service
from app.models import User, UserSession
from tests.conftest import NEW_USER

COOKIE = "inour_session"


def register(client, **overrides):
    return client.post("/api/v1/auth/register", json={**NEW_USER, **overrides})


def login(client, email=NEW_USER["email"], password=NEW_USER["password"]):
    return client.post("/api/v1/auth/login", json={"email": email, "password": password})


# --- register ----------------------------------------------------------------


def test_register_creates_user_and_logs_in(db_client):
    r = register(db_client)
    assert r.status_code == 201
    body = r.json()
    assert body["email"] == "ada@example.com"  # normalized
    assert body["name"] == "Ada"
    assert "password" not in str(body) and "hash" not in str(body)

    cookie = r.headers["set-cookie"]
    assert f"{COOKIE}=" in cookie
    assert "HttpOnly" in cookie and "SameSite=lax" in cookie and "Path=/api/v1" in cookie

    me = db_client.get("/api/v1/auth/me")
    assert me.status_code == 200
    assert me.json()["id"] == body["id"]


@pytest.mark.anyio
async def test_password_and_token_are_stored_hashed(db_client, db_sessionmaker):
    r = register(db_client)
    token = r.cookies[COOKIE]
    async with db_sessionmaker() as db:
        user = await db.scalar(select(User))
        session = await db.scalar(select(UserSession))
    assert user.password_hash.startswith("$argon2id$")
    assert NEW_USER["password"] not in user.password_hash
    assert session.token_hash == security.hash_token(token) != token


def test_register_duplicate_email_is_case_insensitive(db_client):
    assert register(db_client).status_code == 201
    r = register(db_client, email="ADA@example.COM")
    assert r.status_code == 409
    assert r.json()["detail"] == "An account with this email already exists"


@pytest.mark.parametrize(
    "overrides",
    [
        {"email": "not-an-email"},
        {"password": "short"},
        {"password": "x" * 129},
        {"name": ""},
        {"name": "   "},
        {"name": "x" * 101},
    ],
)
def test_register_rejects_invalid_input(db_client, overrides):
    assert register(db_client, **overrides).status_code == 422


def test_register_trims_name(db_client):
    assert register(db_client, name="  Ada  ").json()["name"] == "Ada"


@pytest.mark.anyio
async def test_register_race_on_unique_email_is_reported_as_taken():
    db = AsyncMock()
    db.add = lambda _: None
    db.scalar.return_value = None
    db.flush.side_effect = IntegrityError("insert", {}, Exception("duplicate"))
    with pytest.raises(service.EmailTakenError):
        await service.register_user(db, email="a@b.co", name="A", password="password1")
    db.rollback.assert_awaited_once()


# --- login -------------------------------------------------------------------


def test_login_with_correct_password(db_client):
    register(db_client)
    db_client.cookies.clear()
    assert db_client.get("/api/v1/auth/me").status_code == 401

    r = login(db_client, email="  ADA@example.com ")
    assert r.status_code == 200
    assert r.json()["email"] == "ada@example.com"
    assert db_client.get("/api/v1/auth/me").status_code == 200


@pytest.mark.parametrize(
    ("email", "password"),
    [("ada@example.com", "wrong password"), ("nobody@example.com", "correct horse")],
)
def test_login_failures_look_the_same(db_client, email, password):
    register(db_client)
    db_client.cookies.clear()
    r = login(db_client, email=email, password=password)
    assert r.status_code == 401
    assert r.json()["detail"] == "Invalid email or password"
    assert "set-cookie" not in r.headers


@pytest.mark.anyio
async def test_login_upgrades_outdated_hash(db_client, db_sessionmaker, monkeypatch):
    register(db_client)
    async with db_sessionmaker() as db:
        old_hash = await db.scalar(select(User.password_hash))

    monkeypatch.setattr(service, "needs_rehash", lambda _: True)
    assert login(db_client).status_code == 200

    async with db_sessionmaker() as db:
        new_hash = await db.scalar(select(User.password_hash))
    assert new_hash != old_hash
    assert security.verify_password(NEW_USER["password"], new_hash)


# --- sessions, me, logout ------------------------------------------------------


def test_me_requires_a_valid_session(db_client):
    assert db_client.get("/api/v1/auth/me").status_code == 401
    db_client.cookies.set(COOKIE, "forged-token", path="/api/v1")
    assert db_client.get("/api/v1/auth/me").status_code == 401


def test_each_login_is_a_separate_session(db_client):
    first = register(db_client).cookies[COOKIE]
    second = login(db_client).cookies[COOKIE]
    assert first != second

    db_client.post("/api/v1/auth/logout")
    # Logging out one session leaves the other one valid.
    db_client.cookies.set(COOKIE, first, path="/api/v1")
    assert db_client.get("/api/v1/auth/me").status_code == 200


def test_logout_revokes_the_session_server_side(db_client):
    token = register(db_client).cookies[COOKIE]

    r = db_client.post("/api/v1/auth/logout")
    assert r.status_code == 204
    assert f'{COOKIE}=""' in r.headers["set-cookie"]  # cookie cleared
    assert db_client.get("/api/v1/auth/me").status_code == 401

    # Replaying the old cookie does not work either.
    db_client.cookies.set(COOKIE, token, path="/api/v1")
    assert db_client.get("/api/v1/auth/me").status_code == 401


def test_logout_without_session_is_fine(db_client):
    assert db_client.post("/api/v1/auth/logout").status_code == 204


def test_expired_sessions_are_rejected_and_cleaned_up(db_client, monkeypatch):
    monkeypatch.setenv("SESSION_TTL_DAYS", "0")  # sessions expire immediately
    assert register(db_client).status_code == 201
    assert db_client.get("/api/v1/auth/me").status_code == 401
    assert login(db_client).status_code == 200  # also deletes the expired session


def test_secure_cookie_flag_follows_settings(db_client, monkeypatch):
    monkeypatch.setenv("SESSION_COOKIE_SECURE", "true")
    assert "Secure" in register(db_client).headers["set-cookie"]


# --- security helpers ----------------------------------------------------------


def test_verify_password():
    h = security.hash_password("s3cret-pass")
    assert security.verify_password("s3cret-pass", h)
    assert not security.verify_password("other", h)
    assert not security.verify_password("not-a-real-password", None)  # unknown user
    assert not security.verify_password("anything", "not-an-argon2-hash")
    assert not security.needs_rehash(h)
