"""
Seed script: creates a demo investment club with pitches at every stage.

Usage:
  python seed.py                         # uses http://localhost:8000
  python seed.py http://localhost:8001

The demo login defaults to demo.analyst@example.com / demo1234.
Override with SEED_EMAIL and SEED_PASSWORD environment variables.

The pitch content is illustrative demo data written for this app, not
investment research. Figures are labelled as team estimates.
"""

import os
import sys
import httpx

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:8000"
EMAIL = os.getenv("SEED_EMAIL", "demo.analyst@example.com")
PASSWORD = os.getenv("SEED_PASSWORD", "demo1234")
DISPLAY_NAME = "Demo Analyst"
FUND_NAME = "Demo Investment Club"

client = httpx.Client(base_url=BASE, timeout=30)


def auth_header(token):
    return {"Authorization": f"Bearer {token}"}


def register_or_login():
    """Register the demo user, or log in if they already exist."""
    r = client.post("/auth/register", json={
        "email": EMAIL, "password": PASSWORD, "display_name": DISPLAY_NAME
    })
    if r.status_code in (200, 201):
        print(f"  Registered {EMAIL}")
        return r.json()["access_token"]

    r = client.post("/auth/login", json={"email": EMAIL, "password": PASSWORD})
    r.raise_for_status()
    print(f"  Logged in as {EMAIL}")
    return r.json()["access_token"]


def create_fund(h, name):
    r = client.post("/projects", json={"name": name}, headers=h)
    r.raise_for_status()
    p = r.json()
    print(f"  Fund: {p['name']} (id={p['id']})")
    return p["id"]


def create_pitch(h, fund_id, title, ticker, direction="long", **fields):
    r = client.post(f"/projects/{fund_id}/threads",
                    json={"title": title, "ticker": ticker, "direction": direction}, headers=h)
    r.raise_for_status()
    pitch = r.json()
    if fields:
        client.patch(f"/threads/{pitch['id']}", json=fields, headers=h).raise_for_status()
    print(f"    {ticker:<8} {title} [{fields.get('stage', 'idea')}]")
    return pitch["id"]


def create_task(h, pitch_id, title, done=False):
    r = client.post(f"/threads/{pitch_id}/tasks", json={"title": title}, headers=h)
    r.raise_for_status()
    task = r.json()
    if done:
        client.patch(f"/tasks/{task['id']}", json={"done": True}, headers=h).raise_for_status()


def create_document(h, pitch_id, title, content):
    r = client.post(f"/threads/{pitch_id}/documents", json={"title": title}, headers=h)
    r.raise_for_status()
    client.patch(f"/documents/{r.json()['id']}", json={"content": content}, headers=h).raise_for_status()


def create_note(h, pitch_id, text, color="yellow"):
    client.post(f"/threads/{pitch_id}/sticky-notes", json={"content": text, "color": color}, headers=h).raise_for_status()


def create_notes_channel(h, pitch_id, name, messages):
    """A 'note' channel stores team discussion without triggering AI replies."""
    r = client.post(f"/threads/{pitch_id}/channels", json={"name": name, "type": "note"}, headers=h)
    r.raise_for_status()
    for text in messages:
        client.post(f"/channels/{r.json()['id']}/messages", json={"content": text}, headers=h).raise_for_status()


def seed():
    print("\n=== Project Brain demo seed ===\n")
    print("[Auth]")
    h = auth_header(register_or_login())

    print("\n[Fund]")
    fund = create_fund(h, FUND_NAME)
    print("\n[Pitches]")

    # --- In portfolio: a complete pitch that went all the way ---
    asml = create_pitch(
        h, fund, "ASML Holding", "ASML", "long", stage="in_portfolio",
        thesis=(
            "- Sole supplier of EUV lithography: every leading-edge chip fab depends on its tools.\n"
            "- The market prices it like a cyclical equipment maker; we think the installed base "
            "and service revenue make earnings far more durable than that.\n"
            "- High-NA EUV extends the monopoly into the next node generations."
        ),
        risks=(
            "- Export controls: China has been a large share of recent system sales and rules keep tightening.\n"
            "- Semiconductor capex cycles: a downturn delays orders even if the long-run case holds.\n"
            "- Customer concentration: a handful of chipmakers drive most demand."
        ),
        catalysts=(
            "- Quarterly order intake, the clearest read on demand.\n"
            "- First High-NA tools moving into volume production at customers.\n"
            "- Capital markets day updates to long-term margin targets."
        ),
        valuation=(
            "- Team DCF (base case) points to roughly 20% upside; see the valuation doc.\n"
            "- Bear case assumes a two-year capex downturn and still lands near today's price."
        ),
    )
    create_document(h, asml, "Valuation notes", (
        "Base case: revenue grows with leading-edge capacity, margins expand modestly as High-NA scales.\n"
        "Bear case: two-year capex pause, China sales fall sharply.\n"
        "These are team estimates for discussion, not a recommendation."
    ))
    create_note(h, asml, "Service revenue from the installed base smooths the cycle; ask IR for the split.")
    create_note(h, asml, "Check how much of the backlog is China before the vote.", "pink")
    create_task(h, asml, "Build three-scenario DCF", done=True)
    create_task(h, asml, "Read latest annual report risk factors", done=True)
    create_task(h, asml, "Present to committee", done=True)
    create_notes_channel(h, asml, "Committee discussion", [
        "Vote passed 6-1. Main dissent: export-control risk is underpriced.",
        "Agreed position size: 5% of the paper portfolio. Review after next earnings.",
    ])

    # --- Voting: memo complete, waiting for the committee ---
    nvda = create_pitch(
        h, fund, "NVIDIA", "NVDA", "long", stage="voting",
        thesis=(
            "- Data-centre GPUs are the default platform for AI training and, increasingly, inference.\n"
            "- The software ecosystem (CUDA, libraries, developer base) is a moat competitors haven't matched.\n"
            "- Networking and systems sales widen the share of each data-centre budget it captures."
        ),
        risks=(
            "- Valuation already assumes years of very high growth; any slowdown hits the multiple hard.\n"
            "- Hyperscalers are designing their own accelerators.\n"
            "- Demand may be pulled forward by an AI capex boom that could cool."
        ),
        catalysts=(
            "- Next earnings and data-centre revenue guidance.\n"
            "- Hyperscaler capex announcements.\n"
            "- New architecture ramp timing."
        ),
        valuation=(
            "- Team view: fair value close to the current price; upside depends on growth lasting longer than consensus.\n"
            "- Committee should debate whether this is a quality compounder or a momentum trade."
        ),
    )
    create_note(h, nvda, "Devil's advocate: what happens to margins if custom chips take 20% of inference?", "pink")
    create_task(h, nvda, "Compare against AMD and custom silicon roadmaps", done=True)
    create_task(h, nvda, "Collect committee votes")

    # --- Researching: work in progress, memo partly written ---
    lvmh = create_pitch(
        h, fund, "LVMH Moët Hennessy Louis Vuitton", "MC.PA", "long", stage="researching",
        thesis=(
            "- Luxury slowdown looks cyclical, not structural; the top brands keep pricing power.\n"
            "- Shares have de-rated with the sector, giving an entry point into the highest-quality name."
        ),
    )
    create_note(h, lvmh, "Watch Chinese consumer spending data: biggest swing factor for the sector.")
    create_note(h, lvmh, "Fashion & Leather Goods margins are the key line to model.", "blue")
    create_task(h, lvmh, "Segment breakdown from the annual report")
    create_task(h, lvmh, "Compare with Hermès and Kering multiples")
    create_notes_channel(h, lvmh, "Research chat", [
        "Is the slowdown aspirational buyers dropping out, or the core client too?",
        "Earnings call transcripts suggest the top-end client is holding up. Need numbers.",
    ])

    # --- Idea: just a ticker and a hunch ---
    rr = create_pitch(h, fund, "Rolls-Royce Holdings", "RR.L", "long", stage="idea")
    create_note(h, rr, "Turnaround story: is the re-rating finished or just starting? Needs a proper look.")

    # --- Rejected: the club said no, and the reasoning is on record ---
    pton = create_pitch(
        h, fund, "Peloton Interactive", "PTON", "short", stage="rejected",
        thesis="- Post-pandemic demand reset; subscriber growth unlikely to cover hardware losses.",
        risks=(
            "- Already heavily shorted: squeeze risk.\n"
            "- Takeover speculation could spike the price regardless of fundamentals."
        ),
    )
    create_notes_channel(h, pton, "Committee discussion", [
        "Rejected 2-5. Thesis is fine but the risk/reward on a crowded short isn't worth it for the club.",
    ])

    # --- Closed: a past position the club exited ---
    create_pitch(
        h, fund, "Unilever", "ULVR.L", "long", stage="closed",
        thesis="- Portfolio simplification and margin recovery under new management.",
        valuation="- Exited after the target was reached. Post-mortem: the thesis played out faster than expected.",
    )

    print(f"\nDone. Log in as {EMAIL} to explore '{FUND_NAME}'.\n")


if __name__ == "__main__":
    seed()
