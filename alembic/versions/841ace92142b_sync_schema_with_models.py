"""sync schema with models

Brings the schema up to date with app/models.py: access control columns,
item_access, GitHub integration and calendar assignees. Replaces the old
app/migrate.py script.

Databases that already ran app/migrate.py have some of these objects, so
every step checks the live schema first and only creates what is missing.

Revision ID: 841ace92142b
Revises: 6747a8ba0dca
Create Date: 2026-10-19 15:39:54.097949

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '841ace92142b'
down_revision: Union[str, Sequence[str], None] = '6747a8ba0dca'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


ACCESS_TABLES = ("threads", "channels", "documents", "sticky_notes", "tasks")
# Tables that had the old is_private flag, which visibility replaces
PRIVATE_FLAG_TABLES = ("channels", "documents", "sticky_notes", "tasks")


def _tables():
    return set(sa.inspect(op.get_bind()).get_table_names())


def _columns(table):
    return {c["name"] for c in sa.inspect(op.get_bind()).get_columns(table)}


def _indexes(table):
    return {ix["name"] for ix in sa.inspect(op.get_bind()).get_indexes(table)}


def _uniques(table):
    return {
        uc["name"]: tuple(uc["column_names"])
        for uc in sa.inspect(op.get_bind()).get_unique_constraints(table)
    }


def _ensure_index(name, table, columns, unique=False):
    if name not in _indexes(table):
        op.create_index(name, table, columns, unique=unique)


def _ensure_unique(name, table, columns):
    """Create a named unique constraint, replacing an unnamed one on the same columns."""
    existing = _uniques(table)
    if name in existing:
        return
    for other_name, other_cols in existing.items():
        if other_cols == tuple(columns):
            op.drop_constraint(other_name, table, type_="unique")
    op.create_unique_constraint(name, table, columns)


def upgrade() -> None:
    """Upgrade schema."""
    tables = _tables()

    # --- Access control columns ---
    for table in ACCESS_TABLES:
        cols = _columns(table)
        if "visibility" not in cols:
            op.add_column(table, sa.Column("visibility", sa.String(length=20), nullable=False, server_default="all"))
        else:
            op.alter_column(table, "visibility", server_default="all")
        if "edit_permission" not in cols:
            op.add_column(table, sa.Column("edit_permission", sa.String(length=20), nullable=False, server_default="editors"))
        else:
            op.alter_column(table, "edit_permission", server_default="editors")
        if "ai_access" not in cols:
            op.add_column(table, sa.Column("ai_access", sa.Boolean(), nullable=False, server_default=sa.true()))
        else:
            op.alter_column(table, "ai_access", server_default=sa.true())

    # Carry over the deprecated is_private flag
    for table in PRIVATE_FLAG_TABLES:
        if "is_private" in _columns(table):
            op.execute(
                f"UPDATE {table} SET visibility = 'private' "
                f"WHERE is_private = TRUE AND visibility = 'all'"
            )

    # --- item_access (per-item invite lists) ---
    if "item_access" not in tables:
        op.create_table(
            "item_access",
            sa.Column("id", sa.Integer(), nullable=False),
            sa.Column("item_type", sa.String(length=20), nullable=False),
            sa.Column("item_id", sa.Integer(), nullable=False),
            sa.Column("user_id", sa.Integer(), nullable=False),
            sa.Column("permission", sa.String(length=10), nullable=False),
            sa.Column("granted_by", sa.Integer(), nullable=True),
            sa.Column("created_at", sa.DateTime(), nullable=False),
            sa.ForeignKeyConstraint(["granted_by"], ["users.id"], ondelete="SET NULL"),
            sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
            sa.PrimaryKeyConstraint("id"),
            sa.UniqueConstraint("item_type", "item_id", "user_id", name="uq_item_access_item_user"),
        )
    else:
        _ensure_unique("uq_item_access_item_user", "item_access", ["item_type", "item_id", "user_id"])
        # migrate.py's index is covered by the unique constraint above
        if "ix_item_access_item" in _indexes("item_access"):
            op.drop_index("ix_item_access_item", table_name="item_access")
    _ensure_index("ix_item_access_id", "item_access", ["id"])
    _ensure_index("ix_item_access_user", "item_access", ["user_id"])

    # --- GitHub integration ---
    if "github_connections" not in tables:
        op.create_table(
            "github_connections",
            sa.Column("id", sa.Integer(), nullable=False),
            sa.Column("project_id", sa.Integer(), nullable=False),
            sa.Column("repo_owner", sa.String(length=100), nullable=False),
            sa.Column("repo_name", sa.String(length=100), nullable=False),
            sa.Column("access_token", sa.Text(), nullable=False),
            sa.Column("last_synced_at", sa.DateTime(), nullable=True),
            sa.Column("created_at", sa.DateTime(), nullable=False),
            sa.ForeignKeyConstraint(["project_id"], ["projects.id"], ondelete="CASCADE"),
            sa.PrimaryKeyConstraint("id"),
            sa.UniqueConstraint("project_id"),
        )
    _ensure_index("ix_github_connections_id", "github_connections", ["id"])

    if "github_commits" not in tables:
        op.create_table(
            "github_commits",
            sa.Column("id", sa.Integer(), nullable=False),
            sa.Column("project_id", sa.Integer(), nullable=False),
            sa.Column("sha", sa.String(length=40), nullable=False),
            sa.Column("message", sa.Text(), nullable=False),
            sa.Column("author_name", sa.String(length=200), nullable=True),
            sa.Column("author_email", sa.String(length=255), nullable=True),
            sa.Column("committed_at", sa.DateTime(), nullable=False),
            sa.Column("url", sa.String(length=500), nullable=True),
            sa.Column("created_at", sa.DateTime(), nullable=False),
            sa.ForeignKeyConstraint(["project_id"], ["projects.id"], ondelete="CASCADE"),
            sa.PrimaryKeyConstraint("id"),
            sa.UniqueConstraint("project_id", "sha", name="uq_github_commits_project_sha"),
        )
    else:
        # A commit SHA is unique per project, not globally: two projects can track the same repo
        for name, cols in _uniques("github_commits").items():
            if cols == ("sha",):
                op.drop_constraint(name, "github_commits", type_="unique")
        _ensure_unique("uq_github_commits_project_sha", "github_commits", ["project_id", "sha"])
    _ensure_index("ix_github_commits_id", "github_commits", ["id"])
    _ensure_index("ix_github_commits_project_id", "github_commits", ["project_id"])

    # --- Calendar event assignees ---
    if "calendar_event_assignees" not in tables:
        op.create_table(
            "calendar_event_assignees",
            sa.Column("id", sa.Integer(), nullable=False),
            sa.Column("event_id", sa.Integer(), nullable=False),
            sa.Column("user_id", sa.Integer(), nullable=False),
            sa.ForeignKeyConstraint(["event_id"], ["calendar_events.id"], ondelete="CASCADE"),
            sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
            sa.PrimaryKeyConstraint("id"),
            sa.UniqueConstraint("event_id", "user_id"),
        )
    _ensure_index("ix_calendar_event_assignees_id", "calendar_event_assignees", ["id"])

    # --- migrate.py re-created this index after 432543887488 dropped it ---
    if "ix_oauth_accounts_user_id" in _indexes("oauth_accounts"):
        op.drop_index("ix_oauth_accounts_user_id", table_name="oauth_accounts")

    # --- users.email: the unique index ix_users_email already enforces this ---
    if "users_email_key" in _uniques("users"):
        op.drop_constraint("users_email_key", "users", type_="unique")

    # --- Data fixes carried over from app/migrate.py ---
    op.execute("UPDATE project_members SET role = 'editor' WHERE role = 'member'")
    op.execute(
        "UPDATE users SET is_global_admin = TRUE "
        "WHERE id = (SELECT MIN(id) FROM users) "
        "AND NOT EXISTS (SELECT 1 FROM users WHERE is_global_admin = TRUE)"
    )


def downgrade() -> None:
    """Downgrade schema."""
    op.create_unique_constraint("users_email_key", "users", ["email"])
    op.drop_table("calendar_event_assignees")
    op.drop_table("github_commits")
    op.drop_table("github_connections")
    op.drop_table("item_access")
    for table in reversed(ACCESS_TABLES):
        op.drop_column(table, "ai_access")
        op.drop_column(table, "edit_permission")
        op.drop_column(table, "visibility")
