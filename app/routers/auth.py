import logging
import secrets
from datetime import datetime, timedelta

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import RedirectResponse
from sqlalchemy.orm import Session
from typing import List

from ..auth import (
    hash_password, verify_password, create_access_token,
    get_current_user, get_db,
)
from .. import config, models, schemas
from ..dependencies import limiter
from ..config import FRONTEND_URL
from ..oauth import oauth
from ..services.mailer import send_email

logger = logging.getLogger(__name__)

router = APIRouter(tags=["auth"])


@router.post("/auth/register", response_model=schemas.TokenResponse)
@limiter.limit("5/minute")
def register(request: Request, payload: schemas.RegisterRequest, db: Session = Depends(get_db)):
    existing = db.query(models.User).filter(models.User.email == payload.email).first()
    if existing:
        raise HTTPException(status_code=409, detail="Email already registered")
    user = models.User(
        email=payload.email,
        password_hash=hash_password(payload.password),
        display_name=payload.display_name or None,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    token = create_access_token(user.id, user.email)
    return schemas.TokenResponse(access_token=token)


@router.post("/auth/login", response_model=schemas.TokenResponse)
@limiter.limit("10/minute")
def login(request: Request, payload: schemas.LoginRequest, db: Session = Depends(get_db)):
    user = db.query(models.User).filter(models.User.email == payload.email).first()
    if not user or not user.password_hash or not verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Invalid email or password")
    token = create_access_token(user.id, user.email)
    return schemas.TokenResponse(access_token=token)


@router.get("/auth/me", response_model=schemas.UserOut)
def get_me(request: Request, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    oauth_providers = [
        oa.provider for oa in
        db.query(models.OAuthAccount.provider).filter(models.OAuthAccount.user_id == current_user.id).all()
    ]
    return schemas.UserOut(
        id=current_user.id,
        email=current_user.email,
        display_name=current_user.display_name,
        avatar_url=current_user.avatar_url,
        is_global_admin=current_user.is_global_admin,
        has_password=current_user.password_hash is not None,
        oauth_providers=oauth_providers,
        created_at=current_user.created_at,
    )


@router.put("/auth/password")
def change_password(request: Request, payload: schemas.ChangePasswordRequest, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    if not current_user.password_hash or not verify_password(payload.current_password, current_user.password_hash):
        raise HTTPException(status_code=400, detail="Current password is incorrect")
    current_user.password_hash = hash_password(payload.new_password)
    db.commit()
    return {"detail": "Password changed successfully"}


@router.post("/auth/set-password")
def set_password(request: Request, payload: schemas.SetPasswordRequest, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Set password for OAuth-only users who don't have one yet."""
    if current_user.password_hash:
        raise HTTPException(status_code=400, detail="Password already set. Use change-password instead.")
    current_user.password_hash = hash_password(payload.new_password)
    db.commit()
    return {"detail": "Password set successfully"}


@router.post("/auth/forgot-password")
@limiter.limit("5/minute")
def forgot_password(request: Request, payload: schemas.ForgotPasswordRequest, db: Session = Depends(get_db)):
    """Email a password reset link.

    The response is identical whether or not the email is registered, and it
    never contains the token: only the inbox owner may receive it.
    """
    generic = {"detail": "If that email is registered, we've sent a reset link."}
    user = db.query(models.User).filter(models.User.email == payload.email).first()
    if not user or not user.password_hash:
        return generic

    # Invalidate any existing unused tokens for this user
    db.query(models.PasswordResetToken).filter(
        models.PasswordResetToken.user_id == user.id,
        models.PasswordResetToken.used == False,
    ).delete()

    token = secrets.token_urlsafe(32)
    db.add(models.PasswordResetToken(user_id=user.id, token=token, expires_at=datetime.utcnow() + timedelta(hours=1)))
    db.commit()

    link = f"{config.FRONTEND_URL}/?reset_token={token}"
    sent = send_email(
        user.email, "Reset your Thesis password",
        f"Someone asked to reset the password for your Thesis account.\n\n"
        f"Reset it here (the link works for 1 hour):\n{link}\n\n"
        f"If this wasn't you, ignore this email: your password hasn't changed.",
    )
    if not sent:
        if config.IS_PRODUCTION:
            logger.error("Password reset requested but email isn't configured (SMTP_HOST)")
        else:
            # Development only: the server log is visible to the developer, never to the requester
            logger.warning("DEV ONLY - password reset link for %s: %s", user.email, link)
    return generic


@router.post("/auth/reset-password")
@limiter.limit("10/minute")
def reset_password(request: Request, payload: schemas.ResetPasswordRequest, db: Session = Depends(get_db)):
    """Use a reset token to set a new password."""
    reset = db.query(models.PasswordResetToken).filter(
        models.PasswordResetToken.token == payload.token,
        models.PasswordResetToken.used == False,
    ).first()
    if not reset:
        raise HTTPException(status_code=400, detail="Invalid or expired reset token")
    if reset.expires_at < datetime.utcnow():
        raise HTTPException(status_code=400, detail="Reset token has expired")

    reset.user.password_hash = hash_password(payload.new_password)
    reset.used = True
    db.commit()
    return {"detail": "Password reset successfully. You can now log in."}


# ==================== OAUTH ====================

def _find_or_create_oauth_user(provider: str, provider_user_id: str, email: str, name: str | None, avatar: str | None, db: Session) -> models.User:
    """Find existing OAuth account, link by verified email, or create new user.

    Provider access tokens aren't stored: the app only needs the identity.
    """
    oauth_account = (
        db.query(models.OAuthAccount)
        .filter(models.OAuthAccount.provider == provider, models.OAuthAccount.provider_user_id == provider_user_id)
        .first()
    )
    if oauth_account:
        return oauth_account.user

    user = db.query(models.User).filter(models.User.email == email).first()
    if not user:
        user = models.User(
            email=email,
            display_name=name,
            avatar_url=avatar,
        )
        db.add(user)
        db.flush()

    new_oauth = models.OAuthAccount(
        user_id=user.id,
        provider=provider,
        provider_user_id=provider_user_id,
        provider_email=email,
    )
    db.add(new_oauth)

    if not user.display_name and name:
        user.display_name = name
    if not user.avatar_url and avatar:
        user.avatar_url = avatar

    db.commit()
    db.refresh(user)
    return user


def _login_redirect(user: models.User) -> RedirectResponse:
    """Back to the app with the login token in the URL fragment, which isn't sent to servers or logged."""
    return RedirectResponse(f"{FRONTEND_URL}/#token={create_access_token(user.id, user.email)}")


@router.get("/auth/google")
async def google_login(request: Request):
    if not hasattr(oauth, "google"):
        raise HTTPException(status_code=501, detail="Google OAuth is not configured")
    redirect_uri = str(request.url_for("google_callback"))
    return await oauth.google.authorize_redirect(request, redirect_uri)


@router.get("/auth/google/callback")
async def google_callback(request: Request, db: Session = Depends(get_db)):
    if not hasattr(oauth, "google"):
        raise HTTPException(status_code=501, detail="Google OAuth is not configured")
    token_data = await oauth.google.authorize_access_token(request)
    userinfo = token_data.get("userinfo", {})
    email = userinfo.get("email")
    # An unverified email could belong to someone else's account here, so refuse it
    if not email or not userinfo.get("email_verified"):
        raise HTTPException(status_code=400, detail="Your Google account needs a verified email address")
    user = _find_or_create_oauth_user(
        provider="google",
        provider_user_id=userinfo.get("sub", ""),
        email=email,
        name=userinfo.get("name"),
        avatar=userinfo.get("picture"),
        db=db,
    )
    return _login_redirect(user)


@router.get("/auth/github")
async def github_login(request: Request):
    if not hasattr(oauth, "github"):
        raise HTTPException(status_code=501, detail="GitHub OAuth is not configured")
    redirect_uri = str(request.url_for("github_callback"))
    return await oauth.github.authorize_redirect(request, redirect_uri)


@router.get("/auth/github/callback")
async def github_callback(request: Request, db: Session = Depends(get_db)):
    if not hasattr(oauth, "github"):
        raise HTTPException(status_code=501, detail="GitHub OAuth is not configured")
    token_data = await oauth.github.authorize_access_token(request)
    resp = await oauth.github.get("user", token=token_data)
    profile = resp.json()
    # The public profile email isn't necessarily verified; use the primary verified one
    emails_resp = await oauth.github.get("user/emails", token=token_data)
    email = next((e["email"] for e in emails_resp.json() if e.get("primary") and e.get("verified")), None)
    if not email:
        raise HTTPException(status_code=400, detail="Your GitHub account needs a verified primary email address")
    user = _find_or_create_oauth_user(
        provider="github",
        provider_user_id=str(profile.get("id", "")),
        email=email,
        name=profile.get("name") or profile.get("login"),
        avatar=profile.get("avatar_url"),
        db=db,
    )
    return _login_redirect(user)


@router.get("/auth/providers")
def get_auth_providers():
    """Return which OAuth providers are configured (public endpoint)."""
    return {
        "google": hasattr(oauth, "google"),
        "github": hasattr(oauth, "github"),
    }


@router.get("/auth/me/invites", response_model=List[schemas.InviteOut])
def get_my_invites(request: Request, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    invites = (
        db.query(models.ProjectInvite)
        .filter(
            models.ProjectInvite.email == current_user.email,
            models.ProjectInvite.status == "pending",
        )
        .order_by(models.ProjectInvite.created_at.desc())
        .all()
    )
    return invites
