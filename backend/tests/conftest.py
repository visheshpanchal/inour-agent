"""Shared fixtures. Env vars are set before `app` is imported so tests never need a real .env."""

import os
import uuid

os.environ.update(
    LLM_BASE_URL="http://llm.test/v1",
    LLM_API_KEY="test-key",
    LLM_PROVIDER="openrouter",
    LLM_MODEL_NAME="test-model",
    DEBUG="false",
    CORS_ORIGINS='["http://localhost:5173"]',
    SYNC_AGENT_REGISTRY="false",
)

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from langchain_core.language_models.fake_chat_models import GenericFakeChatModel  # noqa: E402
from langchain_core.messages import AIMessage  # noqa: E402

from app.config import get_settings  # noqa: E402
from app.llm import get_chat_model  # noqa: E402
from app.observability import get_langfuse  # noqa: E402
from app.storage.database import get_engine, get_sessionmaker  # noqa: E402
from app.storage.object_store import get_s3_client  # noqa: E402
from app.storage.vector_store import get_qdrant_client  # noqa: E402

CACHED_FACTORIES = (
    get_settings,
    get_chat_model,
    get_engine,
    get_sessionmaker,
    get_s3_client,
    get_qdrant_client,
    get_langfuse,
)

NEW_USER = {"email": "Ada@Example.com", "name": "Ada", "password": "correct horse"}


@pytest.fixture
def anyio_backend():
    return "asyncio"


@pytest.fixture(autouse=True)
def _clear_caches():
    for factory in CACHED_FACTORIES:
        factory.cache_clear()
    yield
    for factory in CACHED_FACTORIES:
        factory.cache_clear()


@pytest.fixture
def fake_model(monkeypatch):
    """Replace the real LLM with a fake one that streams 'Hello world !' word by word."""
    model = GenericFakeChatModel(messages=iter([AIMessage(content="Hello world !")]))
    monkeypatch.setattr("app.agents.tutor.tutor.get_chat_model", lambda: model)
    return model


@pytest.fixture
def client():
    from app.main import app

    with TestClient(app) as c:
        yield c


@pytest.fixture
def db_sessionmaker(tmp_path):
    """A fresh SQLite database per test, with every ORM table created."""
    from sqlalchemy import create_engine
    from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine
    from sqlalchemy.pool import NullPool

    import app.models  # noqa: F401  (registers tables on Base.metadata)
    from app.models import AgentRegistry
    from app.storage.database import Base

    path = tmp_path / "test.db"
    sync_engine = create_engine(f"sqlite:///{path}")
    Base.metadata.create_all(sync_engine)
    with sync_engine.begin() as conn:  # what sync_agent_registry does at startup
        conn.execute(
            AgentRegistry.__table__.insert(),
            [
                {"id": uuid.uuid4(), "agent_key": "tutor", "name": "Tutor", "visible": True},
                {"id": uuid.uuid4(), "agent_key": "hidden", "name": "Hidden", "visible": False},
            ],
        )
    sync_engine.dispose()

    # NullPool: TestClient runs the app in its own event loop; never share connections.
    engine = create_async_engine(f"sqlite+aiosqlite:///{path}", poolclass=NullPool)
    return async_sessionmaker(engine, expire_on_commit=False)


@pytest.fixture
def db_client(db_sessionmaker):
    """A TestClient whose requests use the per-test SQLite database."""
    from app.main import app
    from app.storage.database import get_db_session

    async def override():
        async with db_sessionmaker() as session:
            yield session

    app.dependency_overrides[get_db_session] = override
    try:
        with TestClient(app) as c:
            yield c
    finally:
        app.dependency_overrides.pop(get_db_session, None)


@pytest.fixture
def auth_client(db_client):
    """A client that is already registered and logged in as NEW_USER."""
    r = db_client.post("/api/v1/auth/register", json=NEW_USER)
    assert r.status_code == 201, r.text
    return db_client
