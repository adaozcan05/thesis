"""
OAuth2 provider configuration for Google and GitHub.
"""
import os
from authlib.integrations.starlette_client import OAuth

oauth = OAuth()

FRONTEND_URL = os.getenv("FRONTEND_URL", "http://localhost:5173")

# --- Google (OpenID Connect) ---
_google_client_id = os.getenv("GOOGLE_CLIENT_ID")
_google_client_secret = os.getenv("GOOGLE_CLIENT_SECRET")

if _google_client_id and _google_client_secret:
    oauth.register(
        name="google",
        client_id=_google_client_id,
        client_secret=_google_client_secret,
        server_metadata_url="https://accounts.google.com/.well-known/openid-configuration",
        client_kwargs={"scope": "openid email profile"},
    )

# --- GitHub ---
_github_client_id = os.getenv("GITHUB_CLIENT_ID")
_github_client_secret = os.getenv("GITHUB_CLIENT_SECRET")

if _github_client_id and _github_client_secret:
    oauth.register(
        name="github",
        client_id=_github_client_id,
        client_secret=_github_client_secret,
        authorize_url="https://github.com/login/oauth/authorize",
        access_token_url="https://github.com/login/oauth/access_token",
        api_base_url="https://api.github.com/",
        client_kwargs={"scope": "user:email"},
    )
