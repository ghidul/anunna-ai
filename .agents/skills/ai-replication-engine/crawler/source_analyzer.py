"""Source Inspector: name the stack from public markup and response headers."""

import re

FINGERPRINTS: list[tuple[str, str]] = [
    ("Next.js", r"__NEXT_DATA__|/_next/static|self\.__next_f"),
    ("React", r"data-reactroot|react-dom|__REACT_DEVTOOLS"),
    ("Vue", r"data-v-[0-9a-f]{6,}|__VUE__|vue\.runtime"),
    ("Nuxt", r"__NUXT__|_nuxt/"),
    ("Svelte", r"svelte-[a-z0-9]{6,}|__sveltekit"),
    ("Astro", r"astro-island|data-astro-"),
    ("Gatsby", r"___gatsby|gatsby-focus-wrapper"),
    ("Docusaurus", r"docusaurus"),
    ("WordPress", r"wp-content|wp-includes"),
    ("Shopify", r"cdn\.shopify\.com|shopify-section"),
    ("Webflow", r"webflow\.(js|css)|data-wf-page"),
    ("Framer", r"framer\.com|data-framer"),
    ("Hugo", r"/hugo/|hugo-theme"),
    ("Tailwind CSS", r"tailwind"),
    ("Bootstrap", r"bootstrap(\.min)?\.(css|js)|class=\"[^\"]*\b(container-fluid|col-md-)"),
]

HEADER_FINGERPRINTS: list[tuple[str, str]] = [
    ("Vercel", r"x-vercel|vercel"),
    ("Cloudflare", r"cloudflare|cf-ray"),
    ("Netlify", r"netlify"),
    ("Fastly", r"fastly"),
    ("GitHub Pages", r"github\.com"),
]


def analyze(html: str, headers: dict[str, str] | None = None) -> dict:
    tech: list[str] = []
    for name, pattern in FINGERPRINTS:
        if re.search(pattern, html, re.I):
            tech.append(name)

    header_blob = " ".join(f"{k}: {v}" for k, v in (headers or {}).items()).lower()
    for name, pattern in HEADER_FINGERPRINTS:
        if re.search(pattern, header_blob):
            tech.append(f"{name} (edge)")

    scripts = sorted(set(re.findall(r'<script[^>]+src="([^"]+)"', html)))[:20]
    stylesheets = sorted(set(re.findall(r'<link[^>]+rel="stylesheet"[^>]*href="([^"]+)"', html)))[:10]
    generator = re.search(r'<meta[^>]+name="generator"[^>]+content="([^"]+)"', html, re.I)

    return {
        "tech": tech,
        "scripts": scripts,
        "stylesheets": stylesheets,
        "generator": generator.group(1) if generator else "",
    }
