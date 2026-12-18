import pytest
from pydantic import ValidationError

from app.config import Settings, get_settings


def test_settings_read_from_env():
    s = get_settings()
    assert s.llm_base_url == "http://llm.test/v1"
    assert s.llm_api_key == "test-key"
    assert s.llm_provider == "openrouter"
    assert s.llm_model_name == "test-model"


def test_settings_defaults(monkeypatch):
    monkeypatch.delenv("DEBUG", raising=False)
    monkeypatch.delenv("CORS_ORIGINS", raising=False)
    s = Settings(_env_file=None)
    assert s.app_name == "Inour Agent API"
    assert s.debug is False
    assert s.cors_origins == ["http://localhost:5173"]


def test_settings_parse_list_and_bool_from_env(monkeypatch):
    monkeypatch.setenv("CORS_ORIGINS", '["http://a.test", "http://b.test"]')
    monkeypatch.setenv("DEBUG", "true")
    s = Settings(_env_file=None)
    assert s.cors_origins == ["http://a.test", "http://b.test"]
    assert s.debug is True


@pytest.mark.parametrize(
    "missing", ["LLM_BASE_URL", "LLM_API_KEY", "LLM_PROVIDER", "LLM_MODEL_NAME"]
)
def test_settings_require_llm_fields(monkeypatch, missing):
    monkeypatch.delenv(missing)
    with pytest.raises(ValidationError):
        Settings(_env_file=None)


def test_get_settings_is_cached():
    assert get_settings() is get_settings()
