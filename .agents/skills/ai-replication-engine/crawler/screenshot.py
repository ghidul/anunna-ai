"""Browser capture helpers shared by the crawler and the testing agent."""

import os
from pathlib import Path

from playwright.sync_api import Browser, Page, Playwright

CHROMIUM_PATH = os.environ.get("CHROMIUM_PATH", "/usr/bin/chromium")
USER_AGENT = os.environ.get("AIRE_USER_AGENT", "AnunnaBot/0.1 (+reverse-engineering)")
VIEWPORT = {"width": 1440, "height": 900}
MOBILE = {"width": 390, "height": 844}


def launch(playwright: Playwright) -> Browser:
    return playwright.chromium.launch(
        executable_path=CHROMIUM_PATH,
        args=["--no-sandbox", "--disable-dev-shm-usage"],
    )


def new_page(browser: Browser, *, mobile: bool = False) -> Page:
    context = browser.new_context(
        viewport=MOBILE if mobile else VIEWPORT,
        user_agent=USER_AGENT,
        device_scale_factor=1,
    )
    page = context.new_page()
    page.set_default_timeout(30_000)
    return page


def open_page(page: Page, url: str) -> int:
    """Navigate and wait for the network to settle; returns the HTTP status."""
    response = page.goto(url, wait_until="domcontentloaded", timeout=30_000)
    try:
        page.wait_for_load_state("networkidle", timeout=8_000)
    except Exception:
        pass
    return response.status if response else 0


def dismiss_cookie_walls(page: Page) -> None:
    labels = ("accept", "agree", "got it", "allow all", "ok", "acceptă", "sunt de acord")
    for label in labels:
        try:
            button = page.get_by_role("button", name=label, exact=False).first
            if button.is_visible(timeout=400):
                button.click(timeout=1_000)
                page.wait_for_timeout(250)
                return
        except Exception:
            continue


def shoot(page: Page, out_dir: Path, name: str = "viewport", *, full: bool = False) -> Path:
    out_dir.mkdir(parents=True, exist_ok=True)
    target = out_dir / f"{name}.png"
    if full:
        height = page.evaluate("() => Math.min(document.body.scrollHeight, 6000)")
        page.set_viewport_size({"width": VIEWPORT["width"], "height": int(height) or 900})
    page.screenshot(path=str(target), full_page=full)
    return target
