"""pitch votes and decisions

Revision ID: 2a7b9691bfe4
Revises: e567df9de2a6
Create Date: 2026-10-19 16:42:52.306970

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '2a7b9691bfe4'
down_revision: Union[str, Sequence[str], None] = 'e567df9de2a6'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.create_table('pitch_decisions',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('project_id', sa.Integer(), nullable=False),
    sa.Column('thread_id', sa.Integer(), nullable=False),
    sa.Column('outcome', sa.String(length=10), nullable=False),
    sa.Column('buy_count', sa.Integer(), nullable=False),
    sa.Column('hold_count', sa.Integer(), nullable=False),
    sa.Column('pass_count', sa.Integer(), nullable=False),
    sa.Column('ballots', sa.JSON(), nullable=False),
    sa.Column('note', sa.Text(), nullable=True),
    sa.Column('ticker', sa.String(length=12), nullable=True),
    sa.Column('direction', sa.String(length=10), nullable=True),
    sa.Column('price', sa.Float(), nullable=True),
    sa.Column('currency', sa.String(length=10), nullable=True),
    sa.Column('decided_by_id', sa.Integer(), nullable=True),
    sa.Column('created_at', sa.DateTime(), nullable=False),
    sa.ForeignKeyConstraint(['decided_by_id'], ['users.id'], ondelete='SET NULL'),
    sa.ForeignKeyConstraint(['project_id'], ['projects.id'], ondelete='CASCADE'),
    sa.ForeignKeyConstraint(['thread_id'], ['threads.id'], ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id')
    )
    op.create_index(op.f('ix_pitch_decisions_id'), 'pitch_decisions', ['id'], unique=False)
    op.create_index(op.f('ix_pitch_decisions_project_id'), 'pitch_decisions', ['project_id'], unique=False)
    op.create_index(op.f('ix_pitch_decisions_thread_id'), 'pitch_decisions', ['thread_id'], unique=False)
    op.create_table('pitch_votes',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('thread_id', sa.Integer(), nullable=False),
    sa.Column('user_id', sa.Integer(), nullable=False),
    sa.Column('choice', sa.String(length=10), nullable=False),
    sa.Column('comment', sa.String(length=500), nullable=True),
    sa.Column('created_at', sa.DateTime(), nullable=False),
    sa.Column('updated_at', sa.DateTime(), nullable=False),
    sa.ForeignKeyConstraint(['thread_id'], ['threads.id'], ondelete='CASCADE'),
    sa.ForeignKeyConstraint(['user_id'], ['users.id'], ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id'),
    sa.UniqueConstraint('thread_id', 'user_id', name='uq_pitch_vote_thread_user')
    )
    op.create_index(op.f('ix_pitch_votes_id'), 'pitch_votes', ['id'], unique=False)
    op.create_index(op.f('ix_pitch_votes_thread_id'), 'pitch_votes', ['thread_id'], unique=False)


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_index(op.f('ix_pitch_votes_thread_id'), table_name='pitch_votes')
    op.drop_index(op.f('ix_pitch_votes_id'), table_name='pitch_votes')
    op.drop_table('pitch_votes')
    op.drop_index(op.f('ix_pitch_decisions_thread_id'), table_name='pitch_decisions')
    op.drop_index(op.f('ix_pitch_decisions_project_id'), table_name='pitch_decisions')
    op.drop_index(op.f('ix_pitch_decisions_id'), table_name='pitch_decisions')
    op.drop_table('pitch_decisions')
