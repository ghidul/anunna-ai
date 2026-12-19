"""Testing Agent: assert the generated replica behaves like the analysed spec."""

import json
from pathlib import Path

from playwright.sync_api import sync_playwright

from crawler.screenshot import launch, new_page, shoot

from backend.store import SCREENSHOT_DIR


def run(project_dir: Path, spec: dict) -> dict:
    index = (project_dir / "index.html").resolve()
    checks: list[dict] = []
    console_errors: list[str] = []
    shot_dir = SCREENSHOT_DIR / f"replica-{spec['source']['slug']}"

    def check(name: str, ok: bool, detail: str = "") -> None:
        checks.append({"name": name, "ok": bool(ok), "detail": detail})

    with sync_playwright() as playwright:
        browser = launch(playwright)
        try:
            page = new_page(browser)
            page.on("console", lambda msg: console_errors.append(msg.text) if msg.type == "error" else None)
            page.goto(index.as_uri(), wait_until="load")
            page.wait_for_timeout(300)

            check("title present", bool(page.title().strip()), page.title())
            check("provenance banner present", page.locator(".banner").count() == 1)
            check("banner names the source URL", spec["source"]["url"] in page.locator(".banner").inner_text())
            check("exactly one h1", page.locator("h1").count() == 1, str(page.locator("h1").count()))

            rendered = page.locator("section.section").count()
            check(
                "every spec section is rendered",
                rendered == len(spec["sections"]),
                f"{rendered}/{len(spec['sections'])}",
            )
            expected_headings = sum(1 for s in spec["sections"] if s["heading"])
            check(
                "headings rendered",
                page.locator("h1, h2").count() >= expected_headings,
                f"{page.locator('h1, h2').count()}/{expected_headings}",
            )

            bg = page.evaluate("() => getComputedStyle(document.body).backgroundColor")
            check("design token background applied", bg not in {"", "rgba(0, 0, 0, 0)"}, bg)
            accent = page.evaluate(
                "() => getComputedStyle(document.documentElement).getPropertyValue('--accent').trim()"
            )
            check("accent token defined", bool(accent), accent)

            if spec["ai"]["detected"]:
                widget = page.locator('[data-testid="ai-widget"]')
                check("AI widget rendered", widget.count() == 1)
                if widget.count():
                    page.fill(".aire-chat .composer input", "What does this page do?")
                    page.click(".aire-chat .composer button")
                    page.wait_for_timeout(200)
                    check("chat replies to a message", page.locator(".aire-chat .msg.bot").count() >= 2)
            else:
                check(
                    "no AI widget when nothing was detected",
                    page.locator('[data-testid="ai-widget"]').count() == 0,
                )

            page.set_viewport_size({"width": 390, "height": 844})
            page.wait_for_timeout(200)
            overflow = page.evaluate("() => document.documentElement.scrollWidth - window.innerWidth")
            check("no horizontal overflow at 390px", overflow <= 2, f"{overflow}px")
            page.set_viewport_size({"width": 1440, "height": 900})
            page.wait_for_timeout(150)

            shoot(page, shot_dir, "replica-shot")
        finally:
            browser.close()

    check("no console errors", not console_errors, "; ".join(console_errors[:3]))
    passed = sum(1 for c in checks if c["ok"])
    report = {
        "passed": passed,
        "failed": len(checks) - passed,
        "checks": checks,
        "screenshot": f"/output/screenshots/replica-{spec['source']['slug']}/replica-shot.png",
    }
    (project_dir / "report.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    return report
