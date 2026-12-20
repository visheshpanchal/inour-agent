import uuid

from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Agent, Project, Thread, User
from app.schemas import ProjectCreate, ProjectUpdate


async def list_projects(db: AsyncSession, user: User) -> list[Project]:
    rows = await db.scalars(
        select(Project).where(Project.user_id == user.id).order_by(Project.created_at.desc())
    )
    return list(rows)


async def get_project(db: AsyncSession, user: User, project_id: uuid.UUID) -> Project | None:
    return await db.scalar(
        select(Project).where(Project.id == project_id, Project.user_id == user.id)
    )


async def create_project(db: AsyncSession, user: User, data: ProjectCreate) -> Project:
    project = Project(user_id=user.id, name=data.name, description=data.description, agents=[])
    db.add(project)
    await db.flush()
    return project


async def update_project(db: AsyncSession, project: Project, data: ProjectUpdate) -> Project:
    for field, value in data.model_dump(exclude_unset=True, exclude_none=True).items():
        setattr(project, field, value)
    await db.flush()
    return project


async def delete_project(db: AsyncSession, project: Project) -> None:
    # Explicit, so it does not depend on the database enforcing ON DELETE CASCADE.
    agent_ids = select(Agent.id).where(Agent.project_id == project.id)
    await db.execute(delete(Thread).where(Thread.agent_id.in_(agent_ids)))
    await db.execute(delete(Agent).where(Agent.project_id == project.id))
    await db.delete(project)
    await db.flush()
