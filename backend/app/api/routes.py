import json
from collections.abc import Awaitable, Callable

from fastapi import APIRouter
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import JSONResponse
from sse_starlette.sse import EventSourceResponse

from app.agents.tutor.tutor import stream_reply
from app.auth.dependencies import CurrentUser
from app.config import get_settings
from app.observability import check_langfuse
from app.schemas import ChatRequest
from app.storage.database import check_database
from app.storage.object_store import check_object_store
from app.storage.vector_store import check_qdrant

router = APIRouter()


@router.get("/health")
async def health() -> dict[str, str]:
    return {"status": "ok"}


async def probe(check: Callable[[], Awaitable[None]]) -> str:
    try:
        await check()
    except Exception as exc:
        return f"error: {type(exc).__name__}"
    return "ok"


@router.get("/health/services")
async def services_health() -> JSONResponse:
    """All 3rd Service Health Check"""
    services = {
        "postgres": await probe(check_database),
        "qdrant": await probe(check_qdrant),
        "rustfs": await probe(lambda: run_in_threadpool(check_object_store)),
    }
    if get_settings().langfuse_enabled:
        services["langfuse"] = await probe(lambda: run_in_threadpool(check_langfuse))
    healthy = all(status == "ok" for status in services.values())
    return JSONResponse(
        {"status": "ok" if healthy else "degraded", "services": services},
        status_code=200 if healthy else 503,
    )


@router.post("/chat")
async def chat(req: ChatRequest, user: CurrentUser) -> EventSourceResponse:
    async def events():
        async for chunk in stream_reply(req.messages, user_id=str(user.id)):
            yield {"event": "token", "data": json.dumps({"text": chunk})}
        yield {"event": "done", "data": "{}"}

    return EventSourceResponse(events())
