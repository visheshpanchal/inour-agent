"""User agents inside projects, and the agent registry they come from."""

import uuid
from unittest.mock import AsyncMock

import pytest
from sqlalchemy import delete, select

from app.agents.registry import AgentSpec, sync_agent_registry
from app.models import Agent, AgentRegistry, Thread
from tests.conftest import NEW_USER

URL = "/api/v1/agents"


@pytest.fixture
def project(auth_client):
    return auth_client.post("/api/v1/projects", json={"name": "Math"}).json()


def add(client, project_id, **body):
    return client.post(URL, json={"project_id": project_id, "agent_key": "tutor", **body})


def test_requires_login(db_client):
    assert db_client.get(URL).status_code == 401


def test_create_from_registry(auth_client, project):
    r = add(auth_client, project["id"])
    assert r.status_code == 201, r.text
    body = r.json()
    assert body["agent_key"] == "tutor"
    assert body["name"] == "Tutor"  # registry name by default
    assert body["project_id"] == project["id"]

    named = add(auth_client, project["id"], name=" My tutor ").json()
    assert named["name"] == "My tutor"


def test_create_rejects_unknown_or_hidden_agent(auth_client, project):
    for key in ("nope", "hidden"):
        r = add(auth_client, project["id"], agent_key=key)
        assert r.status_code == 422
        assert r.json()["detail"] == f"Unknown agent: {key}"


def test_create_needs_own_project(auth_client):
    assert add(auth_client, str(uuid.uuid4())).status_code == 404


def test_list_get_filter(auth_client, project):
    other = auth_client.post("/api/v1/projects", json={"name": "Other"}).json()
    a = add(auth_client, project["id"]).json()
    b = add(auth_client, other["id"]).json()

    assert [x["id"] for x in auth_client.get(URL).json()] == [a["id"], b["id"]]
    filtered = auth_client.get(URL, params={"project_id": other["id"]}).json()
    assert [x["id"] for x in filtered] == [b["id"]]
    fetched = auth_client.get(f"{URL}/{a['id']}").json()
    # Timestamps differ only in formatting: SQLite drops the timezone.
    strip = lambda d: {k: v for k, v in d.items() if not k.endswith("_at")}  # noqa: E731
    assert strip(fetched) == strip(a)


def test_rename_and_delete(auth_client, project):
    agent = add(auth_client, project["id"]).json()
    r = auth_client.patch(f"{URL}/{agent['id']}", json={"name": "Coach"})
    assert r.status_code == 200 and r.json()["name"] == "Coach"
    assert auth_client.patch(f"{URL}/{agent['id']}", json={"name": " "}).status_code == 422

    assert auth_client.delete(f"{URL}/{agent['id']}").status_code == 204
    assert auth_client.get(f"{URL}/{agent['id']}").status_code == 404
    assert auth_client.get(f"/api/v1/projects/{project['id']}").json()["agent_ids"] == []


def test_agent_is_created_with_one_thread(auth_client, project):
    agent = add(auth_client, project["id"]).json()
    assert len(agent["thread_ids"]) == 1
    uuid.UUID(agent["thread_ids"][0])
    assert auth_client.get(f"{URL}/{agent['id']}").json()["thread_ids"] == agent["thread_ids"]
    assert auth_client.get(URL).json()[0]["thread_ids"] == agent["thread_ids"]
    # A second agent gets its own thread.
    other = add(auth_client, project["id"]).json()
    assert other["thread_ids"] != agent["thread_ids"]


async def thread_count(db_sessionmaker) -> int:
    async with db_sessionmaker() as db:
        return len(list(await db.scalars(select(Thread))))


@pytest.mark.anyio
async def test_threads_are_deleted_with_agent_and_project(auth_client, project, db_sessionmaker):
    first = add(auth_client, project["id"]).json()
    add(auth_client, project["id"])
    assert await thread_count(db_sessionmaker) == 2

    auth_client.delete(f"{URL}/{first['id']}")
    assert await thread_count(db_sessionmaker) == 1

    auth_client.delete(f"/api/v1/projects/{project['id']}")
    assert await thread_count(db_sessionmaker) == 0


def test_unknown_agent_is_404(auth_client):
    missing = uuid.uuid4()
    assert auth_client.get(f"{URL}/{missing}").status_code == 404
    assert auth_client.patch(f"{URL}/{missing}", json={"name": "x"}).status_code == 404
    assert auth_client.delete(f"{URL}/{missing}").status_code == 404


def test_other_users_agents_are_invisible(auth_client, project):
    agent = add(auth_client, project["id"]).json()
    auth_client.post("/api/v1/auth/logout")
    auth_client.post("/api/v1/auth/register", json={**NEW_USER, "email": "bob@example.com"})

    assert auth_client.get(URL).json() == []
    assert auth_client.get(f"{URL}/{agent['id']}").status_code == 404
    assert add(auth_client, project["id"]).status_code == 404


@pytest.mark.anyio
async def test_removing_registry_entry_keeps_user_agents(auth_client, project, db_sessionmaker):
    agent = add(auth_client, project["id"]).json()
    async with db_sessionmaker() as db:
        await db.execute(delete(AgentRegistry))
        await db.commit()
    # SQLite here does not enforce FKs; Postgres applies ON DELETE SET NULL (see migration).
    r = auth_client.get(f"{URL}/{agent['id']}")
    assert r.status_code == 200
    assert r.json()["agent_key"] == "tutor"


@pytest.mark.anyio
async def test_sync_registry_inserts_and_refreshes(db_sessionmaker):
    async with db_sessionmaker() as db:
        hidden = await db.scalar(select(AgentRegistry).where(AgentRegistry.agent_key == "hidden"))
        await sync_agent_registry(
            db,
            (AgentSpec("hidden", "Renamed", "new"), AgentSpec("coder", "Coder", "writes code")),
        )
        await sync_agent_registry(db, (AgentSpec("coder", "Coder", "writes code"),))  # idempotent
        await db.commit()

        rows = {r.agent_key: r for r in await db.scalars(select(AgentRegistry))}
    assert set(rows) == {"tutor", "hidden", "coder"}
    assert rows["coder"].visible is True
    assert rows["hidden"].id == hidden.id
    assert (rows["hidden"].name, rows["hidden"].visible) == ("Renamed", False)  # visible untouched


@pytest.mark.anyio
async def test_sync_registry_default_specs(db_sessionmaker):
    async with db_sessionmaker() as db:
        await db.execute(delete(Agent))
        await db.execute(delete(AgentRegistry))
        await sync_agent_registry(db)
        keys = list(await db.scalars(select(AgentRegistry.agent_key)))
    assert keys == ["tutor"]


@pytest.mark.anyio
async def test_startup_sync_runs_and_never_raises(monkeypatch, db_sessionmaker):
    from app import main

    sync = AsyncMock()
    monkeypatch.setattr(main, "sync_agent_registry", sync)
    monkeypatch.setattr(main, "get_sessionmaker", lambda: db_sessionmaker)
    await main.register_agents()
    sync.assert_awaited_once()

    sync.side_effect = RuntimeError("db down")
    await main.register_agents()  # logged, not raised


def test_lifespan_syncs_when_enabled(monkeypatch):
    from fastapi.testclient import TestClient

    from app import main

    called = AsyncMock()
    monkeypatch.setattr(main.settings, "sync_agent_registry", True)
    monkeypatch.setattr(main, "register_agents", called)
    with TestClient(main.app):
        pass
    called.assert_awaited_once()
