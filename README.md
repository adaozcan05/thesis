# Thesis

**A research workspace for student investment clubs.** Pitch stocks as a team, let an AI analyst draft and attack the thesis using the company's SEC filings, vote as a committee, and track whether the club's picks beat the S&P 500.

![Pitch list](docs/screenshots/pitches.png)

## Why

Student investment clubs make real decisions with messy tools: research is scattered across chats and slides, pitches are argued in meetings and forgotten, and nobody knows months later whether the club's calls were any good. Thesis keeps the whole process in one place, from first idea to a measured track record:

1. **Watchlist**: names worth watching, with live prices and valuation.
2. **Pitch**: a ticker, a long or short view, and the team's research.
3. **Memo**: thesis, risks, catalysts and valuation, drafted by AI from the research and real reported figures.
4. **Devil's advocate**: the AI attacks the thesis before the committee does.
5. **Vote**: Buy / Hold / Pass, with ballots hidden until the vote closes.
6. **Portfolio**: approved pitches become positions, measured against the S&P 500.

## Features

### Pitches and the committee vote

Every stock idea moves through a pipeline: *Idea → Researching → Voting → Approved / Rejected → In portfolio → Closed*. During a vote, members see who has voted but not how, so nobody anchors on the first ballot. An admin closes the vote; it passes if more than half of the votes are Buy. Closing records each ballot, the committee's note and the share price at that moment.

![Pitch page with a live vote, market data and research](docs/screenshots/pitch.png)

### Real company data

- **Market data** (Yahoo Finance): price chart (1M to 5Y), market cap, P/E, dividend yield, beta and 52-week range. London prices are converted from pence.
- **Reported financials** (SEC EDGAR): four fiscal years of revenue, net income, EPS, cash flow and more from companies' annual reports (10-K, and 20-F for foreign filers such as ASML), aligned to each company's own fiscal year, plus calculated growth, margins and free cash flow. Recent filings link straight to the documents.

<img src="docs/screenshots/financials.png" alt="Reported financials from SEC EDGAR" width="640">

### AI analyst and devil's advocate

- **Draft with AI** writes the memo from the team's notes, documents and discussion plus the SEC figures and market data. It cites its sources and is told never to invent numbers.
- **Devil's advocate** plays the most sceptical committee member: a one-line verdict, 3–5 challenges ranked by severity, each grounded in a cited source with a question the team must answer, and the research still missing. One click turns a challenge into a task.

<img src="docs/screenshots/devils-advocate.png" alt="Devil's advocate critique" width="640">

### Track record and portfolio

The **Decisions** page is the club's record of every call. The **Portfolio** turns approved pitches into weighted paper positions and compares the fund with putting the same money into the S&P 500 on the same dates.

![Paper portfolio against the S&P 500](docs/screenshots/portfolio.png)

| Decision log | Watchlist |
|---|---|
| ![Decision log](docs/screenshots/decisions.png) | ![Watchlist](docs/screenshots/watchlist.png) |

Light and dark themes are both supported ([dark portfolio](docs/screenshots/portfolio-dark.png)).

## How performance is measured

The fund starts with capital indexed to 100. A position puts *weight*% of that capital into a stock at the entry date's close (the next trading day for weekend entries) and takes it out at the exit date. Uninvested capital is cash earning nothing.

```
fund(t)      = 100 × (1 + Σ weightᵢ × rᵢ(t))
benchmark(t) = 100 × (1 + Σ weightᵢ × bᵢ(t))
```

`rᵢ(t)` is the position's price return from entry to *t* (or its exit), negated for shorts; `bᵢ(t)` is the S&P 500's return over the same dates. So the benchmark answers *"what if every allocation had gone into the index instead?"*, and the gap between the lines is the club's stock-picking skill. Returns are price returns in each stock's own currency, comparable with the S&P 500 price index; dividends, FX and trading costs are not included. The calculation is a pure function with unit tests ([`app/services/portfolio.py`](app/services/portfolio.py), [`tests/test_portfolio.py`](tests/test_portfolio.py)).

## Architecture

```mermaid
flowchart LR
    UI["React app<br/>(Vite, Zustand)"] -->|JSON over HTTPS| API["FastAPI backend"]
    API --> DB[("PostgreSQL<br/>SQLAlchemy + Alembic")]
    API --> YF["Yahoo Finance<br/>prices, valuation"]
    API --> SEC["SEC EDGAR<br/>filings, XBRL financials"]
    API --> LLM["OpenAI<br/>memo drafts, critique, chat"]
```

| Layer | Technology |
|---|---|
| Frontend | React 19, Vite, Zustand; plain CSS with light and dark themes; charts are hand-written SVG (no chart library) |
| Backend | Python 3.12, FastAPI, SQLAlchemy, Alembic migrations, slowapi rate limiting |
| Database | PostgreSQL 16 (Docker) |
| Data | yfinance (Yahoo Finance), SEC EDGAR APIs (free, no key) |
| AI | OpenAI chat completions with JSON outputs and tool calls |
| Tests and lint | pytest (portfolio maths unit tests, API security tests), ruff, ESLint |

**Access control.** Members of a fund have a role (owner, admin, editor, viewer), and every pitch, channel, document, note and task can be restricted further (visible to everyone, editors, admins or only its creator, plus individual grants). The AI only ever sees what the person asking can see, and items can be hidden from the AI entirely.

### Project structure

```
app/
  main.py            FastAPI app, middleware (CORS, security headers, errors)
  config.py          settings from the environment; fails fast on weak secrets
  models.py          SQLAlchemy models
  access.py          visibility and edit rules shared by every route
  routers/           API routes (pitches, votes, portfolio, market data, ...)
  services/          market data, SEC EDGAR, portfolio maths, AI, email
alembic/versions/    database migrations
frontend/src/
  components/        PitchList, PitchPage, MarketPanel, SecPanel, Voting,
                     DevilsAdvocate, PortfolioView, LineChart, ...
  styles/            design tokens and page styles (base, shell, pages, pitch, public)
tests/               pytest suite
scripts/             screenshot capture for this README
seed.py              demo club with members, pitches, votes and positions
```

## Running it locally

**Requirements:** Python 3.12, Node 20+, Docker.

```bash
# 1. Database
docker compose up -d

# 2. Backend
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env    # then set JWT_SECRET, SESSION_SECRET and OPENAI_API_KEY
uvicorn app.main:app --reload            # http://localhost:8000, applies migrations on startup

# 3. Frontend (in another terminal)
cd frontend && npm install && npm run dev  # http://localhost:5173

# 4. Demo data (optional)
python seed.py
```

Log in as `demo.analyst@example.com` / `demo1234` to explore the demo club. Every setting is documented in [`.env.example`](.env.example); the app refuses to start without strong `JWT_SECRET` and `SESSION_SECRET` values. Without an OpenAI key (`OPENAI_API_KEY=your-api-key-here`) everything except the AI features works.

## Tests

```bash
pip install -r requirements-dev.txt
pytest
ruff check app tests seed.py scripts
cd frontend && npm run lint
```

The API tests create a throwaway `thesis_test` database on the Docker Postgres server, so dev data is never touched. [`tests/test_security.py`](tests/test_security.py) has a regression test for each finding of a security review, including password-reset account takeover, forged tokens, weak secrets, private items leaking through side doors, message ownership, user enumeration, invite hijacking and rate limiting. See [`docs/security.md`](docs/security.md) for the security rules the code follows.

## Limitations and next steps

- Market data comes from Yahoo Finance through an unofficial library and may be delayed; a production version would use a licensed data provider.
- SEC EDGAR covers companies that file with the SEC; most non-US listings (e.g. `RR.L`, `MC.PA`) show prices but no reported financials.
- Portfolio returns exclude dividends, FX and trading costs, and weights are fixed at entry (no rebalancing).
- The AI is an assistant, not an oracle: every draft and critique cites its sources so the team can check them.
- Next: deploy a public demo and real-time updates instead of polling.
