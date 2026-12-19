"""Replication Agent: turn an analysis into a spec and a standalone replica."""

import html as html_lib
import json
import re
from pathlib import Path

from backend.store import PROJECTS_DIR


def _kind(section: dict, index: int) -> str:
    if section["tag"] == "footer":
        return "footer"
    if index == 0 and section["heading"]:
        return "hero"
    if section["links"] > 4 and section["textLength"] < 400:
        return "cta"
    return "content"


def build_spec(analysis: dict, ai: dict, tech: list[str], refiner=None) -> dict:
    sections = []
    for index, section in enumerate(analysis["sections"][:14]):
        heading = section["heading"]
        if refiner:
            heading = refiner(heading, section["body"])
        sections.append(
            {
                "id": f"section-{index}",
                "kind": _kind(section, index),
                "heading": heading,
                "body": section["body"],
                "items": [],
                "actions": [],
                "links": section["links"],
                "images": section["images"],
                "columns": 1,
            }
        )

    if not any(s["kind"] == "hero" for s in sections):
        sections.insert(
            0,
            {
                "id": "hero-0",
                "kind": "hero",
                "heading": analysis["headings"][0]["text"] if analysis["headings"] else analysis["title"],
                "body": analysis["description"] or analysis.get("excerpt", ""),
                "items": [],
                "actions": [],
                "links": 0,
                "images": 0,
                "columns": 1,
            },
        )

    nav, seen = [], set()
    for cta in analysis["ctas"]:
        label = cta["text"].strip()
        if not cta["href"] or cta["href"].startswith("#") or label.lower() in seen:
            continue
        seen.add(label.lower())
        nav.append(cta)
        if len(nav) == 5:
            break

    return {
        "source": {
            "url": analysis["url"],
            "title": analysis["title"],
            "description": analysis["description"],
            "slug": analysis["slug"],
            "status": analysis["status"],
        },
        "tokens": analysis["tokens"],
        "nav": nav,
        "sections": sections,
        "ai": ai,
        "tech": tech,
        "notes": [
            "Generated from observable behaviour only: DOM structure, computed styles, copy and interaction affordances.",
            "No proprietary code, model weights or private endpoints were accessed.",
            "Assets referenced by absolute URL stay on the original host; replace them before publishing.",
        ],
    }


def _esc(value: str) -> str:
    return html_lib.escape(value or "", quote=True)


def _luminance(color: str) -> float:
    numbers = re.findall(r"[\d.]+", color)
    if len(numbers) < 3:
        return 1.0
    red, green, blue = (float(n) for n in numbers[:3])
    return (0.2126 * red + 0.7152 * green + 0.0722 * blue) / 255


def _accent(colors: list[str], background_luminance: float) -> str:
    for color in colors:
        if not color.startswith(("rgb", "#")):
            continue
        if abs(_luminance(color) - background_luminance) > 0.35:
            return color
    return "#6366f1"


def render_html(spec: dict) -> str:
    tokens = spec["tokens"]
    colors = tokens.get("colors", [])
    mode = tokens.get("mode", "light")
    bg = "#ffffff" if mode == "light" else "#0b0b0f"
    fg = "#111827" if mode == "light" else "#f4f4f5"
    accent = _accent(colors, _luminance(bg))
    heading_font = tokens.get("headingFont") or "system-ui"
    body_font = tokens.get("bodyFont") or "system-ui"

    def section_html(section: dict) -> str:
        heading = f'<h2 class="h2">{_esc(section["heading"])}</h2>' if section["heading"] else ""
        body = f'<p class="body">{_esc(section["body"])}</p>' if section["body"] else ""
        actions = (
            f'<div class="row"><a class="btn" href="#">{_esc(section["heading"] or "Learn more")}</a></div>'
            if section["kind"] == "cta"
            else ""
        )
        if section["kind"] == "hero":
            heading = f'<h1 class="h1">{_esc(section["heading"])}</h1>'
        return (
            f'<section class="section {section["kind"]}" data-kind="{section["kind"]}">'
            f'<div class="wrap">{heading}{body}{actions}</div></section>'
        )

    nav = "".join(
        f'<a href="{_esc(item["href"])}" rel="noreferrer">{_esc(item["text"])}</a>' for item in spec["nav"]
    )

    chat_widget = ""
    if spec["ai"]["detected"]:
        chat_widget = f"""
<div class="aire-chat" data-testid="ai-widget">
  <header>
    <strong>AI assistant</strong><span class="badge">replica</span>
  </header>
  <div class="log" role="log">
    <div class="msg bot">Hi — I am the replicated assistant. Ask me about this page.</div>
  </div>
  <form class="composer">
    <input placeholder="Send a message…" aria-label="Message" />
    <button type="submit">Send</button>
  </form>
  <p class="hint">Local demo responses. Connect a model in Anunna AI for real answers.</p>
</div>
<script>
  document.querySelector('.aire-chat .composer').addEventListener('submit', (event) => {{
    event.preventDefault();
    const input = event.target.querySelector('input');
    const text = input.value.trim();
    if (!text) return;
    const log = document.querySelector('.aire-chat .log');
    const mine = document.createElement('div');
    mine.className = 'msg me';
    mine.textContent = text;
    log.appendChild(mine);
    const reply = document.createElement('div');
    reply.className = 'msg bot';
    reply.textContent = 'Replica mode: the original page exposes ' + {json.dumps(", ".join(spec["ai"]["signals"]) or "no AI signals")} + '.';
    log.appendChild(reply);
    input.value = '';
  }});
</script>"""

    return f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>{_esc(spec['source']['title'])} — replica</title>
<style>
  :root {{
    --bg: {bg};
    --fg: {fg};
    --accent: {accent};
    --heading: {heading_font};
    --body: {body_font};
    --radius: {tokens.get('radius') or '8px'};
  }}
  * {{ box-sizing: border-box; }}
  body {{ margin: 0; background: var(--bg); color: var(--fg); font-family: var(--body); line-height: 1.6; overflow-wrap: anywhere; }}
  .banner {{ background: #fbbf24; color: #111; font-size: 13px; text-align: center; padding: 8px 16px; }}
  nav {{ display: flex; gap: 20px; align-items: center; flex-wrap: wrap; padding: 18px 32px; border-bottom: 1px solid rgba(127,127,127,.25); }}
  nav a {{ color: var(--fg); text-decoration: none; font-size: 14px; opacity: .8; }}
  nav a:hover {{ opacity: 1; }}
  .wrap {{ max-width: 1080px; margin: 0 auto; padding: 56px 24px; }}
  .section {{ border-bottom: 1px solid rgba(127,127,127,.15); }}
  .h1 {{ font-family: var(--heading); font-size: {tokens.get('h1Size') or 'clamp(34px, 5vw, 56px)'}; line-height: 1.1; margin: 0 0 16px; }}
  .h2 {{ font-family: var(--heading); font-size: {tokens.get('h2Size') or 'clamp(24px, 3vw, 36px)'}; line-height: 1.2; margin: 0 0 12px; }}
  .body {{ max-width: 62ch; color: {mode == 'dark' and 'rgba(255,255,255,.78)' or 'rgba(17,24,39,.75)'}; }}
  .row {{ display: flex; gap: 12px; margin-top: 18px; flex-wrap: wrap; }}
  .btn {{ background: var(--accent); color: #fff; padding: 12px 20px; border-radius: var(--radius); text-decoration: none; font-weight: 600; }}
  .hero {{ padding: 24px 0; }}
  .aire-chat {{ position: fixed; right: 24px; bottom: 24px; width: 340px; max-width: calc(100vw - 32px); background: var(--bg); color: var(--fg); border: 1px solid rgba(127,127,127,.35); border-radius: 14px; box-shadow: 0 20px 60px rgba(0,0,0,.28); overflow: hidden; font-size: 14px; }}
  .aire-chat header {{ display: flex; gap: 8px; align-items: center; padding: 12px 14px; border-bottom: 1px solid rgba(127,127,127,.25); }}
  .badge {{ font-size: 10px; text-transform: uppercase; letter-spacing: .08em; border: 1px solid var(--accent); color: var(--accent); border-radius: 999px; padding: 2px 8px; }}
  .log {{ max-height: 240px; overflow: auto; padding: 12px; display: grid; gap: 8px; }}
  .msg {{ padding: 8px 10px; border-radius: 10px; }}
  .msg.bot {{ background: rgba(127,127,127,.12); }}
  .msg.me {{ background: var(--accent); color: #fff; justify-self: end; }}
  .composer {{ display: flex; gap: 8px; padding: 10px; border-top: 1px solid rgba(127,127,127,.25); }}
  .composer input {{ flex: 1; padding: 9px 10px; border-radius: 8px; border: 1px solid rgba(127,127,127,.35); background: transparent; color: inherit; }}
  .composer button {{ background: var(--accent); color: #fff; border: 0; border-radius: 8px; padding: 9px 14px; font-weight: 600; }}
  .hint {{ margin: 0; padding: 0 12px 12px; font-size: 11px; opacity: .6; }}
  @media (max-width: 640px) {{
    nav {{ padding: 14px 20px; gap: 14px; }}
    .wrap {{ padding: 36px 20px; }}
    .aire-chat {{ position: static; width: auto; margin: 16px; }}
  }}
</style>
</head>
<body>
<div class="banner">Replica generated by Anunna AI from {_esc(spec['source']['url'])} — original implementation, observable behaviour only</div>
<nav><strong>{_esc(spec['source']['title'][:40] or 'Replica')}</strong>{nav}</nav>
{''.join(section_html(s) for s in spec['sections'])}
{chat_widget}
</body>
</html>
"""


def write_project(spec: dict) -> Path:
    slug = spec["source"]["slug"] or "page"
    project_dir = PROJECTS_DIR / slug
    project_dir.mkdir(parents=True, exist_ok=True)

    (project_dir / "index.html").write_text(render_html(spec), encoding="utf-8")
    (project_dir / "spec.json").write_text(
        json.dumps(spec, indent=2, ensure_ascii=False), encoding="utf-8"
    )
    (project_dir / "README.md").write_text(
        f"# {spec['source']['title'] or 'Replica'}\n\n"
        f"Generated by AIRE from {spec['source']['url']}.\n\n"
        "Observable behaviour only — replace the copy, images and links before publishing.\n\n"
        f"Files: `index.html` (standalone page), `spec.json` (design tokens, sections, AI plan), "
        "`report.json` (browser test results).\n",
        encoding="utf-8",
    )
    return project_dir


def slug_from_url(url: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", url.lower()).strip("-")[:60]
