from typing import Annotated

from fastapi import Depends, HTTPException, Request, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.service import user_for_token
from app.config import get_settings
from app.models import User
from app.storage.database import get_db_session

DbSession = Annotated[AsyncSession, Depends(get_db_session)]


def session_token(request: Request) -> str | None:
    return request.cookies.get(get_settings().session_cookie_name)


async def get_current_user(request: Request, db: DbSession) -> User:
    """FastAPI dependency: the logged-in user, or 401."""
    token = session_token(request)
    user = await user_for_token(db, token) if token else None
    if user is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Not authenticated")
    return user


CurrentUser = Annotated[User, Depends(get_current_user)]
