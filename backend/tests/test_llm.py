import pytest
from langchain_openai import ChatOpenAI

from app.llm import get_chat_model


def test_openrouter_returns_configured_chat_openai():
    model = get_chat_model()
    assert isinstance(model, ChatOpenAI)
    assert model.model_name == "test-model"
    assert model.openai_api_base == "http://llm.test/v1"
    assert model.openai_api_key.get_secret_value() == "test-key"


def test_chat_model_is_cached():
    assert get_chat_model() is get_chat_model()


def test_unknown_provider_raises(monkeypatch):
    monkeypatch.setenv("LLM_PROVIDER", "nope")
    with pytest.raises(Exception, match="nope"):
        get_chat_model()
