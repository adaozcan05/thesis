"""
Capture README screenshots of the demo club.

Prerequisites: the app running locally and the demo data seeded (python seed.py).
    pip install -r requirements-dev.txt && python -m playwright install chromium
    python scripts/take_screenshots.py --app http://localhost:5173 --api http://localhost:8000

Screenshots are written to docs/screenshots/.
"""
import argparse
from pathlib import Path

import httpx
from playwright.sync_api import Page, sync_playwright

OUT = Path(__file__).resolve().parent.parent / "docs" / "screenshots"
FUND = "Demo Investment Club"


def login_token(api: str, email: str, password: str) -> str:
    r = httpx.post(f"{api}/auth/login", json={"email": email, "password": password}, timeout=30)
    r.raise_for_status()
    return r.json()["access_token"]


def settle(page: Page, ms: int = 1500):
    """Let data load and charts lay out."""
    page.wait_for_load_state("networkidle")
    page.wait_for_timeout(ms)


def open_fund(page: Page, app: str):
    page.goto(app)
    page.locator(".sb").get_by_text(FUND, exact=True).first.click()
    page.locator(".pt-title", has_text="Pitches").wait_for()
    settle(page)


def open_tab(page: Page, label: str):
    page.locator(".sb-nav-item", has_text=label).first.click()
    page.locator(".pt-title", has_text=label).wait_for()
    settle(page, 2500)


def open_pitch(page: Page, company: str):
    page.get_by_role("tab", name="All").click()
    page.locator(".pt-card", has_text=company).first.click()
    page.locator(".pp-company", has_text=company).wait_for()
    settle(page, 3000)


def shot(target, name: str):
    page = target if isinstance(target, Page) else target.page
    page.mouse.move(1, 1)  # no stray hover states
    page.wait_for_timeout(200)
    path = OUT / f"{name}.png"
    target.screenshot(path=str(path))
    print("saved", path.relative_to(OUT.parent.parent))


def section_shot(page: Page, locator, name: str, max_height: int = 860):
    locator.evaluate("el => el.scrollIntoView({block: 'start'})")
    page.wait_for_timeout(400)
    page.mouse.move(1, 1)
    box = locator.bounding_box()
    clip = {"x": box["x"], "y": box["y"], "width": box["width"],
            "height": min(box["height"], max_height, page.viewport_size["height"] - box["y"])}
    path = OUT / f"{name}.png"
    page.screenshot(path=str(path), clip=clip)
    print("saved", path.relative_to(OUT.parent.parent))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--app", default="http://localhost:5173")
    ap.add_argument("--api", default="http://localhost:8000")
    ap.add_argument("--email", default="demo.analyst@example.com")
    ap.add_argument("--password", default="demo1234")
    args = ap.parse_args()
    OUT.mkdir(parents=True, exist_ok=True)
    token = login_token(args.api, args.email, args.password)

    with sync_playwright() as p:
        browser = p.chromium.launch()

        for theme in ("light", "dark"):
            ctx = browser.new_context(viewport={"width": 1440, "height": 900}, device_scale_factor=2)
            ctx.add_init_script(
                f"localStorage.setItem('token', {token!r}); localStorage.setItem('theme', {theme!r});"
                "localStorage.setItem('onboarding_done', '1');"
            )
            page = ctx.new_page()
            open_fund(page, args.app)
            suffix = "" if theme == "light" else "-dark"

            if theme == "light":
                page.get_by_role("tab", name="All").click()
                settle(page)
                shot(page, "pitches")

                open_pitch(page, "NVIDIA")
                shot(page, "pitch")
                section_shot(page, page.locator(".sec"), "financials")
                # The pitch page scrolls inside its own container, so capture what's on screen
                # from the top of the section rather than the whole (taller than the window) element
                section_shot(page, page.locator(".da"), "devils-advocate")

                open_fund(page, args.app)
                open_tab(page, "Watchlist")
                shot(page, "watchlist")
                open_tab(page, "Decisions")
                shot(page, "decisions")

            open_tab(page, "Portfolio")
            shot(page, f"portfolio{suffix}")
            ctx.close()

        browser.close()


if __name__ == "__main__":
    main()
