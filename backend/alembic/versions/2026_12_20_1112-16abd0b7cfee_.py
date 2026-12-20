"""empty message

Revision ID: 16abd0b7cfee
Revises: a78d249b11b8
Create Date: 2026-12-20 11:12:13.706219

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '16abd0b7cfee'
down_revision: Union[str, Sequence[str], None] = 'a78d249b11b8'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    pass


def downgrade() -> None:
    """Downgrade schema."""
    pass
