import pytest
from langfuse.langchain import CallbackHandler

from app import observability
from app.observability import check_langfuse, close_langfuse, get_langfuse, langfuse_config


@pytest.fixture
def enabled(monkeypatch):
    monkeypatch.setenv("LANGFUSE_ENABLED", "true")
    monkeypatch.setenv("LANGFUSE_PUBLIC_KEY", "pk-lf-test")
    monkeypatch.setenv("LANGFUSE_SECRET_KEY", "sk-lf-test")
    monkeypatch.setenv("LANGFUSE_BASE_URL", "http://langfuse.test")
    yield
    close_langfuse()


def test_disabled_by_default():
    assert get_langfuse() is None
    assert langfuse_config(user_id="u1") == {}
    check_langfuse()  # no-op when disabled


def test_enabled_without_keys_stays_off(monkeypatch):
    monkeypatch.setenv("LANGFUSE_ENABLED", "true")
    assert get_langfuse() is None
    assert langfuse_config() == {}


def test_enabled_builds_callback_config(enabled):
    assert get_langfuse() is get_langfuse()

    config = langfuse_config(trace_name="tutor", user_id="u1", session_id="s1", tags=["tutor"])

    [handler] = config["callbacks"]
    assert isinstance(handler, CallbackHandler)
    assert config["run_name"] == "tutor"
    assert config["metadata"] == {
        "langfuse_trace_name": "tutor",
        "langfuse_user_id": "u1",
        "langfuse_session_id": "s1",
        "langfuse_tags": ["tutor"],
    }


def test_enabled_config_omits_unset_attributes(enabled):
    config = langfuse_config()
    assert config["metadata"] == {}
    assert "run_name" not in config


def test_check_langfuse_raises_on_bad_keys(enabled, monkeypatch):
    monkeypatch.setattr(type(get_langfuse()), "auth_check", lambda self: False)
    with pytest.raises(RuntimeError, match="rejected"):
        check_langfuse()


def test_close_langfuse_shuts_down_client(enabled, monkeypatch):
    calls = []
    monkeypatch.setattr(type(get_langfuse()), "shutdown", lambda self: calls.append(1))
    close_langfuse()
    assert calls == [1]
    assert observability.get_langfuse.cache_info().currsize == 0
