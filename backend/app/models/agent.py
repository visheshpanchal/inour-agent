import uuid
from datetime import datetime

from sqlalchemy import Boolean, DateTime, ForeignKey, String, func, true
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.user import utcnow
from app.models.project import Project
from app.storage.database import Base


class AgentRegistry(Base):
    """The agents this codebase ships (tutor, ...). Kept in sync at startup, not via the API.

    Deleting a row here never deletes users' data: `agents.registry_id` is SET NULL, and each
    user agent keeps its own copy of `agent_key`.
    """

    __tablename__ = "agent_registry"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    agent_key: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    name: Mapped[str] = mapped_column(String(100))
    description: Mapped[str] = mapped_column(String(500), default="")
    visible: Mapped[bool] = mapped_column(Boolean, default=True, server_default=true())
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, server_default=func.now()
    )


class Agent(Base):
    """An agent a user added to one of their projects. Its conversations are `threads`."""

    __tablename__ = "agents"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    project_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("project.id", ondelete="CASCADE"), index=True
    )
    # No CASCADE on purpose: removing an agent from the registry must not delete user data.
    registry_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("agent_registry.id", ondelete="SET NULL"), index=True
    )
    # Agent identification ("tutor"), copied from the registry so it survives its removal.
    agent_key: Mapped[str] = mapped_column(String(64), index=True)
    name: Mapped[str] = mapped_column(String(100))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow, server_default=func.now()
    )

    project: Mapped[Project] = relationship(back_populates="agents")
    # Deleted with the agent (ORM cascade here, ON DELETE CASCADE in the database).
    threads: Mapped[list["Thread"]] = relationship(  # noqa: F821
        back_populates="agent",
        lazy="selectin",
        order_by="Thread.created_at",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )

    @property
    def thread_ids(self) -> list[uuid.UUID]:
        return [t.id for t in self.threads]
