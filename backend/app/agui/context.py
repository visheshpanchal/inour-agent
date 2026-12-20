import uuid
from dataclasses import dataclass, field
from typing import Any

from ag_ui.core import Context, Message, RunAgentInput, Tool


@dataclass
class RunContext:
    """Everything a runner needs for one run. Holds ids, not ORM objects: the stream outlives
    the request's database session."""

    input: RunAgentInput
    user_id: uuid.UUID | None = None
    agent_id: uuid.UUID | None = None
    # Set by the runner to send a value back in RUN_FINISHED.result.
    result: Any = None
    # Free space for runners to share data between their own steps.
    extras: dict[str, Any] = field(default_factory=dict)

    @property
    def thread_id(self) -> str:
        return self.input.thread_id

    @property
    def run_id(self) -> str:
        return self.input.run_id

    @property
    def messages(self) -> list[Message]:
        return self.input.messages

    @property
    def state(self) -> Any:
        return self.input.state

    @property
    def tools(self) -> list[Tool]:
        """Frontend tools the agent may call (AG-UI client-side tools)."""
        return self.input.tools or []

    @property
    def context(self) -> list[Context]:
        return self.input.context or []

    @property
    def forwarded_props(self) -> dict[str, Any]:
        """App-specific data the frontend sent with the run (the inbound extension point)."""
        props = self.input.forwarded_props
        return props if isinstance(props, dict) else {}

    @staticmethod
    def new_id() -> str:
        """A fresh id for a message, tool call or display item."""
        return str(uuid.uuid4())
