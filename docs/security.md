# Security notes

The rules the backend follows and where they're enforced. Most of them have a regression test in [`tests/test_security.py`](../tests/test_security.py), written after a security review of the app.

## Accounts and tokens

- Passwords are hashed with bcrypt. Logging in returns a JWT signed with HS256 (the algorithm is fixed in code), valid for 24 hours by default (`JWT_EXPIRE_MINUTES`).
- `JWT_SECRET` and `SESSION_SECRET` must be at least 32 characters. The app won't start with a weak or default value.
- Password reset links are emailed, or printed to the server log in development, and never returned by the API. The response is the same whether or not the email exists.
- Google and GitHub sign-in only link accounts with a verified email, and provider access tokens aren't stored.

## Access control

- All visibility and edit rules live in `app/access.py`. Items a user can't see return 404, so the API doesn't confirm they exist.
- Only a message's author can edit it. The author or an admin can delete it.
- An invite can only be accepted by the email address it was sent to. Only the owner can demote or remove admins.
- The AI sees exactly what the person asking can see, minus anything marked as hidden from it.

## Input

- Request schemas reject unknown fields (`extra="forbid"`), strip whitespace and put length limits on strings (for example 200 characters for fund and pitch names, 10,000 for messages).
- Queries go through SQLAlchemy, so user input never ends up inside a SQL string.

## Rate limits

Per IP with slowapi. Going over returns 429 with a `Retry-After` header. Limits are kept in memory, which is fine for one server; more than one would need Redis.

| Endpoint | Limit |
|---|---|
| Register, forgot password | 5 per minute |
| Log in, reset password | 10 per minute |
| AI memo draft and critique | 6 per minute |
| Create a fund | 10 per minute |
| Create a pitch | 20 per minute |
| Post a message, cast a vote | 30 per minute |
| Read messages | 60 per minute |
| Market data | 30 to 60 per minute |

## Secrets

- Everything comes from environment variables. `.env` is gitignored and `.env.example` lists every setting.
- Secrets never appear in logs or error responses. Unexpected errors return a generic 500 and the details go to the server log.

## HTTP

- Every response gets `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, a referrer policy and a permissions policy, plus HSTS when `APP_ENV=production`.
- CORS only allows the origins in `CORS_ORIGINS`, which defaults to `FRONTEND_URL`.

## Not covered yet

- HTTPS is left to the host or reverse proxy.
- Dependency audits (`pip-audit`, `npm audit`) are run by hand rather than in CI.
