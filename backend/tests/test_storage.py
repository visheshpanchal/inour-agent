"""Storage connection helpers, tested with fakes: no running Postgres, Qdrant or RustFS needed."""

from unittest.mock import AsyncMock, MagicMock

import pytest
from botocore.exceptions import ClientError
from qdrant_client import models
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession

from app.config import Settings
from app.storage import database, object_store, vector_store

pytestmark = pytest.mark.anyio


def _client_error(code: str) -> ClientError:
    return ClientError({"Error": {"Code": code, "Message": code}}, "HeadBucket")


# --- config -----------------------------------------------------------------


def test_postgres_urls_escape_credentials(monkeypatch):
    monkeypatch.setenv("POSTGRES_USER", "me@x")
    monkeypatch.setenv("POSTGRES_PASSWORD", "p@ss:w/rd")
    s = Settings(_env_file=None)
    assert s.database_url == "postgresql+psycopg://me%40x:p%40ss%3Aw%2Frd@localhost:5432/inour"
    assert s.postgres_conninfo.startswith("postgresql://me%40x:p%40ss%3Aw%2Frd@")


def test_empty_env_values_fall_back_to_defaults(monkeypatch):
    monkeypatch.setenv("QDRANT_PORT", "")
    monkeypatch.setenv("QDRANT_API_KEY", "")
    s = Settings(_env_file=None)
    assert s.qdrant_port == 6333
    assert s.qdrant_api_key is None


# --- postgres ---------------------------------------------------------------


async def test_engine_and_sessions_are_cached_and_closed():
    engine = database.get_engine()
    assert isinstance(engine, AsyncEngine)
    assert database.get_engine() is engine
    assert engine.url.drivername == "postgresql+psycopg"

    gen = database.get_db_session()
    session = await anext(gen)
    assert isinstance(session, AsyncSession)
    await gen.aclose()

    await database.close_database()
    assert database.get_engine.cache_info().currsize == 0
    await database.close_database()  # closing twice is a no-op


async def test_check_database_runs_select_1(monkeypatch):
    conn = AsyncMock()
    engine = MagicMock()
    engine.connect.return_value.__aenter__.return_value = conn
    monkeypatch.setattr(database, "get_engine", lambda: engine)

    await database.check_database()

    conn.execute.assert_awaited_once()
    assert str(conn.execute.await_args.args[0]) == "SELECT 1"


# --- qdrant -----------------------------------------------------------------


@pytest.fixture
def fake_qdrant(monkeypatch):
    client = AsyncMock()
    monkeypatch.setattr(vector_store, "get_qdrant_client", lambda: client)
    return client


async def test_qdrant_client_uses_settings(monkeypatch):
    monkeypatch.setenv("QDRANT_API_KEY", "secret")
    with pytest.warns(UserWarning, match="insecure connection"):
        client = vector_store.get_qdrant_client()
    assert vector_store.get_qdrant_client() is client
    await vector_store.close_qdrant()
    assert vector_store.get_qdrant_client.cache_info().currsize == 0
    await vector_store.close_qdrant()


async def test_ensure_collection_creates_when_missing(fake_qdrant):
    fake_qdrant.collection_exists.return_value = False
    await vector_store.ensure_collection("docs", 768)
    fake_qdrant.create_collection.assert_awaited_once_with(
        collection_name="docs",
        vectors_config=models.VectorParams(size=768, distance=models.Distance.COSINE),
    )


async def test_ensure_collection_skips_existing(fake_qdrant):
    fake_qdrant.collection_exists.return_value = True
    await vector_store.ensure_collection("docs", 768)
    fake_qdrant.create_collection.assert_not_awaited()


async def test_check_qdrant(fake_qdrant):
    await vector_store.check_qdrant()
    fake_qdrant.get_collections.assert_awaited_once()


# --- rustfs -----------------------------------------------------------------


@pytest.fixture
def fake_s3(monkeypatch):
    client = MagicMock()
    monkeypatch.setattr(object_store, "get_s3_client", lambda: client)
    return client


def test_s3_client_points_at_rustfs():
    client = object_store.get_s3_client()
    assert object_store.get_s3_client() is client
    assert client.meta.endpoint_url == "http://localhost:9000"
    object_store.close_object_store()
    assert object_store.get_s3_client.cache_info().currsize == 0
    object_store.close_object_store()


def test_ensure_bucket_keeps_existing(fake_s3):
    assert object_store.ensure_bucket() == "inour"
    fake_s3.head_bucket.assert_called_once_with(Bucket="inour")
    fake_s3.create_bucket.assert_not_called()


@pytest.mark.parametrize("code", ["404", "NoSuchBucket"])
def test_ensure_bucket_creates_missing(fake_s3, code):
    fake_s3.head_bucket.side_effect = _client_error(code)
    assert object_store.ensure_bucket("uploads") == "uploads"
    fake_s3.create_bucket.assert_called_once_with(Bucket="uploads")


def test_ensure_bucket_reraises_other_errors(fake_s3):
    fake_s3.head_bucket.side_effect = _client_error("403")
    with pytest.raises(ClientError):
        object_store.ensure_bucket()
    fake_s3.create_bucket.assert_not_called()


def test_check_object_store(fake_s3):
    object_store.check_object_store()
    fake_s3.list_buckets.assert_called_once()


# --- /api/v1/health/services ---------------------------------------------------


def _patch_checks(monkeypatch, *, fail: str | None = None):
    async def ok():
        return None

    async def boom():
        raise ConnectionError("down")

    def sync_ok():
        return None

    def sync_boom():
        raise ConnectionError("down")

    monkeypatch.setattr("app.api.routes.check_database", boom if fail == "postgres" else ok)
    monkeypatch.setattr("app.api.routes.check_qdrant", boom if fail == "qdrant" else ok)
    monkeypatch.setattr(
        "app.api.routes.check_object_store", sync_boom if fail == "rustfs" else sync_ok
    )


def test_services_health_all_ok(client, monkeypatch):
    _patch_checks(monkeypatch)
    res = client.get("/api/v1/health/services")
    assert res.status_code == 200
    assert res.json() == {
        "status": "ok",
        "services": {"postgres": "ok", "qdrant": "ok", "rustfs": "ok"},
    }


@pytest.mark.parametrize("failing", ["postgres", "qdrant", "rustfs"])
def test_services_health_reports_failure(client, monkeypatch, failing):
    _patch_checks(monkeypatch, fail=failing)
    res = client.get("/api/v1/health/services")
    assert res.status_code == 503
    body = res.json()
    assert body["status"] == "degraded"
    assert body["services"][failing] == "error: ConnectionError"


def test_services_health_includes_langfuse_when_enabled(client, monkeypatch):
    _patch_checks(monkeypatch)
    monkeypatch.setenv("LANGFUSE_ENABLED", "true")
    monkeypatch.setattr("app.api.routes.check_langfuse", lambda: None)
    res = client.get("/api/v1/health/services")
    assert res.status_code == 200
    assert res.json()["services"]["langfuse"] == "ok"
