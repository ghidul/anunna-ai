---
name: ai-replication-engine
description: Analyse a public AI product or website and rebuild its observable behaviour with your own models. Use when the user asks to replicate, clone or rebuild a site or AI chat product, wants a spec of a page's design system, or wants to know which AI features a product exposes. Covers the pipeline in lib/engine plus the chat, memory and file subsystems in this repo.
---

# AI replication engine

The engine reproduces **observable behaviour**: layout, design tokens, section
structure, copy structure and interaction affordances. It never copies
proprietary code, model weights, private endpoints or anything behind a login.
State that boundary whenever a user asks to "clone" a product.

## Pipeline

Each stage is a module in `lib/engine/`; `run.ts` orchestrates them and persists
every run to `data/runs/<id>/`.

| Stage | Module | What it produces |
| --- | --- | --- |
| Crawl policy | `policy.ts` | URL validation, SSRF guard, robots.txt verdict |
| Website Analyzer | `capture.ts` | Rendered DOM, computed styles, screenshots, headings, sections, CTAs |
| Source Inspector | `capture.ts` (`tech`) | Framework fingerprints from markup, scripts and headers |
| AI Architecture Analyzer | `spec.ts` (`analyseAi`) | Composer, message log, model picker, uploads, memory wording, agent/MCP signals |
| LLM Reasoning | `enrich.ts` | Optional copy cleanup; skipped without a provider |
| Replication Engine | `render.ts` | Self-contained `replica.html` generated from the spec |
| Testing Engine | `test.ts` | Real-browser assertions on tokens, structure, chat flow, responsive layout |

Run it from the UI (`/replicate`), the API (`POST /api/replicate`) or the CLI:

```bash
npm run dev                     # in one shell
npm run replicate -- https://example.com
```

## Rules for the agent

1. Resolve the URL first. Refuse `localhost`, private ranges, `file:` and
   non-HTTP schemes — `policy.ts` already enforces this, do not work around it.
2. Read `spec.json` before writing any code. Every claim about the target page
   must trace back to a captured field.
3. When the user asks for a feature the page does not expose, say so instead of
   inventing it. "Not observable from the public page" is a valid answer.
4. Replicas must carry the provenance banner and must not point at the original
   host's private APIs.
5. Prefer extending the spec (new field + renderer + test) over hardcoding page
   specific markup in `render.ts`.

## Related subsystems

- Chat: `app/api/chat/route.ts` streams with the AI SDK; tools are `fetch_page`,
  `remember_fact`, `crawl_site`, `start_replication`, `check_replication`.
  `crawl_site` requires user approval because it reaches the public internet.
- Memory: `lib/memory.ts` extracts facts deterministically and scores them by
  keyword overlap for each turn.
- Files: `lib/files.ts` extracts text from PDF (unpdf), DOCX (mammoth) and plain
  text, then injects a summary into the system prompt.

## Verification

After changing a stage, run the pipeline against two different sites (one
marketing page, one docs page) and confirm:

```bash
npm run typecheck
npm run replicate -- https://example.com
```

Both runs must end with `status done` and zero failed browser checks, or the
failure must be explainable by the source page itself.
