# Thesis — Security Requirements

This document defines the security requirements for the Thesis backend.
Every developer (human or AI) must follow these rules when writing or modifying code.

---

## 1. Rate Limiting

### Rules
- **All public endpoints** must have IP-based rate limits.
- When user authentication is added, apply **user-based limits** in addition to IP limits.
- Rate-limited responses must return **HTTP 429** with a clear JSON error message.
- The `Retry-After` header should be included in 429 responses.

### Default Limits (per IP)
| Endpoint                              | Limit        |
|---------------------------------------|--------------|
| `POST /projects`                      | 10/minute    |
| `POST /projects/{id}/threads`         | 20/minute    |
| `POST /threads/{id}/messages`         | 30/minute    |
| `GET  /threads/{id}/messages`         | 60/minute    |
| `POST /projects/{id}/ask`             | 5/minute     |

### Implementation
- Use `slowapi` (built on `limits` library) with in-memory storage for MVP.
- Migrate to Redis-backed storage before production deployment.

---

## 2. Input Validation & Sanitization

### Rules
- **All** user-facing Pydantic schemas must:
  - Set `extra = "forbid"` to reject unexpected fields.
  - Define `min_length` and `max_length` on every string field.
  - Strip leading/trailing whitespace automatically.
  - Use explicit type annotations (no `Any`).
- **Path parameters** (IDs) are validated by FastAPI's type system (int).
- **Never** trust client input — validate at the boundary, not deeper.

### Field Limits
| Schema            | Field      | Min Length | Max Length |
|-------------------|------------|-----------|-----------|
| `ProjectCreate`   | `name`     | 1         | 200       |
| `ThreadCreate`    | `title`    | 1         | 200       |
| `MessageCreate`   | `content`  | 1         | 10,000    |
| `AskRequest`      | `question` | 1         | 2,000     |

### OWASP Notes
- Input validation prevents injection, XSS payloads, and oversized payloads.
- Pydantic handles type coercion — do not manually parse JSON.
- Never interpolate raw user input into SQL (SQLAlchemy ORM handles this).

---

## 3. Secure API Key & Credential Handling

### Rules
- **Never** hardcode API keys, database credentials, or secrets in source code.
- All secrets must be loaded from **environment variables** (via `.env` file locally).
- `.env` must be listed in `.gitignore` (already done).
- The app must **fail fast at startup** if required secrets are missing.
- API keys must **never** appear in:
  - Log output
  - Error responses
  - Client-facing JSON
  - Git history

### Required Environment Variables
| Variable          | Description                  | Required |
|-------------------|------------------------------|----------|
| `DATABASE_URL`    | PostgreSQL connection string | Yes      |
| `OPENAI_API_KEY`  | OpenAI API key               | Yes      |
| `JWT_SECRET`      | Signs login tokens (≥32 chars) | Yes    |
| `SESSION_SECRET`  | Signs OAuth state cookies (≥32 chars) | Yes |

### Key Rotation
- When rotating keys, update `.env` and restart the server.
- Never store old keys in code comments or commit messages.

---

## 4. General OWASP Best Practices

- [x] **Error handling**: Never expose stack traces or internal details in API responses.
- [x] **CORS**: Configure allowed origins explicitly before deploying a frontend (`CORS_ORIGINS`).
- [ ] **HTTPS**: Enforce HTTPS in production (handled at reverse proxy level).
- [x] **Headers**: Add security headers (`X-Content-Type-Options`, `X-Frame-Options`) before production.
- [ ] **Dependency audit**: Run `pip audit` periodically to check for vulnerable packages.
- [x] **SQL injection**: Always use ORM parameterized queries — never raw string SQL.
- [x] **Authentication**: Add auth before any public deployment (Phase 3+).

---

## 5. Checklist for New Endpoints

When adding a new endpoint, verify:
1. Rate limit is defined and applied.
2. Request schema has `extra = "forbid"`, length limits, and whitespace stripping.
3. Response schema only exposes intended fields.
4. Errors return generic messages (no internal details).
5. No secrets are logged or returned.

---

## 6. Verification

`tests/test_security.py` contains a regression test for each finding of the
security review (password reset, forged tokens, weak secrets, private items
leaking through side doors, message ownership, user search, invites, admin
roles, rate limits, headers). Run `pytest` before every release.
