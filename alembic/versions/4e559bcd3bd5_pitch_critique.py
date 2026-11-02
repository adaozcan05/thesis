"""pitch critique

Revision ID: 4e559bcd3bd5
Revises: d07cb5405362
Create Date: 2026-11-02 23:03:00.486306

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '4e559bcd3bd5'
down_revision: Union[str, Sequence[str], None] = 'd07cb5405362'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.add_column('threads', sa.Column('critique', sa.JSON(), nullable=True))
    op.add_column('threads', sa.Column('critique_at', sa.DateTime(), nullable=True))
    op.add_column('threads', sa.Column('critique_by_id', sa.Integer(), nullable=True))
    op.create_foreign_key('fk_threads_critique_by_id_users', 'threads', 'users', ['critique_by_id'], ['id'], ondelete='SET NULL')


def downgrade() -> None:
    """Downgrade schema."""
    # WARNING: constraint name is None; this directive will fail as
    # rendered.  Add a name, or use a naming convention; see
    # https://alembic.sqlalchemy.org/en/latest/naming.html
    op.drop_constraint('fk_threads_critique_by_id_users', 'threads', type_='foreignkey')
    op.drop_column('threads', 'critique_by_id')
    op.drop_column('threads', 'critique_at')
    op.drop_column('threads', 'critique')
