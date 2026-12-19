import uuid

from fastapi import APIRouter, HTTPException, status

from app.api.projects import owned_project
from app.auth.dependencies import CurrentUser, DbSession
from app.models import Agent, User
from app.schemas import AgentCreate, AgentOut, AgentUpdate
from app.services import agent as service

router = APIRouter(prefix="/agents", tags=["agents"])


async def owned_agent(db: DbSession, user: User, agent_id: uuid.UUID) -> Agent:
    agent = await service.get_agent(db, user, agent_id)
    if agent is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Agent not found")
    return agent


@router.get("")
async def list_agents(
    user: CurrentUser, db: DbSession, project_id: uuid.UUID | None = None
) -> list[AgentOut]:
    """All of the user's agents, or only those in `project_id`."""
    agents = await service.list_agents(db, user, project_id)
    return [AgentOut.model_validate(a) for a in agents]


@router.post("", status_code=status.HTTP_201_CREATED)
async def create_agent(body: AgentCreate, user: CurrentUser, db: DbSession) -> AgentOut:
    project = await owned_project(db, user, body.project_id)
    try:
        agent = await service.create_agent(db, user, project, body)
    except service.UnknownAgentError:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT, f"Unknown agent: {body.agent_key}"
        ) from None
    await db.commit()
    return AgentOut.model_validate(agent)


@router.get("/{agent_id}")
async def get_agent(agent_id: uuid.UUID, user: CurrentUser, db: DbSession) -> AgentOut:
    # TODO: return the agent's chat history here once it is stored.
    return AgentOut.model_validate(await owned_agent(db, user, agent_id))


@router.patch("/{agent_id}")
async def update_agent(
    agent_id: uuid.UUID, body: AgentUpdate, user: CurrentUser, db: DbSession
) -> AgentOut:
    agent = await service.update_agent(db, await owned_agent(db, user, agent_id), body)
    await db.commit()
    return AgentOut.model_validate(agent)


@router.delete("/{agent_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_agent(agent_id: uuid.UUID, user: CurrentUser, db: DbSession) -> None:
    await service.delete_agent(db, await owned_agent(db, user, agent_id))
    await db.commit()
