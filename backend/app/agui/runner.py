import logging
from collections.abc import AsyncIterable, AsyncIterator, Callable

from ag_ui.core import BaseEvent, EventType, RunErrorEvent, RunFinishedEvent, RunStartedEvent
from ag_ui.encoder import EventEncoder

from app.agui.context import RunContext
from app.agui.errors import AgentRunError
from app.agui.events import now_ms

logger = logging.getLogger(__name__)

# An agent: takes the run's context, yields AG-UI events (text, tool calls, state, custom...).
Runner = Callable[[RunContext], AsyncIterable[BaseEvent]]

# Owned by run_stream so every run opens and closes exactly once.
LIFECYCLE_EVENTS = frozenset({EventType.RUN_STARTED, EventType.RUN_FINISHED, EventType.RUN_ERROR})

GENERIC_ERROR = "The agent failed to complete this run."


async def run_stream(runner: Runner, ctx: RunContext) -> AsyncIterator[BaseEvent]:
    """Frame a runner's events as one AG-UI run.

    RUN_STARTED, then the runner's events, then RUN_FINISHED (with `ctx.result`), or RUN_ERROR
    if the runner raises. Client disconnects (cancellation) are not errors and propagate.
    """
    yield RunStartedEvent(thread_id=ctx.thread_id, run_id=ctx.run_id, timestamp=now_ms())
    try:
        async for event in runner(ctx):
            if event.type in LIFECYCLE_EVENTS:
                raise AgentRunError(
                    f"Runner emitted {event.type.value}; run lifecycle events are added by "
                    "run_stream",
                    code="protocol_error",
                )
            yield event
    except AgentRunError as exc:
        logger.warning("Agent run %s failed: %s", ctx.run_id, exc.message)
        yield RunErrorEvent(message=exc.message, code=exc.code, timestamp=now_ms())
        return
    except Exception:
        logger.exception("Agent run %s crashed (agent=%s)", ctx.run_id, ctx.agent_id)
        yield RunErrorEvent(message=GENERIC_ERROR, code="internal_error", timestamp=now_ms())
        return
    yield RunFinishedEvent(
        thread_id=ctx.thread_id, run_id=ctx.run_id, result=ctx.result, timestamp=now_ms()
    )


async def encode_sse(
    events: AsyncIterable[BaseEvent], encoder: EventEncoder | None = None
) -> AsyncIterator[str]:
    """Serialise events to the AG-UI SSE wire format (`data: {...}\\n\\n`)."""
    encoder = encoder or EventEncoder()
    async for event in events:
        yield encoder.encode(event)
