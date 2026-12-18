from collections.abc import AsyncGenerator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.auth import router as auth_router
from app.api.routes import router
from app.config import API_PREFIX, get_settings
from app.storage.database import close_database
from app.storage.object_store import close_object_store
from app.storage.vector_store import close_qdrant

settings = get_settings()


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncGenerator[None]:
    # Clients connect lazily on first use; here we only release them on shutdown.
    yield
    await close_database()
    await close_qdrant()
    close_object_store()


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
