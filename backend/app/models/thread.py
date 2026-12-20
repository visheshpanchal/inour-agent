import uuid
from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.user import utcnow
from app.storage.database import Base


class Thread(Base):
    """One conversation with a user's agent: the AG-UI `threadId`.

    One agent has many threads. For now each agent gets exactly one, created with the agent.
    Runs (AG-UI `runId`, one per message turn) will hang off this later.
    """

    __tablename__ = "threads"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    agent_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("agents.id", ondelete="CASCADE"), index=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow, server_default=func.now()
    )

    agent: Mapped["Agent"] = relationship(back_populates="threads")  # noqa: F821
