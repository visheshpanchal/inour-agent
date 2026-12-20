"""AG-UI endpoints. A run streams AG-UI events as SSE (`data: {...}` frames, no `event:` names)."""

import uuid

from ag_ui.core import RunAgentInput
from ag_ui.encoder import EventEncoder
from fastapi import APIRouter, HTTPException, Request, status
from fastapi.responses import StreamingResponse

from app.agents.registry import get_runner
from app.agui import RunContext, encode_sse, run_stream
from app.api.agents import owned_agent
from app.auth.dependencies import CurrentUser, DbSession
from app.models import Agent

router = APIRouter(tags=["agui"])

SSE_HEADERS = {
    "Cache-Control": "no-cache",
    "X-Accel-Buffering": "no",
}


def check_thread(agent: Agent, thread_id: str) -> None:
    """404 unless `thread_id` is one of this agent's threads."""
    try:
        thread_uuid = uuid.UUID(thread_id)
    except ValueError:
        thread_uuid = None
    if thread_uuid not in agent.thread_ids:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Thread not found")


@router.post("/agents/{agent_id}/run")
async def run_agent(
    agent_id: uuid.UUID,
    body: RunAgentInput,
    request: Request,
    user: CurrentUser,
    db: DbSession,
) -> StreamingResponse:
    """Run one of the user's agents in one of its threads, streaming AG-UI events back."""
    agent = await owned_agent(db, user, agent_id)
    check_thread(agent, body.thread_id)
    runner = get_runner(agent.agent_key)
    if runner is None:
        raise HTTPException(status.HTTP_409_CONFLICT, f"Agent {agent.agent_key!r} cannot run")

    ctx = RunContext(input=body, user_id=user.id, agent_id=agent.id)
    encoder = EventEncoder(accept=request.headers.get("accept"))
    return StreamingResponse(
        encode_sse(run_stream(runner, ctx), encoder),
        media_type=encoder.get_content_type(),
        headers=SSE_HEADERS,
    )
