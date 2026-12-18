"""Shared fixtures. Env vars are set before `app` is imported so tests never need a real .env."""

import os

os.environ.update(
    LLM_BASE_URL="http://llm.test/v1",
    LLM_API_KEY="test-key",
    LLM_PROVIDER="openrouter",
    LLM_MODEL_NAME="test-model",
    DEBUG="false",
    CORS_ORIGINS='["http://localhost:5173"]',
)

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from langchain_core.language_models.fake_chat_models import GenericFakeChatModel  # noqa: E402
from langchain_core.messages import AIMessage  # noqa: E402

from app.config import get_settings  # noqa: E402
from app.llm import get_chat_model  # noqa: E402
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
)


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
