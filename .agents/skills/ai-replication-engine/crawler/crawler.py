"""Website Analyzer: policy checks plus a real browser capture of one public page."""

import ipaddress
import json
import re
import socket
import time
import urllib.robotparser
from pathlib import Path
from urllib.parse import urlparse

from playwright.sync_api import sync_playwright

from .screenshot import dismiss_cookie_walls, launch, new_page, open_page, shoot

CAPTURE_JS = r"""
() => {
  const cs = (el) => (el ? getComputedStyle(el) : null);
  const txt = (s) => (s || "").replace(/\s+/g, " ").trim();
  const body = document.body;
  const bodyStyle = cs(body);
  const h1 = document.querySelector("h1");
  const h2 = document.querySelector("h2");
  const p = document.querySelector("p");

  const luminance = (color) => {
    const m = color.match(/\d+(\.\d+)?/g);
    if (!m) return 1;
    const [r, g, b] = m.slice(0, 3).map(Number);
    return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  };

  const colors = new Set();
  const push = (c) => { if (c && c !== "rgba(0, 0, 0, 0)" && c !== "transparent") colors.add(c); };
  push(bodyStyle.backgroundColor);
  push(bodyStyle.color);
  for (const el of document.querySelectorAll("h1, h2, a, button, [class*=accent], [class*=primary]")) {
    const s = cs(el);
    push(s.color);
    push(s.backgroundColor);
    if (colors.size > 24) break;
  }

  const effectiveBg = bodyStyle.backgroundColor;
  const alpha = Number((effectiveBg.match(/[\d.]+/g) || [])[3] ?? 1);
  const mode = alpha === 0 ? "light" : luminance(effectiveBg) < 0.5 ? "dark" : "light";

  const headings = Array.from(document.querySelectorAll("h1, h2, h3"))
    .map((el) => ({ level: Number(el.tagName[1]), text: txt(el.textContent).slice(0, 160) }))
    .filter((h) => h.text.length > 1)
    .slice(0, 40);

  const ctas = Array.from(document.querySelectorAll("a, button"))
    .map((el) => ({
      text: txt(el.textContent).slice(0, 60),
      href: el.getAttribute("href") || "",
      tag: el.tagName.toLowerCase(),
    }))
    .filter((c) => c.text.length > 1 && c.text.length < 48)
    .slice(0, 30);

  const images = Array.from(document.querySelectorAll("img"))
    .map((img) => ({ src: img.currentSrc || img.src, alt: txt(img.alt).slice(0, 80) }))
    .filter((i) => i.src.startsWith("http"))
    .slice(0, 24);

  const candidates = Array.from(
    document.querySelectorAll("main > *, body > section, body > div, body > main > div, section, footer"),
  );
  const roots = candidates
    .filter((el) => !candidates.some((other) => other !== el && el.contains(other)))
    .slice(0, 30);

  const sections = roots
    .map((el) => {
      const rect = el.getBoundingClientRect();
      const heading = el.querySelector("h1, h2, h3");
      const firstP = el.querySelector("p");
      return {
        tag: el.tagName.toLowerCase(),
        heading: heading ? txt(heading.textContent).slice(0, 140) : "",
        body: firstP ? txt(firstP.textContent).slice(0, 320) : "",
        links: el.querySelectorAll("a").length,
        images: el.querySelectorAll("img").length,
        textLength: txt(el.textContent).length,
        top: Math.round(rect.top + window.scrollY),
        height: Math.round(rect.height),
      };
    })
    .filter((s) => s.height > 80 && s.textLength > 20);

  const aiText = txt(body.innerText).toLowerCase();
  const composerEl =
    document.querySelector("textarea") ||
    document.querySelector('input[placeholder*="message" i]') ||
    document.querySelector('input[placeholder*="ask" i]') ||
    document.querySelector('[contenteditable="true"]');
  const entryEl = Array.from(document.querySelectorAll("a, button")).find((el) =>
    /^(ask ai|ask a question|chat with|new chat|start chat|open chat|try (it|the chat))\b/i.test(
      txt(el.textContent),
    ),
  );

  const ai = {
    composer: composerEl
      ? txt(composerEl.getAttribute("placeholder") || composerEl.getAttribute("aria-label")).slice(0, 80)
      : "",
    messageNodes: document.querySelectorAll(
      '[role=log], [class*="message"], [data-testid*="message"], [class*="chat-message"]',
    ).length,
    modelPicker: Array.from(document.querySelectorAll("select, button, [role=combobox]")).some((el) =>
      /gpt-|claude|gemini|llama|\bmodel\b/i.test(txt(el.textContent).slice(0, 120)),
    ),
    fileUpload: Boolean(
      document.querySelector('input[type=file]') ||
        Array.from(document.querySelectorAll("button, [role=button]")).some((el) =>
          /attach|upload|fi[sș]ier/i.test(txt(el.textContent) + (el.getAttribute("aria-label") || "")),
        ),
    ),
    memory: /\bmemor(y|ie)\b/.test(aiText),
    agents: /\bagents?\b|\bmcp\b/.test(aiText),
    entry: entryEl ? txt(entryEl.textContent).slice(0, 40) : "",
    codeBlocks: document.querySelectorAll("pre code").length,
  };

  return {
    title: txt(document.title),
    description: txt(document.querySelector('meta[name="description"]')?.content),
    lang: document.documentElement.lang || "",
    tokens: {
      colors: Array.from(colors).slice(0, 12),
      headingFont: h1 ? cs(h1).fontFamily : bodyStyle.fontFamily,
      bodyFont: bodyStyle.fontFamily,
      monoFont: document.querySelector("pre, code") ? cs(document.querySelector("pre, code")).fontFamily : "",
      h1Size: h1 ? cs(h1).fontSize : "",
      h2Size: h2 ? cs(h2).fontSize : "",
      bodySize: p ? cs(p).fontSize : bodyStyle.fontSize,
      radius: (() => {
        const el = document.querySelector("button, [class*=card], [class*=btn]");
        return el ? cs(el).borderRadius : "";
      })(),
      mode,
    },
    headings,
    ctas,
    images,
    sections,
    ai,
    excerpt: txt(body.innerText).slice(0, 400),
    textLength: txt(body.innerText).length,
  };
}
"""

PRIVATE_NETS = [
    ipaddress.ip_network("10.0.0.0/8"),
    ipaddress.ip_network("172.16.0.0/12"),
    ipaddress.ip_network("192.168.0.0/16"),
    ipaddress.ip_network("127.0.0.0/8"),
    ipaddress.ip_network("169.254.0.0/16"),
    ipaddress.ip_network("::1/128"),
    ipaddress.ip_network("fc00::/7"),
]


def check_target(raw_url: str) -> str:
    """Return a normalised http(s) URL or raise ValueError for unsafe targets."""
    candidate = raw_url.strip()
    if not re.match(r"^https?://", candidate, re.I):
        candidate = f"https://{candidate}"
    parsed = urlparse(candidate)
    if parsed.scheme not in {"http", "https"}:
        raise ValueError(f"unsupported scheme: {parsed.scheme}")
    host = parsed.hostname or ""
    if not host:
        raise ValueError("missing host")
    if host in {"localhost", "localhost.localdomain"} or host.endswith(".local"):
        raise ValueError("private or localhost targets are blocked")
    try:
        for info in socket.getaddrinfo(host, None):
            address = ipaddress.ip_address(info[4][0])
            if any(address in net for net in PRIVATE_NETS):
                raise ValueError(f"target resolves to a private address ({address})")
    except socket.gaierror as exc:
        raise ValueError(f"cannot resolve host: {host}") from exc
    return parsed.geturl()


def robots_allows(url: str) -> tuple[bool, str]:
    parsed = urlparse(url)
    robots_url = f"{parsed.scheme}://{parsed.netloc}/robots.txt"
    parser = urllib.robotparser.RobotFileParser()
    parser.set_url(robots_url)
    try:
        parser.read()
    except Exception:
        return True, "robots.txt unavailable, crawl allowed"
    if parser.can_fetch("*", url):
        return True, "allowed by robots.txt"
    return False, "disallowed by robots.txt"


def slugify(url: str) -> str:
    parsed = urlparse(url)
    raw = f"{parsed.netloc}{parsed.path}".strip("/") or "page"
    return re.sub(r"[^a-z0-9]+", "-", raw.lower()).strip("-")[:60] or "page"


def crawl(url: str, out_dir: Path) -> dict:
    """Load the page in Chromium and return everything the later stages need."""
    target = check_target(url)
    allowed, policy_note = robots_allows(target)
    if not allowed:
        raise PermissionError(policy_note)

    started = time.time()
    out_dir.mkdir(parents=True, exist_ok=True)

    with sync_playwright() as playwright:
        browser = launch(playwright)
        try:
            page = new_page(browser)
            status = open_page(page, target)
            dismiss_cookie_walls(page)
            page.wait_for_timeout(600)
            data = page.evaluate(CAPTURE_JS)
            viewport_shot = shoot(page, out_dir, "viewport")
            full_shot = shoot(page, out_dir, "full", full=True)
            html = page.content()
        finally:
            browser.close()

    capture = {
        "url": target,
        "status": status,
        "fetchedAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "durationMs": int((time.time() - started) * 1000),
        "policy": policy_note,
        "htmlBytes": len(html.encode("utf-8")),
        "screenshots": {"viewport": str(viewport_shot), "full": str(full_shot)},
        **data,
    }

    (out_dir / "capture.json").write_text(json.dumps(capture, indent=2, ensure_ascii=False))
    (out_dir / "page.html").write_text(html, encoding="utf-8")
    return capture
