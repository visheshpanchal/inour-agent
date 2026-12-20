from collections.abc import AsyncIterator, Sequence
from dataclasses import dataclass

from langchain_core.messages import BaseMessage, SystemMessage
from langchain_core.output_parsers import StrOutputParser

from app.observability import langfuse_config
from ...llm import get_chat_model

SYSTEM_PROMPT = """
You are helpful to teaching user answer.
Answer user questions
"""


@dataclass(frozen=True)
class TextDelta:
    """A chunk of the tutor's reply to the user (chat panel)."""

    text: str


# Every output the tutor can yield.
type TutorOutput = TextDelta


async def respond(history: Sequence[BaseMessage], user_id: str) -> AsyncIterator[TutorOutput]:
    """Answer the latest message, with the whole conversation as context."""
    chain = get_chat_model() | StrOutputParser()
    config = langfuse_config(trace_name="tutor", user_id=user_id, tags=["tutor"])

    async for chunk in chain.astream_events([SystemMessage(content=SYSTEM_PROMPT), *history], version="v2", config=config):
        if chunk["event"] == "on_chat_model_stream":
            yield TextDelta(chunk["data"]["chunk"].content)

