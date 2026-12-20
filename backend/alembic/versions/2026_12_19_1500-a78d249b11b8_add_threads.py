"""add threads

One conversation (AG-UI threadId) per agent. Existing agents get one thread each.

Revision ID: a78d249b11b8
Revises: 76f4d939b228
Create Date: 2026-12-19 15:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'a78d249b11b8'
down_revision: Union[str, Sequence[str], None] = '76f4d939b228'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.create_table('threads',
    sa.Column('id', sa.Uuid(), nullable=False),
    sa.Column('agent_id', sa.Uuid(), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.ForeignKeyConstraint(['agent_id'], ['agents.id'], name=op.f('fk_threads_agent_id_agents'), ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_threads'))
    )
    op.create_index(op.f('ix_threads_agent_id'), 'threads', ['agent_id'], unique=False)
    # Agents created before this migration get their one thread now.
    op.execute(
        "INSERT INTO threads (id, agent_id) SELECT gen_random_uuid(), id FROM agents"
    )


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_index(op.f('ix_threads_agent_id'), table_name='threads')
    op.drop_table('threads')
