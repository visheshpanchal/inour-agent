import uuid

from fastapi import APIRouter, HTTPException, status

from app.auth.dependencies import CurrentUser, DbSession
from app.models import Project, User
from app.schemas import ProjectCreate, ProjectOut, ProjectUpdate
from app.services import project as service

router = APIRouter(prefix="/projects", tags=["projects"])


async def owned_project(db: DbSession, user: User, project_id: uuid.UUID) -> Project:
    project = await service.get_project(db, user, project_id)
    if project is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Project not found")
    return project


@router.get("")
async def list_projects(user: CurrentUser, db: DbSession) -> list[ProjectOut]:
    """The user's projects, newest first, each with the ids of its agents."""
    return [ProjectOut.model_validate(p) for p in await service.list_projects(db, user)]


@router.post("", status_code=status.HTTP_201_CREATED)
async def create_project(body: ProjectCreate, user: CurrentUser, db: DbSession) -> ProjectOut:
    project = await service.create_project(db, user, body)
    await db.commit()
    return ProjectOut.model_validate(project)


@router.get("/{project_id}")
async def get_project(project_id: uuid.UUID, user: CurrentUser, db: DbSession) -> ProjectOut:
    return ProjectOut.model_validate(await owned_project(db, user, project_id))


@router.patch("/{project_id}")
async def update_project(
    project_id: uuid.UUID, body: ProjectUpdate, user: CurrentUser, db: DbSession
) -> ProjectOut:
    project = await owned_project(db, user, project_id)
    project = await service.update_project(db, project, body)
    await db.commit()
    return ProjectOut.model_validate(project)


@router.delete("/{project_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_project(project_id: uuid.UUID, user: CurrentUser, db: DbSession) -> None:
    """Deletes the project and the agents in it."""
    await service.delete_project(db, await owned_project(db, user, project_id))
    await db.commit()
