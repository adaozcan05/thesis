import secrets
from datetime import datetime, timedelta

from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy.orm import Session
from typing import List

from ..auth import (
    hash_password, verify_password, create_access_token,
    get_current_user, get_db,
)
from .. import models, schemas
from ..oauth import oauth, FRONTEND_URL

router = APIRouter(tags=["auth"])


@router.post("/auth/register", response_model=schemas.TokenResponse)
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
def forgot_password(payload: schemas.ForgotPasswordRequest, db: Session = Depends(get_db)):
    """Generate a password reset token. Returns the reset link directly (no email needed)."""
    user = db.query(models.User).filter(models.User.email == payload.email).first()
    # Always return 200 to avoid leaking which emails are registered
    if not user or not user.password_hash:
        return {"detail": "If that email exists, a reset link has been generated.", "reset_token": None}

    # Invalidate any existing unused tokens for this user
    db.query(models.PasswordResetToken).filter(
        models.PasswordResetToken.user_id == user.id,
        models.PasswordResetToken.used == False,
    ).delete()

    token = secrets.token_urlsafe(32)
    reset = models.PasswordResetToken(
        user_id=user.id,
        token=token,
        expires_at=datetime.utcnow() + timedelta(hours=1),
    )
    db.add(reset)
    db.commit()

    # In production you'd send an email. For now return the token directly.
    return {"detail": "Reset link generated.", "reset_token": token}


@router.post("/auth/reset-password")
def reset_password(payload: schemas.ResetPasswordRequest, db: Session = Depends(get_db)):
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

def _find_or_create_oauth_user(provider: str, provider_user_id: str, email: str, name: str | None, avatar: str | None, access_token: str | None, refresh_token: str | None, db: Session) -> models.User:
    """Find existing OAuth account, link by email, or create new user."""
    oauth_account = (
        db.query(models.OAuthAccount)
        .filter(models.OAuthAccount.provider == provider, models.OAuthAccount.provider_user_id == provider_user_id)
        .first()
    )
    if oauth_account:
        oauth_account.access_token = access_token
        oauth_account.refresh_token = refresh_token
        db.commit()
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
        access_token=access_token,
        refresh_token=refresh_token,
    )
    db.add(new_oauth)

    if not user.display_name and name:
        user.display_name = name
    if not user.avatar_url and avatar:
        user.avatar_url = avatar

    db.commit()
    db.refresh(user)
    return user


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
    if not email:
        raise HTTPException(status_code=400, detail="Could not get email from Google")
    user = _find_or_create_oauth_user(
        provider="google",
        provider_user_id=userinfo.get("sub", ""),
        email=email,
        name=userinfo.get("name"),
        avatar=userinfo.get("picture"),
        access_token=token_data.get("access_token"),
        refresh_token=token_data.get("refresh_token"),
        db=db,
    )
    jwt_token = create_access_token(user.id, user.email)
    from fastapi.responses import RedirectResponse
    return RedirectResponse(f"{FRONTEND_URL}?token={jwt_token}")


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
    email = profile.get("email")
    if not email:
        emails_resp = await oauth.github.get("user/emails", token=token_data)
        emails = emails_resp.json()
        for e in emails:
            if e.get("primary") and e.get("verified"):
                email = e["email"]
                break
    if not email:
        raise HTTPException(status_code=400, detail="Could not get email from GitHub")
    user = _find_or_create_oauth_user(
        provider="github",
        provider_user_id=str(profile.get("id", "")),
        email=email,
        name=profile.get("name") or profile.get("login"),
        avatar=profile.get("avatar_url"),
        access_token=token_data.get("access_token"),
        refresh_token=token_data.get("refresh_token"),
        db=db,
    )
    jwt_token = create_access_token(user.id, user.email)
    from fastapi.responses import RedirectResponse
    return RedirectResponse(f"{FRONTEND_URL}?token={jwt_token}")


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
