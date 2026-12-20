"""Small builders for the standard AG-UI event sequences.

The ag_ui event classes can be used directly; these helpers add a timestamp and produce the
start/content/end triples in the right order so runners do not repeat that bookkeeping.
"""

import json
import time
import uuid
from collections.abc import Iterator
from typing import Any

from ag_ui.core import (
    BaseEvent,
    CustomEvent,
    StateDeltaEvent,
    StateSnapshotEvent,
    StepFinishedEvent,
    StepStartedEvent,
    TextMessageContentEvent,
    TextMessageEndEvent,
    TextMessageStartEvent,
    ToolCallArgsEvent,
    ToolCallEndEvent,
    ToolCallResultEvent,
    ToolCallStartEvent,
)


def now_ms() -> int:
    """AG-UI timestamps are milliseconds since the Unix epoch."""
    return time.time_ns() // 1_000_000


def text_start(message_id: str, role: str = "assistant") -> TextMessageStartEvent:
    return TextMessageStartEvent(message_id=message_id, role=role, timestamp=now_ms())


def text_content(message_id: str, delta: str) -> TextMessageContentEvent:
    return TextMessageContentEvent(message_id=message_id, delta=delta, timestamp=now_ms())


def text_end(message_id: str) -> TextMessageEndEvent:
    return TextMessageEndEvent(message_id=message_id, timestamp=now_ms())


class TextMessageStream:
    """Turns text chunks into one chat message, opening and closing it as needed.

    A protocol.py calls `delta()` for each chunk of chat text and `close()` before emitting
    anything else (a custom event, a tool call) and at the end. Text after a close starts a new
    message with a new id, so chat text and other output can interleave freely:

        chat = TextMessageStream()
        for event in chat.delta("Here is a quiz"): yield event
        for event in chat.close(): yield event
        yield quiz_event
    """

    def __init__(self, role: str = "assistant") -> None:
        self.role = role
        self.message_id: str | None = None

    @property
    def is_open(self) -> bool:
        return self.message_id is not None

    def delta(self, text: str) -> list[BaseEvent]:
        """START (if no message is open) then CONTENT. AG-UI rejects an empty delta, so an
        empty chunk, common in LLM streams, produces nothing."""
        if not text:
            return []
        out: list[BaseEvent] = []
        if self.message_id is None:
            self.message_id = str(uuid.uuid4())
            out.append(text_start(self.message_id, self.role))
        out.append(text_content(self.message_id, text))
        return out

    def close(self) -> list[BaseEvent]:
        """END for the open message, if any."""
        if self.message_id is None:
            return []
        message_id, self.message_id = self.message_id, None
        return [text_end(message_id)]


def tool_call(
    tool_call_id: str,
    name: str,
    args: dict[str, Any] | str,
    parent_message_id: str | None = None,
) -> Iterator[BaseEvent]:
    """A complete tool call whose arguments are already known: START, ARGS, END."""
    yield ToolCallStartEvent(
        tool_call_id=tool_call_id,
        tool_call_name=name,
        parent_message_id=parent_message_id,
        timestamp=now_ms(),
    )
    delta = args if isinstance(args, str) else json.dumps(args)
    yield ToolCallArgsEvent(tool_call_id=tool_call_id, delta=delta, timestamp=now_ms())
    yield ToolCallEndEvent(tool_call_id=tool_call_id, timestamp=now_ms())


def tool_result(message_id: str, tool_call_id: str, content: Any) -> ToolCallResultEvent:
    """The result of a tool the backend ran. Non-string content is sent as JSON."""
    text = content if isinstance(content, str) else json.dumps(content)
    return ToolCallResultEvent(
        message_id=message_id,
        tool_call_id=tool_call_id,
        content=text,
        role="tool",
        timestamp=now_ms(),
    )

def state_snapshot(snapshot: Any) -> StateSnapshotEvent:
    return StateSnapshotEvent(snapshot=snapshot, timestamp=now_ms())


def state_delta(patch: list[dict[str, Any]]) -> StateDeltaEvent:
    """`patch` is an RFC 6902 JSON Patch, e.g. [{"op": "replace", "path": "/x", "value": 1}]."""
    return StateDeltaEvent(delta=patch, timestamp=now_ms())


def step_started(name: str) -> StepStartedEvent:
    return StepStartedEvent(step_name=name, timestamp=now_ms())


def step_finished(name: str) -> StepFinishedEvent:
    return StepFinishedEvent(step_name=name, timestamp=now_ms())


def custom(name: str, value: Any) -> CustomEvent:
    """An unvalidated custom event. Prefer a `CustomEventSpec` so the value is checked."""
    return CustomEvent(name=name, value=value, timestamp=now_ms())
