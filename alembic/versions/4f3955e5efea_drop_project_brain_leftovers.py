"""drop project brain leftovers

Removes what only the old Project Brain features used: the insights,
AI snapshot and last-seen tables, the board canvas, the thread status and
plan fields, and the deprecated is_private flags that visibility replaced.

Databases that ran the old app/migrate.py script may not have all of these,
so upgrade only drops what exists. Downgrade restores the schema, not the
dropped data.

Revision ID: 4f3955e5efea
Revises: c4853d6c07af
Create Date: 2026-12-09 22:04:58.587380

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '4f3955e5efea'
down_revision: Union[str, Sequence[str], None] = 'c4853d6c07af'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


DROPPED_TABLES = ("insights", "user_project_last_seen", "ai_snapshots")
THREAD_STATUS_COLUMNS = ("status", "plan_summary", "next_step", "blocker_reason")
PRIVATE_FLAG_TABLES = ("channels", "documents", "sticky_notes", "tasks")


def _tables():
    return set(sa.inspect(op.get_bind()).get_table_names())


def _columns(table):
    return {c["name"] for c in sa.inspect(op.get_bind()).get_columns(table)}


def upgrade() -> None:
    """Upgrade schema."""
    tables = _tables()
    for table in DROPPED_TABLES:
        if table in tables:
            op.drop_table(table)

    if "canvas_data" in _columns("projects"):
        op.drop_column("projects", "canvas_data")

    thread_columns = _columns("threads")
    for column in THREAD_STATUS_COLUMNS:
        if column in thread_columns:
            op.drop_column("threads", column)

    for table in PRIVATE_FLAG_TABLES:
        if "is_private" in _columns(table):
            # Same carry-over as 841ace92142b, so no item loses its private flag
            op.execute(
                f"UPDATE {table} SET visibility = 'private' "
                f"WHERE is_private = TRUE AND visibility = 'all'"
            )
            op.drop_column(table, "is_private")


def downgrade() -> None:
    """Downgrade schema."""
    for table in PRIVATE_FLAG_TABLES:
        op.add_column(table, sa.Column("is_private", sa.Boolean(), nullable=False, server_default=sa.false()))
        op.execute(f"UPDATE {table} SET is_private = (visibility = 'private')")

    op.add_column("threads", sa.Column("status", sa.String(length=20), nullable=False, server_default="active"))
    op.add_column("threads", sa.Column("plan_summary", sa.Text(), nullable=True))
    op.add_column("threads", sa.Column("next_step", sa.Text(), nullable=True))
    op.add_column("threads", sa.Column("blocker_reason", sa.Text(), nullable=True))

    op.add_column("projects", sa.Column("canvas_data", sa.JSON(), nullable=True))

    op.create_table(
        "insights",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("project_id", sa.Integer(), sa.ForeignKey("projects.id", ondelete="CASCADE"), nullable=False),
        sa.Column("type", sa.String(20), nullable=False),
        sa.Column("content", sa.Text(), nullable=False),
        sa.Column("source_message_id", sa.Integer(), sa.ForeignKey("messages.id", ondelete="SET NULL"), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=False, server_default=sa.text("CURRENT_TIMESTAMP")),
    )
    op.create_index("ix_insights_id", "insights", ["id"])

    op.create_table(
        "user_project_last_seen",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("project_id", sa.Integer(), sa.ForeignKey("projects.id", ondelete="CASCADE"), nullable=False),
        sa.Column("last_seen_at", sa.DateTime(), nullable=False, server_default=sa.text("CURRENT_TIMESTAMP")),
        sa.UniqueConstraint("user_id", "project_id"),
    )
    op.create_index("ix_user_project_last_seen_id", "user_project_last_seen", ["id"])

    op.create_table(
        "ai_snapshots",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("project_id", sa.Integer(), sa.ForeignKey("projects.id", ondelete="CASCADE"), nullable=False),
        sa.Column("type", sa.String(30), nullable=False),
        sa.Column("thread_id", sa.Integer(), sa.ForeignKey("threads.id", ondelete="CASCADE"), nullable=True),
        sa.Column("content_json", sa.JSON(), nullable=False),
        sa.Column("created_by_user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=False, server_default=sa.text("CURRENT_TIMESTAMP")),
    )
    op.create_index("ix_ai_snapshots_id", "ai_snapshots", ["id"])
