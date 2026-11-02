"""message authors; drop stored oauth tokens

Revision ID: c4853d6c07af
Revises: 4e559bcd3bd5
Create Date: 2026-11-02 23:18:33.305999

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'c4853d6c07af'
down_revision: Union[str, Sequence[str], None] = '4e559bcd3bd5'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.add_column('messages', sa.Column('author_id', sa.Integer(), nullable=True))
    op.create_foreign_key('fk_messages_author_id_users', 'messages', 'users', ['author_id'], ['id'], ondelete='SET NULL')
    # Provider access tokens were stored in plain text and nothing uses them any more
    op.execute("UPDATE oauth_accounts SET access_token = NULL, refresh_token = NULL")


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_constraint('fk_messages_author_id_users', 'messages', type_='foreignkey')
    op.drop_column('messages', 'author_id')
