import json
import logging
from collections.abc import Sequence

from ag_ui.core import (
    AssistantMessage,
    DeveloperMessage,
    Message,
    SystemMessage,
    TextPart,
    ToolMessage,
    UserMessage,
)
from langchain_core.messages import AIMessage, BaseMessage, HumanMessage
from langchain_core.messages import SystemMessage as LCSystemMessage
from langchain_core.messages import ToolMessage as LCToolMessage

logger = logging.getLogger(__name__)


def content_text(content: str | Sequence[object] | None) -> str:
    """The text of a message's content. Non-text parts (images, files...) are dropped for now."""
    if content is None:
        return ""
    if isinstance(content, str):
        return content
    return "\n".join(part.text for part in content if isinstance(part, TextPart))


def _tool_args(arguments: str) -> dict:
    try:
        args = json.loads(arguments) if arguments else {}
    except json.JSONDecodeError:
        return {"_raw": arguments}
    return args if isinstance(args, dict) else {"_value": args}


def to_langchain_messages(messages: Sequence[Message]) -> list[BaseMessage]:
    """Map the run's history to LangChain messages, keeping ids.

    Activity and reasoning messages are UI-only and skipped.
    """
    out: list[BaseMessage] = []
    for m in messages:
        match m:
            case UserMessage():
                out.append(HumanMessage(content=content_text(m.content), id=m.id))
            case SystemMessage() | DeveloperMessage():
                out.append(LCSystemMessage(content=m.content, id=m.id))
            case AssistantMessage():
                tool_calls = [
                    {
                        "id": tc.id,
                        "name": tc.function.name,
                        "args": _tool_args(tc.function.arguments),
                    }
                    for tc in m.tool_calls or []
                ]
                out.append(AIMessage(content=m.content or "", tool_calls=tool_calls, id=m.id))
            case ToolMessage():
                out.append(
                    LCToolMessage(
                        content=content_text(m.content),
                        tool_call_id=m.tool_call_id,
                        status="error" if m.error else "success",
                        id=m.id,
                    )
                )
            case _:
                logger.debug("Skipping %s message %s", m.role, m.id)
    return out


def last_user_text(messages: Sequence[Message]) -> str | None:
    for m in reversed(messages):
        if isinstance(m, UserMessage):
            return content_text(m.content)
    return None
