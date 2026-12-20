"""AG-UI protocol layer: the shared building blocks. It knows no agent.

Each agent has two files:

    app/agents/<agent>/<agent>.py   the plain agent: LLM, prompts, tools. No AG-UI imports.
    app/agents/<agent>/protocol.py  that agent's AG-UI emitter: `run(ctx)` turns the plain
                                    agent's outputs into AG-UI events, and defines the agent's
                                    own custom events (`CustomEventSpec`).

`run` never emits RUN_STARTED / RUN_FINISHED / RUN_ERROR: `run_stream` adds those, so every run
is framed the same way and a crash always ends in RUN_ERROR.
"""

from app.agui.context import RunContext
from app.agui.custom_events import CustomEventSpec
from app.agui.errors import AgentRunError
from app.agui.events import TextMessageStream
from app.agui.runner import Runner, encode_sse, run_stream

__all__ = [
    "AgentRunError",
    "CustomEventSpec",
    "RunContext",
    "Runner",
    "TextMessageStream",
    "encode_sse",
    "run_stream",
]
