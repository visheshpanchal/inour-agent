import pytest
from langchain_core.language_models.fake_chat_models import GenericFakeChatModel
from langchain_core.messages import AIMessage

from app.agents.tutor import tutor
from app.schemas import ChatMessage

pytestmark = pytest.mark.anyio


async def collect(messages):
    return [chunk async for chunk in tutor.stream_reply(messages)]


async def test_stream_reply_yields_model_chunks(fake_model):
    chunks = await collect([ChatMessage(role="user", content="hi")])
    assert len(chunks) > 1
    assert "".join(chunks) == "Hello world !"


async def test_stream_reply_sends_system_prompt_and_last_message(monkeypatch):
    seen = []

    class Recorder(GenericFakeChatModel):
        async def _astream(self, messages, *args, **kwargs):
            seen.append(messages)
            async for chunk in super()._astream(messages, *args, **kwargs):
                yield chunk

    model = Recorder(messages=iter([AIMessage(content="ok")]))
    monkeypatch.setattr(tutor, "get_chat_model", lambda: model)

    history = [
        ChatMessage(role="user", content="old question"),
        ChatMessage(role="assistant", content="old answer"),
        ChatMessage(role="user", content="new question"),
    ]
    assert "".join(await collect(history)) == "ok"

    (prompt,) = seen
    assert [m.type for m in prompt] == ["system", "human"]
    assert prompt[0].content == tutor.SYSTEM_PROMPT
    assert prompt[1].content == "new question"
