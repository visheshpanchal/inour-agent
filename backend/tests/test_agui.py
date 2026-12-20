"""The AG-UI layer: event builders, custom events, run framing, message mapping, endpoints."""

import json

import pytest
from ag_ui.core import (
    ActivityMessage,
    AssistantMessage,
    DeveloperMessage,
    EventType,
    FunctionCall,
    ImagePart,
    RunAgentInput,
    RunFinishedEvent,
    SystemMessage,
    TextPart,
    ToolCall,
    ToolMessage,
    UrlSource,
    UserMessage,
)
from langchain_core.messages import AIMessage, HumanMessage
from langchain_core.messages import SystemMessage as LCSystemMessage
from langchain_core.messages import ToolMessage as LCToolMessage
from pydantic import BaseModel, ValidationError

from app.agents.registry import AGENT_SPECS, AgentSpec, get_runner
from app.agui import (
    AgentRunError,
    CustomEventSpec,
    RunContext,
    TextMessageStream,
    encode_sse,
    events,
    run_stream,
)
from app.agui.messages import content_text, last_user_text, to_langchain_messages

pytestmark = pytest.mark.anyio


def make_ctx(**input_fields) -> RunContext:
    data = {"thread_id": "t1", "run_id": "r1", "messages": [], **input_fields}
    return RunContext(input=RunAgentInput(**data))


async def collect(stream):
    return [e async for e in stream]


async def agen(items):
    for item in items:
        yield item


def types(evs) -> list[str]:
    return [e.type.value for e in evs]


def parse_agui_sse(body: str) -> list[dict]:
    """AG-UI SSE frames are `data: {json}` blocks separated by a blank line."""
    frames = body.replace("\r\n", "\n").strip().split("\n\n")
    assert all(f.startswith("data: ") for f in frames), frames
    return [json.loads(f[len("data: ") :]) for f in frames]


# --- events ---------------------------------------------------------------------------------


def test_text_message_stream_opens_and_closes_messages():
    chat = TextMessageStream()
    assert chat.close() == [] and chat.delta("") == []

    first = chat.delta("Hel") + chat.delta("") + chat.delta("lo")
    assert types(first) == ["TEXT_MESSAGE_START", "TEXT_MESSAGE_CONTENT", "TEXT_MESSAGE_CONTENT"]
    assert first[0].role == "assistant" and chat.is_open
    assert "".join(e.delta for e in first[1:]) == "Hello"
    end = chat.close()
    assert types(end) == ["TEXT_MESSAGE_END"] and not chat.is_open
    assert {e.message_id for e in first + end} == {first[0].message_id}
    assert all(isinstance(e.timestamp, int) for e in first + end)

    # Text after a close is a new message.
    second = chat.delta("again")
    assert second[0].type == EventType.TEXT_MESSAGE_START
    assert second[0].message_id != first[0].message_id


def test_tool_call_and_result():
    evs = list(events.tool_call("tc1", "search", {"q": "x"}, parent_message_id="m1"))
    assert types(evs) == ["TOOL_CALL_START", "TOOL_CALL_ARGS", "TOOL_CALL_END"]
    assert evs[0].tool_call_name == "search" and evs[0].parent_message_id == "m1"
    assert json.loads(evs[1].delta) == {"q": "x"}
    assert list(events.tool_call("tc2", "s", '{"raw": 1}'))[1].delta == '{"raw": 1}'

    assert events.tool_result("m2", "tc1", {"hits": 2}).content == '{"hits": 2}'
    assert events.tool_result("m2", "tc1", "plain").content == "plain"


def test_state_step_and_custom_builders():
    assert events.state_snapshot({"a": 1}).snapshot == {"a": 1}
    patch = [{"op": "replace", "path": "/a", "value": 2}]
    assert events.state_delta(patch).type == EventType.STATE_DELTA
    assert events.step_started("plan").step_name == "plan"
    assert events.step_finished("plan").type == EventType.STEP_FINISHED
    raw = events.custom("anything", [1, 2])
    assert (raw.type, raw.name, raw.value) == (EventType.CUSTOM, "anything", [1, 2])


# --- custom events --------------------------------------------------------------------------


class QuizPayload(BaseModel):
    question: str
    choices: list[str]


quiz = CustomEventSpec("quiz", QuizPayload)


def test_custom_event_spec_accepts_model_mapping_or_fields():
    expected = {"question": "2+2?", "choices": ["3", "4"]}
    for ev in (
        quiz(QuizPayload(**expected)),
        quiz(expected),
        quiz(question="2+2?", choices=["3", "4"]),
        quiz({"question": "2+2?"}, choices=["3", "4"]),
    ):
        assert (ev.type, ev.name, ev.value) == (EventType.CUSTOM, "quiz", expected)
    assert repr(quiz) == "CustomEventSpec('quiz', QuizPayload)"
    assert quiz.json_schema()["required"] == ["question", "choices"]


def test_custom_event_spec_validates():
    with pytest.raises(ValidationError):
        quiz(question="missing choices")
    with pytest.raises(ValueError, match="blank"):
        CustomEventSpec("  ", QuizPayload)
    # Specs are per agent, not registered: two agents may both have a "quiz".
    assert CustomEventSpec("quiz", QuizPayload) is not quiz


# --- run_stream -----------------------------------------------------------------------------


async def test_run_stream_frames_runner_events_and_result():
    async def runner(ctx):
        ctx.result = {"answer": 42}
        yield events.custom("ping", 1)

    evs = await collect(run_stream(runner, make_ctx()))
    assert types(evs) == ["RUN_STARTED", "CUSTOM", "RUN_FINISHED"]
    assert (evs[0].thread_id, evs[0].run_id) == ("t1", "r1")
    assert evs[-1].result == {"answer": 42}


async def test_run_stream_agent_error_is_shown():
    async def runner(ctx):
        yield events.custom("ping", 1)
        raise AgentRunError("Quota reached", code="quota")

    evs = await collect(run_stream(runner, make_ctx()))
    assert types(evs) == ["RUN_STARTED", "CUSTOM", "RUN_ERROR"]
    assert (evs[-1].message, evs[-1].code) == ("Quota reached", "quota")


async def test_run_stream_hides_unexpected_errors():
    async def runner(ctx):
        raise RuntimeError("secret http://key@host")
        yield  # pragma: no cover

    evs = await collect(run_stream(runner, make_ctx()))
    assert types(evs) == ["RUN_STARTED", "RUN_ERROR"]
    assert "secret" not in evs[-1].message and evs[-1].code == "internal_error"


async def test_run_stream_rejects_lifecycle_events_from_runner():
    async def runner(ctx):
        yield RunFinishedEvent(thread_id="t1", run_id="r1")

    evs = await collect(run_stream(runner, make_ctx()))
    assert types(evs) == ["RUN_STARTED", "RUN_ERROR"]
    assert evs[-1].code == "protocol_error"


async def test_encode_sse_uses_camel_case_and_omits_none():
    frames = await collect(encode_sse(agen([events.text_start("m1")])))
    assert frames[0].startswith("data: ") and frames[0].endswith("\n\n")
    payload = json.loads(frames[0][len("data: ") :])
    assert payload["type"] == "TEXT_MESSAGE_START" and payload["messageId"] == "m1"
    assert "name" not in payload


# --- context --------------------------------------------------------------------------------


def test_run_context_accessors():
    ctx = make_ctx(state={"s": 1}, forwarded_props={"mode": "quiz"})
    assert (ctx.thread_id, ctx.run_id, ctx.state) == ("t1", "r1", {"s": 1})
    assert ctx.tools == [] and ctx.context == [] and ctx.messages == []
    assert ctx.forwarded_props == {"mode": "quiz"}
    assert make_ctx(forwarded_props="not a dict").forwarded_props == {}
    assert ctx.new_id() != ctx.new_id()


# --- messages -------------------------------------------------------------------------------


def test_to_langchain_messages_maps_every_role():
    image = ImagePart(source=UrlSource(type="url", value="http://x/img.png"))
    msgs = [
        SystemMessage(id="s", content="sys"),
        DeveloperMessage(id="d", content="dev"),
        UserMessage(id="u", content=[TextPart(text="look"), image, TextPart(text="here")]),
        AssistantMessage(
            id="a",
            tool_calls=[
                ToolCall(id="c1", function=FunctionCall(name="f", arguments='{"x": 1}')),
                ToolCall(id="c2", function=FunctionCall(name="g", arguments="not json")),
                ToolCall(id="c3", function=FunctionCall(name="h", arguments="[1]")),
                ToolCall(id="c4", function=FunctionCall(name="i", arguments="")),
            ],
        ),
        ToolMessage(id="t", tool_call_id="c1", content="ok"),
        ToolMessage(id="t2", tool_call_id="c2", content="boom", error="failed"),
        ActivityMessage(id="act", activity_type="progress", content={}),
    ]
    out = to_langchain_messages(msgs)

    assert [type(m) for m in out] == [
        LCSystemMessage,
        LCSystemMessage,
        HumanMessage,
        AIMessage,
        LCToolMessage,
        LCToolMessage,
    ]
    assert out[2].content == "look\nhere" and out[2].id == "u"
    assert [tc["args"] for tc in out[3].tool_calls] == [
        {"x": 1},
        {"_raw": "not json"},
        {"_value": [1]},
        {},
    ]
    assert out[3].content == ""
    assert (out[4].status, out[5].status) == ("success", "error")


def test_content_text_and_last_user_text():
    assert content_text(None) == ""
    msgs = [UserMessage(id="1", content="first"), AssistantMessage(id="2", content="reply")]
    assert last_user_text(msgs) == "first"
    assert last_user_text([]) is None


# --- registry -------------------------------------------------------------------------------


def test_get_runner():
    assert get_runner("tutor") is AGENT_SPECS[0].runner is not None
    assert get_runner("missing") is None
    assert get_runner("x", (AgentSpec("x", "X"),)) is None


# --- endpoints ------------------------------------------------------------------------------


@pytest.fixture
def agent(auth_client):
    project = auth_client.post("/api/v1/projects", json={"name": "Math"}).json()
    body = {"project_id": project["id"], "agent_key": "tutor"}
    return auth_client.post("/api/v1/agents", json=body).json()


def run_body(agent, **overrides) -> dict:
    return {
        "threadId": agent["thread_ids"][0],
        "runId": "r1",
        "messages": [{"id": "u1", "role": "user", "content": "hi"}],
        "forwardedProps": {"mode": "chat"},
        **overrides,
    }


def test_run_endpoint_streams_agui_events(auth_client, agent, fake_model):
    url = f"/api/v1/agents/{agent['id']}/run"
    with auth_client.stream("POST", url, json=run_body(agent)) as r:
        assert r.status_code == 200
        assert r.headers["content-type"].startswith("text/event-stream")
        assert r.headers["cache-control"] == "no-cache"
        frames = parse_agui_sse("".join(r.iter_text()))

    assert [f["type"] for f in frames] == [
        "RUN_STARTED",
        "TEXT_MESSAGE_START",
        *["TEXT_MESSAGE_CONTENT"] * 5,
        "TEXT_MESSAGE_END",
        "RUN_FINISHED",
    ]
    assert frames[0]["threadId"] == agent["thread_ids"][0] and frames[0]["runId"] == "r1"
    assert "".join(f["delta"] for f in frames if "delta" in f) == "Hello world !"


def test_run_endpoint_streams_custom_events(auth_client, agent, monkeypatch):
    async def runner(ctx):
        yield quiz(question=ctx.forwarded_props["mode"], choices=["a"])

    monkeypatch.setattr("app.api.agui.get_runner", lambda key: runner)
    url = f"/api/v1/agents/{agent['id']}/run"
    with auth_client.stream("POST", url, json=run_body(agent)) as r:
        frames = parse_agui_sse("".join(r.iter_text()))

    assert frames[1] == {
        "type": "CUSTOM",
        "timestamp": frames[1]["timestamp"],
        "name": "quiz",
        "value": {"question": "chat", "choices": ["a"]},
    }


def test_run_endpoint_errors(auth_client, agent, monkeypatch):
    url = f"/api/v1/agents/{agent['id']}/run"
    body = run_body(agent)
    assert auth_client.post(url, json={"threadId": "t"}).status_code == 422
    missing = "/api/v1/agents/00000000-0000-0000-0000-000000000000/run"
    assert auth_client.post(missing, json=body).status_code == 404

    monkeypatch.setattr("app.api.agui.get_runner", lambda key: None)
    assert auth_client.post(url, json=body).status_code == 409

    auth_client.post("/api/v1/auth/logout")
    assert auth_client.post(url, json=body).status_code == 401


def test_run_endpoint_needs_the_agents_own_thread(auth_client, agent):
    project_id = auth_client.get(f"/api/v1/agents/{agent['id']}").json()["project_id"]
    other = auth_client.post(
        "/api/v1/agents", json={"project_id": project_id, "agent_key": "tutor"}
    ).json()
    url = f"/api/v1/agents/{agent['id']}/run"

    for thread_id in ("not-a-uuid", "00000000-0000-0000-0000-000000000000", other["thread_ids"][0]):
        r = auth_client.post(url, json=run_body(agent, threadId=thread_id))
        assert r.status_code == 404 and r.json()["detail"] == "Thread not found"
