"""investment club pitches; drop calendar and github sync

Revision ID: 7a6010cf6d9c
Revises: 841ace92142b
Create Date: 2026-10-19 16:16:02.060115

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision: str = '7a6010cf6d9c'
down_revision: Union[str, Sequence[str], None] = '841ace92142b'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.drop_index(op.f('ix_github_connections_id'), table_name='github_connections')
    op.drop_table('github_connections')
    op.drop_index(op.f('ix_calendar_event_assignees_id'), table_name='calendar_event_assignees')
    op.drop_table('calendar_event_assignees')
    op.drop_index(op.f('ix_personal_events_id'), table_name='personal_events')
    op.drop_table('personal_events')
    op.drop_index(op.f('ix_calendar_events_id'), table_name='calendar_events')
    op.drop_table('calendar_events')
    op.drop_index(op.f('ix_github_commits_id'), table_name='github_commits')
    op.drop_index(op.f('ix_github_commits_project_id'), table_name='github_commits')
    op.drop_table('github_commits')
    op.add_column('threads', sa.Column('ticker', sa.String(length=12), nullable=True))
    op.add_column('threads', sa.Column('direction', sa.String(length=10), server_default='long', nullable=False))
    op.add_column('threads', sa.Column('stage', sa.String(length=20), server_default='idea', nullable=False))
    op.add_column('threads', sa.Column('thesis', sa.Text(), nullable=True))
    op.add_column('threads', sa.Column('risks', sa.Text(), nullable=True))
    op.add_column('threads', sa.Column('catalysts', sa.Text(), nullable=True))
    op.add_column('threads', sa.Column('valuation', sa.Text(), nullable=True))


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_column('threads', 'valuation')
    op.drop_column('threads', 'catalysts')
    op.drop_column('threads', 'risks')
    op.drop_column('threads', 'thesis')
    op.drop_column('threads', 'stage')
    op.drop_column('threads', 'direction')
    op.drop_column('threads', 'ticker')
    op.create_table('github_commits',
    sa.Column('id', sa.INTEGER(), autoincrement=True, nullable=False),
    sa.Column('project_id', sa.INTEGER(), autoincrement=False, nullable=False),
    sa.Column('sha', sa.VARCHAR(length=40), autoincrement=False, nullable=False),
    sa.Column('message', sa.TEXT(), autoincrement=False, nullable=False),
    sa.Column('author_name', sa.VARCHAR(length=200), autoincrement=False, nullable=True),
    sa.Column('author_email', sa.VARCHAR(length=255), autoincrement=False, nullable=True),
    sa.Column('committed_at', postgresql.TIMESTAMP(), autoincrement=False, nullable=False),
    sa.Column('url', sa.VARCHAR(length=500), autoincrement=False, nullable=True),
    sa.Column('created_at', postgresql.TIMESTAMP(), server_default=sa.text('now()'), autoincrement=False, nullable=False),
    sa.ForeignKeyConstraint(['project_id'], ['projects.id'], name=op.f('github_commits_project_id_fkey'), ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id', name=op.f('github_commits_pkey')),
    sa.UniqueConstraint('project_id', 'sha', name=op.f('uq_github_commits_project_sha'), postgresql_include=[], postgresql_nulls_not_distinct=False)
    )
    op.create_index(op.f('ix_github_commits_project_id'), 'github_commits', ['project_id'], unique=False)
    op.create_index(op.f('ix_github_commits_id'), 'github_commits', ['id'], unique=False)
    op.create_table('calendar_events',
    sa.Column('id', sa.INTEGER(), autoincrement=True, nullable=False),
    sa.Column('project_id', sa.INTEGER(), autoincrement=False, nullable=False),
    sa.Column('title', sa.VARCHAR(length=300), autoincrement=False, nullable=False),
    sa.Column('description', sa.TEXT(), autoincrement=False, nullable=True),
    sa.Column('event_type', sa.VARCHAR(length=30), autoincrement=False, nullable=False),
    sa.Column('event_date', sa.DATE(), autoincrement=False, nullable=False),
    sa.Column('start_time', sa.VARCHAR(length=5), autoincrement=False, nullable=True),
    sa.Column('end_time', sa.VARCHAR(length=5), autoincrement=False, nullable=True),
    sa.Column('color', sa.VARCHAR(length=20), autoincrement=False, nullable=True),
    sa.Column('created_by_id', sa.INTEGER(), autoincrement=False, nullable=True),
    sa.Column('created_at', postgresql.TIMESTAMP(), autoincrement=False, nullable=False),
    sa.ForeignKeyConstraint(['created_by_id'], ['users.id'], name=op.f('calendar_events_created_by_id_fkey'), ondelete='SET NULL'),
    sa.ForeignKeyConstraint(['project_id'], ['projects.id'], name=op.f('calendar_events_project_id_fkey'), ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id', name=op.f('calendar_events_pkey'))
    )
    op.create_index(op.f('ix_calendar_events_id'), 'calendar_events', ['id'], unique=False)
    op.create_table('personal_events',
    sa.Column('id', sa.INTEGER(), autoincrement=True, nullable=False),
    sa.Column('user_id', sa.INTEGER(), autoincrement=False, nullable=False),
    sa.Column('title', sa.VARCHAR(length=300), autoincrement=False, nullable=False),
    sa.Column('description', sa.TEXT(), autoincrement=False, nullable=True),
    sa.Column('event_date', sa.DATE(), autoincrement=False, nullable=False),
    sa.Column('start_time', sa.VARCHAR(length=5), autoincrement=False, nullable=True),
    sa.Column('end_time', sa.VARCHAR(length=5), autoincrement=False, nullable=True),
    sa.Column('color', sa.VARCHAR(length=20), autoincrement=False, nullable=True),
    sa.Column('created_at', postgresql.TIMESTAMP(), autoincrement=False, nullable=False),
    sa.ForeignKeyConstraint(['user_id'], ['users.id'], name=op.f('personal_events_user_id_fkey'), ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id', name=op.f('personal_events_pkey'))
    )
    op.create_index(op.f('ix_personal_events_id'), 'personal_events', ['id'], unique=False)
    op.create_table('calendar_event_assignees',
    sa.Column('id', sa.INTEGER(), autoincrement=True, nullable=False),
    sa.Column('event_id', sa.INTEGER(), autoincrement=False, nullable=False),
    sa.Column('user_id', sa.INTEGER(), autoincrement=False, nullable=False),
    sa.ForeignKeyConstraint(['event_id'], ['calendar_events.id'], name=op.f('calendar_event_assignees_event_id_fkey'), ondelete='CASCADE'),
    sa.ForeignKeyConstraint(['user_id'], ['users.id'], name=op.f('calendar_event_assignees_user_id_fkey'), ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id', name=op.f('calendar_event_assignees_pkey')),
    sa.UniqueConstraint('event_id', 'user_id', name=op.f('calendar_event_assignees_event_id_user_id_key'), postgresql_include=[], postgresql_nulls_not_distinct=False)
    )
    op.create_index(op.f('ix_calendar_event_assignees_id'), 'calendar_event_assignees', ['id'], unique=False)
    op.create_table('github_connections',
    sa.Column('id', sa.INTEGER(), autoincrement=True, nullable=False),
    sa.Column('project_id', sa.INTEGER(), autoincrement=False, nullable=False),
    sa.Column('repo_owner', sa.VARCHAR(length=100), autoincrement=False, nullable=False),
    sa.Column('repo_name', sa.VARCHAR(length=100), autoincrement=False, nullable=False),
    sa.Column('access_token', sa.TEXT(), autoincrement=False, nullable=False),
    sa.Column('last_synced_at', postgresql.TIMESTAMP(), autoincrement=False, nullable=True),
    sa.Column('created_at', postgresql.TIMESTAMP(), server_default=sa.text('now()'), autoincrement=False, nullable=False),
    sa.ForeignKeyConstraint(['project_id'], ['projects.id'], name=op.f('github_connections_project_id_fkey'), ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id', name=op.f('github_connections_pkey')),
    sa.UniqueConstraint('project_id', name=op.f('github_connections_project_id_key'), postgresql_include=[], postgresql_nulls_not_distinct=False)
    )
    op.create_index(op.f('ix_github_connections_id'), 'github_connections', ['id'], unique=False)
