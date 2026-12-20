from collections.abc import AsyncIterator

from ag_ui.core import BaseEvent

from app.agents.tutor import tutor
from app.agui import RunContext, TextMessageStream
from app.agui.messages import to_langchain_messages


async def run(ctx: RunContext) -> AsyncIterator[BaseEvent]:
    chat = TextMessageStream()
    async for output in tutor.respond(to_langchain_messages(ctx.messages)):
        match output:
            case tutor.TextDelta(text=text):
                for event in chat.delta(text):
                    yield event
            case _:
                raise TypeError(f"protocol.py does not handle {type(output).__name__}")
    for event in chat.close():
        yield event
