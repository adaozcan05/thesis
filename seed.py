"""
Seed script — populates a Project Brain instance with realistic test data.

Usage:
  python seed.py                    # uses default http://localhost:8000
  python seed.py http://localhost:8000

Requires: pip install httpx  (or requests — this uses httpx)
"""

import sys
import httpx

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:8000"
EMAIL = "demo@projectbrain.dev"
PASSWORD = "demo1234"
DISPLAY_NAME = "Ada Ozcan"

client = httpx.Client(base_url=BASE, timeout=30)


def auth_header(token):
    return {"Authorization": f"Bearer {token}"}


def register_or_login():
    """Register a new user, or login if they already exist."""
    r = client.post("/auth/register", json={
        "email": EMAIL, "password": PASSWORD, "display_name": DISPLAY_NAME
    })
    if r.status_code in (200, 201):
        print(f"  Registered {EMAIL}")
        return r.json()["access_token"]

    # Already exists — login
    r = client.post("/auth/login", json={"email": EMAIL, "password": PASSWORD})
    r.raise_for_status()
    print(f"  Logged in as {EMAIL}")
    return r.json()["access_token"]


def create_project(h, name):
    r = client.post("/projects", json={"name": name}, headers=h)
    r.raise_for_status()
    p = r.json()
    print(f"  Project: {p['name']} (id={p['id']})")
    return p["id"]


def create_thread(h, project_id, title):
    r = client.post(f"/projects/{project_id}/threads", json={"title": title}, headers=h)
    r.raise_for_status()
    t = r.json()
    print(f"    Thread: {t['title']} (id={t['id']})")
    return t["id"]


def update_thread(h, thread_id, **kwargs):
    r = client.patch(f"/threads/{thread_id}", json=kwargs, headers=h)
    r.raise_for_status()


def create_task(h, thread_id, title, done=False, due_date=None):
    body = {"title": title}
    if due_date:
        body["due_date"] = due_date
    r = client.post(f"/threads/{thread_id}/tasks", json=body, headers=h)
    r.raise_for_status()
    task = r.json()
    if done:
        client.patch(f"/tasks/{task['id']}", json={"done": True}, headers=h)
    return task["id"]


def create_channel(h, thread_id, name, ch_type="ai_chat"):
    r = client.post(f"/threads/{thread_id}/channels", json={"name": name, "type": ch_type}, headers=h)
    r.raise_for_status()
    ch = r.json()
    return ch["id"]


def create_message(h, channel_id, content):
    """Send a message. For ai_chat channels, this triggers AI response — use 'note' type to skip."""
    r = client.post(f"/channels/{channel_id}/messages", json={"content": content}, headers=h)
    r.raise_for_status()


def create_document(h, thread_id, title, content=""):
    r = client.post(f"/threads/{thread_id}/documents", json={"title": title}, headers=h)
    r.raise_for_status()
    doc = r.json()
    if content:
        client.patch(f"/documents/{doc['id']}", json={"content": content}, headers=h)
    return doc["id"]


def create_note(h, thread_id, text, color="yellow"):
    r = client.post(f"/threads/{thread_id}/sticky-notes", json={"content": text, "color": color}, headers=h)
    r.raise_for_status()
    return r.json()["id"]


def seed():
    print("\n=== Project Brain Seed ===\n")

    # 1. Auth
    print("[Auth]")
    token = register_or_login()
    h = auth_header(token)

    # 2. Create project
    print("\n[Project]")
    pid = create_project(h, "Cortex Platform")

    # ─── Thread 1: Active with progress ───
    print("\n[Thread 1 — Active]")
    t1 = create_thread(h, pid, "User Authentication System")
    update_thread(h, t1, next_step="Implement refresh token rotation and session invalidation", status="active")
    create_task(h, t1, "Set up JWT token generation", done=True)
    create_task(h, t1, "Build login & register endpoints", done=True)
    create_task(h, t1, "Add password hashing with bcrypt", done=True)
    create_task(h, t1, "Implement refresh token rotation", done=False, due_date="2026-04-02")
    create_task(h, t1, "Add OAuth2 Google provider", done=False, due_date="2026-04-05")
    create_task(h, t1, "Write auth middleware tests", done=False)
    ch1 = create_channel(h, t1, "Auth Discussion", "note")
    create_message(h, ch1, "We should use RS256 for JWT signing instead of HS256 for better security in production.")
    create_message(h, ch1, "Agreed. I'll update the token service to use asymmetric keys.")
    create_message(h, ch1, "Also, we need to handle token refresh gracefully on the frontend — silent refresh pattern.")
    create_document(h, t1, "Auth Architecture", "# Authentication Architecture\n\n## Overview\nJWT-based auth with refresh tokens.\n\n## Token Flow\n1. User logs in → receives access_token (15min) + refresh_token (7d)\n2. Access token expires → frontend calls /auth/refresh\n3. Refresh token rotated on each use\n\n## Security\n- Passwords hashed with bcrypt (12 rounds)\n- Tokens signed with RS256\n- Refresh tokens stored in httpOnly cookies")
    create_note(h, t1, "Remember to add rate limiting to login endpoint", "yellow")
    create_note(h, t1, "Check OWASP auth best practices before launch", "blue")

    # ─── Thread 2: Blocked ───
    print("\n[Thread 2 — Blocked]")
    t2 = create_thread(h, pid, "Real-time Collaboration Engine")
    update_thread(h, t2,
        status="blocked",
        blocker_reason="WebSocket infrastructure not provisioned yet — waiting on DevOps",
        next_step="Set up WebSocket gateway on AWS API Gateway"
    )
    create_task(h, t2, "Design WebSocket message protocol", done=True)
    create_task(h, t2, "Implement presence tracking", done=False)
    create_task(h, t2, "Build conflict resolution for concurrent edits", done=False, due_date="2026-04-10")
    create_task(h, t2, "Add typing indicators", done=False)
    ch2 = create_channel(h, t2, "Collab Architecture", "note")
    create_message(h, ch2, "CRDTs might be overkill for our use case. OT (Operational Transform) could work for document editing.")
    create_message(h, ch2, "Let's use Yjs for CRDT — it has good WebSocket bindings and is battle-tested.")
    create_document(h, t2, "WebSocket Protocol Spec", "# WebSocket Protocol\n\n## Message Types\n- `presence:join` — user connects\n- `presence:leave` — user disconnects\n- `doc:update` — document change (CRDT delta)\n- `cursor:move` — cursor position broadcast\n- `typing:start` / `typing:stop`\n\n## Channels\nEach thread has its own WS channel. Presence is scoped to project level.")
    create_note(h, t2, "BLOCKED: Need WebSocket infra from DevOps", "pink")

    # ─── Thread 3: Done ───
    print("\n[Thread 3 — Done]")
    t3 = create_thread(h, pid, "Landing Page & Marketing Site")
    update_thread(h, t3, status="done", next_step=None)
    create_task(h, t3, "Design hero section", done=True)
    create_task(h, t3, "Build responsive navbar", done=True)
    create_task(h, t3, "Create pricing page", done=True)
    create_task(h, t3, "Add testimonials section", done=True)
    create_task(h, t3, "SEO optimization & meta tags", done=True)
    ch3 = create_channel(h, t3, "Design Review", "note")
    create_message(h, ch3, "Final version looks great. The gradient on the hero section really pops.")
    create_document(h, t3, "Launch Checklist", "# Launch Checklist\n\n- [x] Domain configured\n- [x] SSL certificate\n- [x] Analytics installed\n- [x] Social meta tags\n- [x] Performance audit passed\n- [x] Mobile responsive verified")

    # ─── Thread 4: Active, early stage ───
    print("\n[Thread 4 — Active, early]")
    t4 = create_thread(h, pid, "AI-Powered Project Insights")
    update_thread(h, t4, next_step="Build embedding pipeline for message history")
    create_task(h, t4, "Design 'Ask the Project' prompt template", done=True)
    create_task(h, t4, "Implement RAG with pgvector", done=False, due_date="2026-04-08")
    create_task(h, t4, "Build project snapshot generator", done=False)
    create_task(h, t4, "Add confidence scoring to AI responses", done=False)
    ch4 = create_channel(h, t4, "AI Strategy", "note")
    create_message(h, ch4, "We should chunk messages by conversation turn, not fixed token windows. Better semantic coherence.")
    create_message(h, ch4, "For the snapshot feature, we can summarize all threads + tasks into a structured JSON that the AI can reason over.")
    create_document(h, t4, "RAG Pipeline Design", "# RAG Pipeline\n\n## Embedding\n- Model: text-embedding-3-small\n- Chunk size: ~500 tokens\n- Store in pgvector\n\n## Retrieval\n- Top-k: 8 chunks\n- Reranking with cross-encoder\n- Filter by project scope\n\n## Generation\n- GPT-4o with citations\n- Structured output for confidence scores")
    create_note(h, t4, "Explore a stronger model for better reasoning quality", "green")
    create_note(h, t4, "pgvector extension needs to be enabled in production DB", "yellow")

    # ─── Thread 5: Active, design focused ───
    print("\n[Thread 5 — Active, design]")
    t5 = create_thread(h, pid, "Design System & Component Library")
    update_thread(h, t5, next_step="Finalize dark mode color tokens and publish to Figma")
    create_task(h, t5, "Define color token system", done=True)
    create_task(h, t5, "Create typography scale", done=True)
    create_task(h, t5, "Build Button component variants", done=True)
    create_task(h, t5, "Build Input & Form components", done=False, due_date="2026-04-03")
    create_task(h, t5, "Create Modal & Drawer components", done=False)
    create_task(h, t5, "Document all components in Storybook", done=False)
    ch5 = create_channel(h, t5, "Design Tokens", "note")
    create_message(h, ch5, "Using Material Design 3 color system as our base, with custom tertiary palette (#9093ff).")
    create_message(h, ch5, "Font pairing: Manrope for headlines, Inter for body. Both variable fonts.")
    create_document(h, t5, "Color Tokens", "# Color Tokens\n\n## Surface\n- `--bg`: #0e0e10\n- `--surface`: #131316\n- `--surface-2`: #19191d\n- `--surface-3`: #25252b\n\n## Accent\n- `--tertiary`: #9093ff\n- `--error`: #ee7d77\n- `--outline`: #75757c\n\n## Text\n- `--text`: #e7e4ec\n- `--text-secondary`: #acaab1\n- `--text-dim`: #75757c")
    create_note(h, t5, "Stitch AI generates great starting points for component layouts", "blue")

    # ─── Thread 6: Blocked, critical ───
    print("\n[Thread 6 — Blocked, critical]")
    t6 = create_thread(h, pid, "Database Migration Strategy")
    update_thread(h, t6,
        status="blocked",
        blocker_reason="Current Base.metadata.create_all() approach won't scale — need Alembic setup before any schema changes",
        next_step="Initialize Alembic and create initial migration from current schema"
    )
    create_task(h, t6, "Install and configure Alembic", done=False, due_date="2026-03-28")
    create_task(h, t6, "Generate initial migration from existing models", done=False)
    create_task(h, t6, "Test migration rollback procedure", done=False)
    create_task(h, t6, "Document migration workflow for team", done=False)
    create_note(h, t6, "CRITICAL: Do not change models.py until Alembic is set up", "pink")
    create_note(h, t6, "Backup production DB before first migration run", "pink")

    # ─── Thread 7: Active, API ───
    print("\n[Thread 7 — Active, API]")
    t7 = create_thread(h, pid, "Public API & Developer SDK")
    update_thread(h, t7, next_step="Draft OpenAPI spec and generate TypeScript SDK")
    create_task(h, t7, "Design API versioning strategy", done=True)
    create_task(h, t7, "Create API key management system", done=False)
    create_task(h, t7, "Build rate limiter middleware", done=False, due_date="2026-04-12")
    create_task(h, t7, "Generate TypeScript SDK from OpenAPI", done=False)
    create_task(h, t7, "Write developer documentation", done=False)
    ch7 = create_channel(h, t7, "API Design", "note")
    create_message(h, ch7, "REST for CRUD, WebSocket for real-time. No GraphQL for now — keeps it simple.")
    create_document(h, t7, "API Design Principles", "# API Design Principles\n\n1. **RESTful conventions** — noun-based URLs, proper HTTP methods\n2. **Consistent error format** — `{\"detail\": \"message\", \"code\": \"ERROR_CODE\"}`\n3. **Pagination** — cursor-based for lists\n4. **Versioning** — URL prefix `/v1/`\n5. **Rate limiting** — 100 req/min for free tier, 1000 for pro")

    # ─── Thread 8: Active, minimal ───
    print("\n[Thread 8 — Active, minimal]")
    t8 = create_thread(h, pid, "Mobile App Research")
    update_thread(h, t8, next_step="Evaluate React Native vs Flutter for cross-platform development")
    create_task(h, t8, "Research cross-platform frameworks", done=False)
    create_task(h, t8, "Prototype basic thread list view", done=False)
    create_note(h, t8, "React Native preferred — team already knows React", "green")

    print("\n=== Seed complete! ===")
    print(f"\nLogin with: {EMAIL} / {PASSWORD}")
    print(f"Project: 'Cortex Platform' with 8 threads\n")


if __name__ == "__main__":
    seed()
