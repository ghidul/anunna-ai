"""Website Agent: crawl the target and describe its stack."""

import json
from pathlib import Path

from crawler.crawler import crawl, slugify
from crawler.source_analyzer import analyze as analyze_source

from backend.store import ANALYSIS_DIR, SCREENSHOT_DIR


def run(url: str) -> dict:
    slug = slugify(url)
    shot_dir = SCREENSHOT_DIR / slug
    capture = crawl(url, shot_dir)
    html_path = shot_dir / "page.html"
    source = analyze_source(html_path.read_text(encoding="utf-8", errors="ignore"))

    analysis = {
        "url": capture["url"],
        "slug": slug,
        "status": capture["status"],
        "title": capture["title"],
        "description": capture["description"],
        "lang": capture["lang"],
        "tokens": capture["tokens"],
        "headings": capture["headings"],
        "ctas": capture["ctas"],
        "images": capture["images"],
        "sections": capture["sections"],
        "ai": capture["ai"],
        "excerpt": capture["excerpt"],
        "textLength": capture["textLength"],
        "htmlBytes": capture["htmlBytes"],
        "screenshots": {
            "viewport": f"/output/screenshots/{slug}/viewport.png",
            "full": f"/output/screenshots/{slug}/full.png",
        },
        "source": source,
        "capturePath": str(Path(shot_dir) / "capture.json"),
    }

    analysis_path = ANALYSIS_DIR / f"{slug}.json"
    analysis_path.write_text(json.dumps(analysis, indent=2, ensure_ascii=False), encoding="utf-8")
    analysis["analysisPath"] = str(analysis_path)
    return analysis
