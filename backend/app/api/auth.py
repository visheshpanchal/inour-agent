from fastapi import APIRouter, HTTPException, Request, Response, status

from app.auth import service
from app.auth.dependencies import CurrentUser, DbSession, session_token
from app.config import API_PREFIX, get_settings
from app.models import User
from app.schemas import LoginRequest, RegisterRequest, UserOut

router = APIRouter(prefix="/auth", tags=["auth"])


def set_session_cookie(response: Response, token: str) -> None:
    settings = get_settings()
    response.set_cookie(
        settings.session_cookie_name,
        token,
        max_age=settings.session_ttl_days * 24 * 60 * 60,
        httponly=True,
        secure=settings.session_cookie_secure,
        samesite="lax",
        path=API_PREFIX,
    )


def clear_session_cookie(response: Response) -> None:
    settings = get_settings()
    response.delete_cookie(
        settings.session_cookie_name,
        httponly=True,
        secure=settings.session_cookie_secure,
        samesite="lax",
        path=API_PREFIX,
    )


async def start_session(db: DbSession, response: Response, user: User) -> UserOut:
    token = await service.create_session(db, user)
    await db.commit()
    set_session_cookie(response, token)
    return UserOut.model_validate(user)


@router.post("/register", status_code=status.HTTP_201_CREATED)
async def register(body: RegisterRequest, response: Response, db: DbSession) -> UserOut:
    try:
        user = await service.register_user(
            db, email=body.email, name=body.name, password=body.password
        )
    except service.EmailTakenError:
        raise HTTPException(
            status.HTTP_409_CONFLICT, "An account with this email already exists"
        ) from None
    return await start_session(db, response, user)


@router.post("/login")
async def login(body: LoginRequest, response: Response, db: DbSession) -> UserOut:
    user = await service.authenticate(db, email=body.email, password=body.password)
    if user is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid email or password")
    return await start_session(db, response, user)


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
async def logout(request: Request, response: Response, db: DbSession) -> None:
    if token := session_token(request):
        await service.revoke_session(db, token)
        await db.commit()
    clear_session_cookie(response)


@router.get("/me")
async def me(user: CurrentUser) -> UserOut:
    return UserOut.model_validate(user)
