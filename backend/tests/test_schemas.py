import pytest
from pydantic import ValidationError

from app.schemas import ChatMessage, ChatRequest


@pytest.mark.parametrize("role", ["user", "assistant", "system"])
def test_chat_message_accepts_known_roles(role):
    assert ChatMessage(role=role, content="x").role == role


def test_chat_message_rejects_unknown_role():
    with pytest.raises(ValidationError):
        ChatMessage(role="tool", content="x")


def test_chat_request_requires_at_least_one_message():
    with pytest.raises(ValidationError):
        ChatRequest(messages=[])


def test_chat_request_parses_dicts():
    req = ChatRequest.model_validate({"messages": [{"role": "user", "content": "hi"}]})
    assert req.messages == [ChatMessage(role="user", content="hi")]
