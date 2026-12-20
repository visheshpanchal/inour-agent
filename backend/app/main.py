import logging
from collections.abc import AsyncGenerator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.agents.registry import sync_agent_registry
from app.api.agents import router as agents_router
from app.api.agui import router as agui_router
from app.api.auth import router as auth_router
from app.api.projects import router as projects_router
from app.api.routes import router
from app.config import API_PREFIX, get_settings
from app.observability import close_langfuse
from app.storage.database import close_database, get_sessionmaker
from app.storage.object_store import close_object_store
from app.storage.vector_store import close_qdrant

logger = logging.getLogger(__name__)
settings = get_settings()


async def register_agents() -> None:
    """Make sure every agent in the code exists in agent_registry. Never blocks startup."""
    try:
        async with get_sessionmaker()() as db:
            await sync_agent_registry(db)
            await db.commit()
    except Exception:
        logger.warning("Could not sync the agent registry", exc_info=True)


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncGenerator[None]:
    if settings.sync_agent_registry:
        await register_agents()
    yield
    await close_database()
    await close_qdrant()
    close_object_store()
    close_langfuse()


app = FastAPI(title=settings.app_name, debug=settings.debug, lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Routers
app.include_router(router, prefix=API_PREFIX)
app.include_router(auth_router, prefix=API_PREFIX)
app.include_router(projects_router, prefix=API_PREFIX)
app.include_router(agents_router, prefix=API_PREFIX)
app.include_router(agui_router, prefix=API_PREFIX)
