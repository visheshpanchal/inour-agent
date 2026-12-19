"""The agents this codebase provides. Add an entry here when you add an agent.

`sync_agent_registry` runs once at startup: it inserts any agent missing from the
`agent_registry` table and refreshes name/description. It never changes `visible`
(that is managed in the database) and never deletes rows.
"""

from dataclasses import dataclass

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import AgentRegistry


@dataclass(frozen=True)
class AgentSpec:
    agent_key: str
    name: str
    description: str = ""


AGENT_SPECS: tuple[AgentSpec, ...] = (
    AgentSpec("tutor", "Tutor", "Agent for learning any task."),
)


async def sync_agent_registry(db: AsyncSession, specs: tuple[AgentSpec, ...] = AGENT_SPECS) -> None:
    existing = {
        row.agent_key: row
        for row in await db.scalars(
            select(AgentRegistry).where(AgentRegistry.agent_key.in_([s.agent_key for s in specs]))
        )
    }
    for spec in specs:
        row = existing.get(spec.agent_key)
        if row is None:
            db.add(
                AgentRegistry(
                    agent_key=spec.agent_key, name=spec.name, description=spec.description
                )
            )
        else:
            row.name, row.description = spec.name, spec.description
    await db.flush()
