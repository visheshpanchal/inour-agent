"""Typed custom events: an agent's own events on top of the standard AG-UI ones.

AG-UI carries them as `{"type": "CUSTOM", "name": ..., "value": ...}`. A spec gives `value` a
pydantic model, so a typo or a missing field fails in the backend instead of silently reaching
the frontend.

Specs are not registered anywhere: each agent defines its own in its `protocol.py`, and only
that agent's runs emit them.

    # app/agents/tutor/protocol.py
    class QuizPayload(BaseModel):
        question: str
        choices: list[str]

    quiz = CustomEventSpec("quiz", QuizPayload)

    yield quiz(question="2 + 2?", choices=["3", "4"])
"""

from collections.abc import Mapping
from typing import Any

from ag_ui.core import CustomEvent
from pydantic import BaseModel

from app.agui.events import now_ms


class CustomEventSpec[T: BaseModel]:
    """A named custom event whose value is validated against `model`. Call it to build one."""

    def __init__(self, name: str, model: type[T]) -> None:
        if not name or not name.strip():
            raise ValueError("Custom event name must not be blank")
        self.name = name
        self.model = model

    def __call__(self, value: T | Mapping[str, Any] | None = None, /, **fields: Any) -> CustomEvent:
        if value is None:
            payload = self.model.model_validate(fields)
        elif isinstance(value, self.model):
            payload = value
        else:
            payload = self.model.model_validate({**value, **fields})
        return CustomEvent(
            name=self.name, value=payload.model_dump(mode="json"), timestamp=now_ms()
        )

    def json_schema(self) -> dict[str, Any]:
        return self.model.model_json_schema()

    def __repr__(self) -> str:
        return f"CustomEventSpec({self.name!r}, {self.model.__name__})"
