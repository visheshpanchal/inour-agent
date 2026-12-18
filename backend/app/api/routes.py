import json

from fastapi import APIRouter
from sse_starlette.sse import EventSourceResponse

from app.schemas import ChatRequest
from app.agents.tutor.tutor import stream_reply

router = APIRouter(prefix="/api")


@router.get("/health")
async def health() -> dict[str, str]:
    return {"status": "ok"}


@router.post("/chat")
async def chat(req: ChatRequest) -> EventSourceResponse:
    async def events():
        async for chunk in stream_reply(req.messages):
            yield {"event": "token", "data": json.dumps({"text": chunk})}
        yield {"event": "done", "data": "{}"}

    return EventSourceResponse(events())
