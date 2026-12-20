"""The tutor: the plain agent (tutor.py) and its AG-UI emitter (protocol.py)."""

import pytest
from ag_ui.core import AssistantMessage, EventType, RunAgentInput, UserMessage
from langchain_core.language_models.fake_chat_models import GenericFakeChatModel
from langchain_core.messages import AIMessage, HumanMessage

from app.agents.tutor import protocol, tutor
from app.agui import RunContext, run_stream

pytestmark = pytest.mark.anyio


def ctx_with(messages) -> RunContext:
    return RunContext(input=RunAgentInput(thread_id="t", run_id="r", messages=messages))


def types(evs) -> list[str]:
    return [e.type.value for e in evs]


# --- tutor.py: plain agent ------------------------------------------------------------------


async def test_respond_yields_text_deltas(fake_model):
    outputs = [o async for o in tutor.respond([HumanMessage(content="hi")])]
    assert all(isinstance(o, tutor.TextDelta) for o in outputs)
    assert "".join(o.text for o in outputs) == "Hello world !"


async def test_respond_sends_system_prompt_and_full_history(monkeypatch):
    seen = []

    class Recorder(GenericFakeChatModel):
        async def _astream(self, messages, *args, **kwargs):
            seen.append(messages)
            async for chunk in super()._astream(messages, *args, **kwargs):
                yield chunk

    model = Recorder(messages=iter([AIMessage(content="ok")]))
    monkeypatch.setattr(tutor, "get_chat_model", lambda: model)

    history = [
        HumanMessage(content="old question"),
        AIMessage(content="old answer"),
        HumanMessage(content="new question"),
    ]
    _ = [o async for o in tutor.respond(history)]

    (prompt,) = seen
    assert [m.type for m in prompt] == ["system", "human", "ai", "human"]
    assert prompt[0].content == tutor.SYSTEM_PROMPT
    assert prompt[-1].content == "new question"


# --- protocol.py: AG-UI emitter -------------------------------------------------------------


async def test_protocol_streams_one_chat_message(fake_model):
    history = [
        UserMessage(id="1", content="old"),
        AssistantMessage(id="2", content="reply"),
        UserMessage(id="3", content="hi"),
    ]
    evs = [e async for e in run_stream(protocol.run, ctx_with(history))]
    assert types(evs) == [
        "RUN_STARTED",
        "TEXT_MESSAGE_START",
        *["TEXT_MESSAGE_CONTENT"] * 5,
        "TEXT_MESSAGE_END",
        "RUN_FINISHED",
    ]
    text = "".join(e.delta for e in evs if e.type == EventType.TEXT_MESSAGE_CONTENT)
    assert text == "Hello world !"


async def test_protocol_passes_ag_ui_history_to_the_agent(monkeypatch):
    seen = []

    async def fake_respond(history):
        seen.extend(history)
        yield tutor.TextDelta("ok")

    monkeypatch.setattr(tutor, "respond", fake_respond)
    _ = [e async for e in protocol.run(ctx_with([UserMessage(id="u", content="hi")]))]
    assert [(m.type, m.content) for m in seen] == [("human", "hi")]


async def test_protocol_rejects_unmapped_outputs(monkeypatch):
    async def fake_respond(history):
        yield tutor.TextDelta("partial")
        yield object()

    monkeypatch.setattr(tutor, "respond", fake_respond)
    evs = [e async for e in run_stream(protocol.run, ctx_with([]))]
    assert types(evs)[-1] == "RUN_ERROR" and evs[-1].code == "internal_error"
