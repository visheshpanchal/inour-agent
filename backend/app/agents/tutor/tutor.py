from collections.abc import AsyncIterator

from langchain_core.output_parsers import StrOutputParser
from langchain_core.prompts import ChatPromptTemplate

from app.observability import langfuse_config
from app.schemas import ChatMessage

from ...llm import get_chat_model

SYSTEM_PROMPT = """
You are helpful to teaching user answer.
Answer user questions
"""


async def stream_reply(
    messages: list[ChatMessage], *, user_id: str | None = None
) -> AsyncIterator[str]:
    last = messages[-1].content
    model = get_chat_model()

    prompt = ChatPromptTemplate.from_messages([
        ("system", SYSTEM_PROMPT),
        ("user", "{user_message}")
    ])

    chain = prompt | model | StrOutputParser()

    streamer = chain.astream_events(
        {"user_message": last},
        version="v2",
        config=langfuse_config(trace_name="tutor", user_id=user_id, tags=["tutor"]),
    )

    async for stem in streamer:
        if stem["event"] == "on_chat_model_stream":
            yield stem["data"]["chunk"].content
