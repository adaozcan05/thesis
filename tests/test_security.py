"""
Regression tests for the security review findings. Each test tries the attack
that used to work and asserts it now fails.
"""
import base64
import json
import logging
import os
import subprocess
import sys
from datetime import datetime, timedelta

from jose import jwt

from app.dependencies import limiter


def _private_channel(fund):
    """A channel only the owner (and admins) can see, with one message in it."""
    owner = fund["owner"]
    ch = owner.post(f"/threads/{fund['pitch_id']}/channels", json={"name": "Owner only", "type": "note"}).json()
    r = owner.patch(f"/channels/{ch['id']}/permissions", json={"visibility": "private"})
    assert r.status_code == 200, r.text
    msg = owner.post(f"/channels/{ch['id']}/messages", json={"content": "Secret: we are selling ACME"}).json()[0]
    return ch["id"], msg["id"]


# --- Password reset (was: anyone could take over any account) ---

def test_forgot_password_never_returns_the_token(fund, client, caplog):
    owner = fund["owner"]
    with caplog.at_level(logging.WARNING):
        known = client.post("/auth/forgot-password", json={"email": owner.email})
    unknown = client.post("/auth/forgot-password", json={"email": "nobody@example.com"})
    assert known.status_code == unknown.status_code == 200
    assert known.json() == unknown.json()  # doesn't reveal whether the email is registered
    assert "reset_token" not in known.text
    # In development the link goes to the server log, which only the developer sees
    assert any("reset_token=" in rec.getMessage() for rec in caplog.records)


def test_reset_link_from_the_log_works_once(fund, client, caplog):
    owner = fund["owner"]
    with caplog.at_level(logging.WARNING):
        client.post("/auth/forgot-password", json={"email": owner.email})
    link = next(r.getMessage() for r in caplog.records if "reset_token=" in r.getMessage())
    token = link.split("reset_token=")[1].strip()
    assert client.post("/auth/reset-password", json={"token": token, "new_password": "a-new-long-password"}).status_code == 200
    assert client.post("/auth/reset-password", json={"token": token, "new_password": "another-password-1"}).status_code == 400
    assert client.post("/auth/login", json={"email": owner.email, "password": "a-new-long-password"}).status_code == 200


# --- Tokens and secrets ---

def test_forged_or_unsigned_tokens_are_rejected(fund, client):
    claims = {"sub": str(fund["owner"].id), "exp": datetime.utcnow() + timedelta(hours=1)}
    forged = jwt.encode(claims, "dev-secret-change-me", algorithm="HS256")  # the old public default

    def b64(obj):
        return base64.urlsafe_b64encode(json.dumps(obj).encode()).rstrip(b"=").decode()

    # "alg": "none" means no signature at all; it must never be accepted
    unsigned = f"{b64({'alg': 'none', 'typ': 'JWT'})}.{b64({'sub': str(fund['owner'].id), 'exp': 9999999999})}."
    for token in (forged, unsigned):
        assert client.get("/auth/me", headers={"Authorization": f"Bearer {token}"}).status_code == 401


def test_app_refuses_to_start_with_a_weak_secret():
    env = {**os.environ, "JWT_SECRET": "dev-secret-change-me"}
    r = subprocess.run([sys.executable, "-c", "import app.config"], env=env, capture_output=True, text=True)
    assert r.returncode != 0 and "JWT_SECRET" in r.stdout


# --- Private items (was: visible through side doors) ---

def test_private_channel_is_hidden_from_other_members(fund):
    member = fund["member"]
    channel_id, message_id = _private_channel(fund)
    assert member.get(f"/channels/{channel_id}/messages").status_code in (403, 404)
    # used to return the private thread and channel titles to any member
    assert member.get(f"/messages/{message_id}/context").status_code in (403, 404)
    assert fund["owner"].get(f"/messages/{message_id}/context").status_code == 200


def test_ai_context_excludes_items_the_user_cannot_see(fund):
    """The streaming AI chat used to build its context without the user, so it read private channels."""
    from app import models
    from app.access import load_user_grants
    from app.db import SessionLocal
    from app.services.ai_service import build_shared_context

    channel_id, _ = _private_channel(fund)
    member = fund["member"]
    public = member.post(f"/threads/{fund['pitch_id']}/channels", json={"name": "Team", "type": "note"}).json()
    db = SessionLocal()
    try:
        user = db.get(models.User, member.id)
        membership = db.query(models.ProjectMember).filter_by(project_id=fund["id"], user_id=member.id).first()
        ctx = build_shared_context(public["id"], fund["id"], db, user=user, membership=membership,
                                   grants=load_user_grants(db, member.id))
    finally:
        db.close()
    assert "selling ACME" not in ctx


def test_insight_extraction_only_reads_shared_channels(fund):
    from app.db import SessionLocal
    from app.services.ai_service import get_project_messages

    _private_channel(fund)
    db = SessionLocal()
    try:
        shared = get_project_messages(fund["id"], db, shared_only=True)
    finally:
        db.close()
    assert all("selling ACME" not in m.content for m in shared)


def test_cannot_add_items_to_a_pitch_you_cannot_see(fund):
    owner, member = fund["owner"], fund["member"]
    secret = owner.post(f"/projects/{fund['id']}/threads", json={"title": "Secret idea"}).json()
    owner.patch(f"/threads/{secret['id']}/permissions", json={"visibility": "private"})
    assert member.post(f"/threads/{secret['id']}/tasks", json={"title": "x"}).status_code in (403, 404)
    assert member.post(f"/threads/{secret['id']}/channels", json={"name": "x", "type": "note"}).status_code in (403, 404)


# --- Messages (was: any editor could edit or delete anyone's) ---

def test_only_the_author_edits_and_admins_or_author_delete(fund):
    owner, member = fund["owner"], fund["member"]
    ch = owner.post(f"/threads/{fund['pitch_id']}/channels", json={"name": "Chat", "type": "note"}).json()
    owners_msg = owner.post(f"/channels/{ch['id']}/messages", json={"content": "Owner's view"}).json()[0]
    members_msg = member.post(f"/channels/{ch['id']}/messages", json={"content": "Member's view"}).json()[0]

    assert member.patch(f"/messages/{owners_msg['id']}", json={"content": "rewritten"}).status_code == 403
    assert member.delete(f"/messages/{owners_msg['id']}").status_code == 403
    assert member.patch(f"/messages/{members_msg['id']}", json={"content": "edited"}).status_code == 200
    assert owner.delete(f"/messages/{members_msg['id']}").status_code == 204  # owner is an admin


# --- Members and invites ---

def test_user_search_does_not_list_strangers(fund, make_user):
    stranger = make_user("stranger")
    member = fund["member"]
    partial = member.get("/users/search", params={"q": "stranger"}).json()
    assert stranger.email not in [u["email"] for u in partial]
    exact = member.get("/users/search", params={"q": stranger.email}).json()
    assert [u["email"] for u in exact] == [stranger.email]  # inviting by exact address still works
    colleague = member.get("/users/search", params={"q": "owner"}).json()
    assert fund["owner"].email in [u["email"] for u in colleague]


def test_invite_only_works_for_the_invited_address(fund, make_user):
    owner = fund["owner"]
    invited, someone_else = make_user("invited"), make_user("intruder")
    token = owner.post(f"/projects/{fund['id']}/invites", json={"email": invited.email}).json()["token"]
    assert someone_else.post(f"/invites/{token}/accept").status_code == 403
    assert invited.post(f"/invites/{token}/accept").status_code == 200


def test_admins_cannot_demote_or_remove_other_admins(fund, make_user):
    owner = fund["owner"]
    admin_a, admin_b = make_user("admin-a"), make_user("admin-b")
    members = {}
    for u in (admin_a, admin_b):
        owner.post(f"/projects/{fund['id']}/members", json={"email": u.email})
    for m in owner.get(f"/projects/{fund['id']}/members").json():
        members[m["email"]] = m["id"]
    for u in (admin_a, admin_b):
        assert owner.patch(f"/projects/{fund['id']}/members/{members[u.email]}/role", json={"role": "admin"}).status_code == 200
    assert admin_a.patch(f"/projects/{fund['id']}/members/{members[admin_b.email]}/role", json={"role": "viewer"}).status_code == 403
    assert admin_a.delete(f"/projects/{fund['id']}/members/{members[admin_b.email]}").status_code == 403


def test_pitch_owner_must_be_a_fund_member(fund, make_user):
    outsider = make_user("outsider")
    r = fund["owner"].patch(f"/threads/{fund['pitch_id']}", json={"owner_id": outsider.id})
    assert r.status_code == 422


# --- Platform ---

def test_login_is_rate_limited(client):
    limiter.enabled = True
    limiter.reset()
    try:
        codes = [client.post("/auth/login", json={"email": "x@example.com", "password": "wrong"}).status_code
                 for _ in range(12)]
    finally:
        limiter.enabled = False
    assert codes[:10] == [401] * 10
    assert codes[10] == 429


def test_security_headers(client):
    r = client.get("/auth/providers")
    assert r.headers["X-Content-Type-Options"] == "nosniff"
    assert r.headers["X-Frame-Options"] == "DENY"
