"""
Seed script: creates a demo investment club with pitches at every stage.

Usage:
  python seed.py                         # uses http://localhost:8000
  python seed.py http://localhost:8001

The demo login defaults to demo.analyst@example.com / demo1234. Four more
demo members (see MEMBERS) are created so pitches can be voted on.
Override with SEED_EMAIL and SEED_PASSWORD environment variables.

The pitch content is illustrative demo data written for this app, not
investment research. Figures are labelled as team estimates. Vote prices are
captured when the seed runs, so "since decision" returns start near zero;
portfolio positions are backdated so the performance chart has history.
"""

import os
import sys
from datetime import date, timedelta

import httpx

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:8000"
EMAIL = os.getenv("SEED_EMAIL", "demo.analyst@example.com")
PASSWORD = os.getenv("SEED_PASSWORD", "demo1234")
DISPLAY_NAME = "Demo Analyst"
FUND_NAME = "Demo Investment Club"
# Other club members, so pitches can be voted on. Same password as the demo user.
MEMBERS = [
    ("priya.demo@example.com", "Priya"),
    ("tom.demo@example.com", "Tom"),
    ("sofia.demo@example.com", "Sofia"),
    ("james.demo@example.com", "James"),
]

client = httpx.Client(base_url=BASE, timeout=30)


def auth_header(token):
    return {"Authorization": f"Bearer {token}"}


def register_or_login(email=EMAIL, name=DISPLAY_NAME):
    """Register a user, or log in if they already exist."""
    r = client.post("/auth/register", json={
        "email": email, "password": PASSWORD, "display_name": name
    })
    if r.status_code in (200, 201):
        print(f"  Registered {email}")
        return r.json()["access_token"]

    r = client.post("/auth/login", json={"email": email, "password": PASSWORD})
    r.raise_for_status()
    print(f"  Logged in as {email}")
    return r.json()["access_token"]


def add_member(h, fund_id, email):
    r = client.post(f"/projects/{fund_id}/members", json={"email": email}, headers=h)
    if r.status_code != 409:  # 409 = already a member
        r.raise_for_status()


def run_vote(pitch_id, ballots, admin_h, note=None, then_stage=None, close=True):
    """Move a pitch to voting, cast each (headers, choice, comment) ballot, then close the vote."""
    client.patch(f"/threads/{pitch_id}", json={"stage": "voting"}, headers=admin_h).raise_for_status()
    for voter_h, choice, comment in ballots:
        body = {"choice": choice}
        if comment:
            body["comment"] = comment
        client.put(f"/threads/{pitch_id}/vote", json=body, headers=voter_h).raise_for_status()
    if not close:
        return
    r = client.post(f"/threads/{pitch_id}/vote/close", json={"note": note} if note else {}, headers=admin_h)
    r.raise_for_status()
    print(f"      vote closed: {r.json()['outcome']}")
    if then_stage:
        client.patch(f"/threads/{pitch_id}", json={"stage": then_stage}, headers=admin_h).raise_for_status()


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


def days_ago(n):
    return (date.today() - timedelta(days=n)).isoformat()


def open_position(h, fund_id, pitch_id, weight, entry_date, exit_date=None):
    """Record a (backdated) paper position; closing it moves the pitch to 'closed'."""
    r = client.post(f"/projects/{fund_id}/positions",
                    json={"thread_id": pitch_id, "weight": weight, "entry_date": entry_date}, headers=h)
    r.raise_for_status()
    if exit_date:
        client.post(f"/positions/{r.json()['id']}/close", json={"exit_date": exit_date}, headers=h).raise_for_status()
    print(f"      position: {weight}% from {entry_date}" + (f" to {exit_date}" if exit_date else ""))


def seed():
    print("\n=== Thesis demo seed ===\n")
    print("[Auth]")
    h = auth_header(register_or_login())

    member_h = [auth_header(register_or_login(email, name)) for email, name in MEMBERS]
    priya, tom, sofia, james = member_h

    print("\n[Fund]")
    fund = create_fund(h, FUND_NAME)
    for email, _ in MEMBERS:
        add_member(h, fund, email)
    print(f"  Added {len(MEMBERS)} members")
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
        "Main dissent: export-control risk is underpriced.",
        "Agreed position size: 5% of the paper portfolio. Review after next earnings.",
    ])
    run_vote(asml, [
        (h, "buy", "Monopoly + service base = durable earnings"),
        (priya, "buy", "Best risk/reward in the pipeline"),
        (tom, "buy", None),
        (sofia, "pass", "Export controls are underpriced"),
        (james, "buy", "Happy with the bear case floor"),
    ], h, note="Approved at 10% of the paper portfolio. Review after next earnings.")
    open_position(h, fund, asml, 10, days_ago(280))

    # --- Voting: memo complete, waiting for the committee ---
    nvda = create_pitch(
        h, fund, "NVIDIA", "NVDA", "long", stage="researching",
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
    # Vote still open: two of five members have voted
    run_vote(nvda, [
        (priya, "buy", "Software moat is underrated"),
        (tom, "hold", "Great company, priced for perfection"),
    ], h, close=False)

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
    run_vote(pton, [
        (h, "buy", "Thesis still holds"),
        (priya, "pass", "Crowded short, squeeze risk"),
        (tom, "pass", None),
        (sofia, "hold", "Revisit after next quarter"),
        (james, "pass", "Takeover risk caps the downside"),
    ], h, note="Thesis is fine, but a crowded short isn't worth the risk for the club.")

    # --- Closed: a past position the club exited ---
    ulvr = create_pitch(
        h, fund, "Unilever", "ULVR.L", "long", stage="researching",
        thesis="- Portfolio simplification and margin recovery under new management.",
        valuation="- Position closed at the June portfolio review. See the Portfolio page for how the call did against the S&P 500.",
    )
    run_vote(ulvr, [
        (h, "buy", None), (priya, "buy", None), (tom, "hold", None), (sofia, "buy", None), (james, "buy", None),
    ], h)
    open_position(h, fund, ulvr, 8, days_ago(365), exit_date=days_ago(120))

    print("\n[Watchlist]")
    for ticker, note in (
        ("MSFT", "Cloud + AI distribution; wait for a pullback after earnings"),
        ("BARC.L", "Cheap on book value; is the investment bank a drag?"),
        ("COST", "Membership model compounds, but is the multiple too rich?"),
    ):
        r = client.post(f"/projects/{fund}/watchlist", json={"ticker": ticker, "note": note}, headers=h)
        print(f"    {ticker:<8} {'added' if r.status_code == 201 else f'skipped ({r.status_code})'}")

    print(f"\nDone. Log in as {EMAIL} to explore '{FUND_NAME}'.\n")


if __name__ == "__main__":
    seed()
