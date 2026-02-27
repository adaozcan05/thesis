"""
Idempotent database migration script.
Run with: python -m app.migrate
"""
import os
import sys

from dotenv import load_dotenv
load_dotenv()

from sqlalchemy import text
from .db import engine


def run_migrations():
    with engine.connect() as conn:
        # --- Users: new columns ---
        conn.execute(text("""
            ALTER TABLE users ADD COLUMN IF NOT EXISTS display_name VARCHAR(200);
        """))
        conn.execute(text("""
            ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_url VARCHAR(500);
        """))
        conn.execute(text("""
            ALTER TABLE users ADD COLUMN IF NOT EXISTS is_global_admin BOOLEAN NOT NULL DEFAULT FALSE;
        """))
        # Make password_hash nullable (for OAuth-only users)
        conn.execute(text("""
            ALTER TABLE users ALTER COLUMN password_hash DROP NOT NULL;
        """))

        # --- OAuthAccount table ---
        conn.execute(text("""
            CREATE TABLE IF NOT EXISTS oauth_accounts (
                id SERIAL PRIMARY KEY,
                user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                provider VARCHAR(20) NOT NULL,
                provider_user_id VARCHAR(255) NOT NULL,
                provider_email VARCHAR(255),
                access_token TEXT,
                refresh_token TEXT,
                created_at TIMESTAMP NOT NULL DEFAULT NOW(),
                UNIQUE (provider, provider_user_id)
            );
        """))
        conn.execute(text("""
            CREATE INDEX IF NOT EXISTS ix_oauth_accounts_user_id ON oauth_accounts(user_id);
        """))

        # --- ProjectInvite table ---
        conn.execute(text("""
            CREATE TABLE IF NOT EXISTS project_invites (
                id SERIAL PRIMARY KEY,
                project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
                email VARCHAR(255) NOT NULL,
                role VARCHAR(20) NOT NULL DEFAULT 'editor',
                token VARCHAR(255) NOT NULL UNIQUE,
                invited_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
                status VARCHAR(20) NOT NULL DEFAULT 'pending',
                created_at TIMESTAMP NOT NULL DEFAULT NOW(),
                expires_at TIMESTAMP NOT NULL
            );
        """))
        conn.execute(text("""
            CREATE INDEX IF NOT EXISTS ix_project_invites_token ON project_invites(token);
        """))
        conn.execute(text("""
            CREATE INDEX IF NOT EXISTS ix_project_invites_email ON project_invites(email);
        """))

        # --- Privacy columns on content tables ---
        for table in ("channels", "documents", "sticky_notes", "tasks"):
            conn.execute(text(f"""
                ALTER TABLE {table} ADD COLUMN IF NOT EXISTS created_by_id INTEGER REFERENCES users(id) ON DELETE SET NULL;
            """))
            conn.execute(text(f"""
                ALTER TABLE {table} ADD COLUMN IF NOT EXISTS is_private BOOLEAN NOT NULL DEFAULT FALSE;
            """))

        # --- Migrate existing "member" roles to "editor" ---
        conn.execute(text("""
            UPDATE project_members SET role = 'editor' WHERE role = 'member';
        """))

        # --- Promote first user to global admin (bootstrap) ---
        conn.execute(text("""
            UPDATE users SET is_global_admin = TRUE
            WHERE id = (SELECT MIN(id) FROM users)
            AND NOT EXISTS (SELECT 1 FROM users WHERE is_global_admin = TRUE);
        """))

        # --- PasswordResetToken table ---
        conn.execute(text("""
            CREATE TABLE IF NOT EXISTS password_reset_tokens (
                id SERIAL PRIMARY KEY,
                user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                token VARCHAR(255) NOT NULL UNIQUE,
                used BOOLEAN NOT NULL DEFAULT FALSE,
                created_at TIMESTAMP NOT NULL DEFAULT NOW(),
                expires_at TIMESTAMP NOT NULL
            );
        """))
        conn.execute(text("""
            CREATE INDEX IF NOT EXISTS ix_password_reset_tokens_token ON password_reset_tokens(token);
        """))

        conn.commit()
        print("Migrations completed successfully.")


if __name__ == "__main__":
    run_migrations()
