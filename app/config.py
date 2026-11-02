"""
App settings from environment variables. Required secrets fail fast at startup
(REQUIREMENTS.md §3) instead of falling back to a public default.
"""
import os
import sys

from dotenv import load_dotenv

load_dotenv()

APP_ENV = os.getenv("APP_ENV", "development")  # "development" or "production"
IS_PRODUCTION = APP_ENV == "production"
FRONTEND_URL = os.getenv("FRONTEND_URL", "http://localhost:5173").rstrip("/")
# Comma-separated list of browser origins allowed to call the API
CORS_ORIGINS = [o.strip() for o in os.getenv("CORS_ORIGINS", FRONTEND_URL).split(",") if o.strip()]

_WEAK_SECRETS = {"", "dev-secret-change-me", "change-me-in-production", "changeme", "secret"}


def _require_secret(name: str) -> str:
    value = os.getenv(name, "")
    if value in _WEAK_SECRETS or len(value) < 32:
        print(f"ERROR: {name} must be set to a random value of at least 32 characters.")
        print('Generate one with: python -c "import secrets; print(secrets.token_urlsafe(48))"')
        sys.exit(1)
    return value


JWT_SECRET = _require_secret("JWT_SECRET")
SESSION_SECRET = _require_secret("SESSION_SECRET")

# Optional: outgoing email (password resets). Without it, development prints reset links to the server log.
SMTP_HOST = os.getenv("SMTP_HOST")
SMTP_PORT = int(os.getenv("SMTP_PORT", "587"))
SMTP_USER = os.getenv("SMTP_USER")
SMTP_PASSWORD = os.getenv("SMTP_PASSWORD")
MAIL_FROM = os.getenv("MAIL_FROM", SMTP_USER or "no-reply@localhost")
