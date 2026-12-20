import uuid

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Agent, AgentRegistry, Project, Thread, User
from app.schemas import AgentCreate, AgentUpdate


class UnknownAgentError(Exception):
    """The agent_key is not in the registry, or is hidden."""


async def find_registry_entry(db: AsyncSession, agent_key: str) -> AgentRegistry | None:
    return await db.scalar(
        select(AgentRegistry).where(
            AgentRegistry.agent_key == agent_key, AgentRegistry.visible.is_(True)
        )
    )


async def list_agents(
    db: AsyncSession, user: User, project_id: uuid.UUID | None = None
) -> list[Agent]:
    query = select(Agent).where(Agent.user_id == user.id)
    if project_id is not None:
        query = query.where(Agent.project_id == project_id)
    return list(await db.scalars(query.order_by(Agent.created_at)))


async def get_agent(db: AsyncSession, user: User, agent_id: uuid.UUID) -> Agent | None:
    return await db.scalar(select(Agent).where(Agent.id == agent_id, Agent.user_id == user.id))


async def create_agent(
    db: AsyncSession, user: User, project: Project, data: AgentCreate
) -> Agent:
    entry = await find_registry_entry(db, data.agent_key)
    if entry is None:
        raise UnknownAgentError(data.agent_key)
    agent = Agent(
        user_id=user.id,
        project_id=project.id,
        registry_id=entry.id,
        agent_key=entry.agent_key,
        name=data.name or entry.name,
        # Every agent starts with one conversation. Multiple threads per agent come later.
        threads=[Thread()],
    )
    db.add(agent)
    await db.flush()
    return agent


async def update_agent(db: AsyncSession, agent: Agent, data: AgentUpdate) -> Agent:
    agent.name = data.name
    await db.flush()
    return agent


async def delete_agent(db: AsyncSession, agent: Agent) -> None:
    await db.delete(agent)
    await db.flush()
