

import asyncio
from collections.abc import AsyncIterator

from app.schemas import ChatMessage
from ...llm import get_chat_model
from langchain_core.prompts import ChatPromptTemplate
from langchain_core.output_parsers import StrOutputParser

SYSTEM_PROMPT = """
You are helpful to teaching user answer.
Answer user questions
"""


async def stream_reply(messages: list[ChatMessage]) -> AsyncIterator[str]:
    last = messages[-1].content
    model = get_chat_model()

    prompt = ChatPromptTemplate.from_messages([
        ("system", SYSTEM_PROMPT),
        ("user", "{user_message}")
    ])

    chain = prompt | model | StrOutputParser()  

    streamer = chain.astream_events({"user_message": last}, version="v2")

    async for stem in streamer:
        if stem["event"] == "on_chat_model_stream":
            yield stem["data"]["chunk"].content



