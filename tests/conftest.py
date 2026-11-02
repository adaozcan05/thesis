"""
API test setup: a throwaway Postgres database (thesis_test) on the same server
as DATABASE_URL, migrated with Alembic, so tests never touch dev data.

Requires the database from docker-compose.yml to be running. Pure unit tests
(test_portfolio.py) don't use these fixtures.
"""
import os
import uuid

import psycopg2
import pytest
from dotenv import dotenv_values
from sqlalchemy.engine import make_url

TEST_DB = "thesis_test"

_base = make_url(os.environ.get("DATABASE_URL") or dotenv_values(".env")["DATABASE_URL"])
_test_url = _base.set(database=TEST_DB)


def _recreate_test_db():
    conn = psycopg2.connect(host=_base.host, port=_base.port or 5432, user=_base.username,
                            password=_base.password, dbname=_base.database)
    conn.autocommit = True
    with conn.cursor() as cur:
        cur.execute(f"DROP DATABASE IF EXISTS {TEST_DB} WITH (FORCE)")
        cur.execute(f"CREATE DATABASE {TEST_DB}")
    conn.close()


# Must happen before the app is imported: app.db reads DATABASE_URL at import time
_recreate_test_db()
os.environ["DATABASE_URL"] = _test_url.render_as_string(hide_password=False)
os.environ["APP_ENV"] = "development"

from fastapi.testclient import TestClient  # noqa: E402

from app.dependencies import limiter  # noqa: E402
from app.main import app  # noqa: E402


@pytest.fixture(scope="session")
def client():
    with TestClient(app) as c:  # runs the startup hook, which applies migrations
        limiter.enabled = False  # rate limits get their own test
        yield c


class User:
    def __init__(self, client, name):
        self.client = client
        self.email = f"{name}-{uuid.uuid4().hex[:8]}@example.com"
        self.password = "correct-horse-battery"
        r = client.post("/auth/register", json={"email": self.email, "password": self.password, "display_name": name})
        assert r.status_code == 200, r.text
        self.headers = {"Authorization": f"Bearer {r.json()['access_token']}"}
        self.id = client.get("/auth/me", headers=self.headers).json()["id"]

    def get(self, url, **kw):
        return self.client.get(url, headers=self.headers, **kw)

    def post(self, url, **kw):
        return self.client.post(url, headers=self.headers, **kw)

    def patch(self, url, **kw):
        return self.client.patch(url, headers=self.headers, **kw)

    def delete(self, url, **kw):
        return self.client.delete(url, headers=self.headers, **kw)


@pytest.fixture
def make_user(client):
    return lambda name="user": User(client, name)


@pytest.fixture
def fund(make_user):
    """A fund owned by `owner`, with `member` added as an editor and one public pitch."""
    owner, member = make_user("owner"), make_user("member")
    fund_id = owner.post("/projects", json={"name": "Test Fund"}).json()["id"]
    assert owner.post(f"/projects/{fund_id}/members", json={"email": member.email}).status_code == 200
    pitch_id = owner.post(f"/projects/{fund_id}/threads", json={"title": "Acme", "ticker": "ACME"}).json()["id"]
    return {"id": fund_id, "owner": owner, "member": member, "pitch_id": pitch_id}
