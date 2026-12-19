---
name: ai-replication-engine
description: Analyse a public AI product or website and rebuild its observable behaviour with your own models. Use when the user asks to replicate, clone or rebuild a site or AI chat product, wants a spec of a page's design system, or wants to know which AI features a product exposes. Ships a Python engine (crawler, backend, agents) plus the Next.js workspace in this repository.
---

# AI replication engine

Replicates **observable behaviour**: layout, design tokens, section structure,
copy structure and interaction affordances. Never proprietary code, model
weights, private endpoints, or anything behind a login. Say that boundary out
loud whenever a user asks to "clone" a product.

## Two entry points, same stages

| | Next.js workspace | Python engine |
| --- | --- | --- |
| Start | `npm run dev` (port 12000) | `./install.sh && source .venv/bin/activate && uvicorn backend.main:app --port 12001` |
| One run | `npm run replicate -- <url>` | `curl -X POST localhost:12001/replicate -d '{"url":"<url>"}'` |
| Stages | `lib/engine/*` | `crawler/`, `agents/`, `backend/` |
| Artifacts | `data/runs/<id>/` | `output/` |

## Pipeline

| Stage | Python | TypeScript |
| --- | --- | --- |
| Crawl policy (SSRF, robots) | `crawler/crawler.py` | `lib/engine/policy.ts` |
| Website Analyzer | `crawler/crawler.py` | `lib/engine/capture.ts` |
| Source Inspector | `crawler/source_analyzer.py` | `lib/engine/capture.ts` |
| AI Architecture Analyzer | `agents/ai_analyzer.py` | `lib/engine/spec.ts` |
| LLM Reasoning (optional) | `backend/llm_engine.py` | `lib/engine/enrich.ts` |
| Replication Engine | `agents/replication_agent.py` | `lib/engine/render.ts` |
| Testing Engine | `agents/testing_agent.py` | `lib/engine/test.ts` |

Every run produces `spec.json` (tokens, sections, AI plan) plus a standalone
`index.html`, and the testing agent asserts both in a real browser.

## Rules for the agent

1. Resolve the URL first. Refuse `localhost`, private ranges, `file:` and other
   schemes. Both engines enforce this; do not work around it.
2. Read `spec.json` before writing code. Every claim about the target page must
   trace back to a captured field.
3. When a requested feature is not exposed by the page, say "not observable from
   the public page" instead of inventing it.
4. Replicas must carry the provenance banner and must not reference the source
   host's private APIs.
5. Extend the spec (new field + renderer + test) rather than hardcoding page
   specific markup.

## Subsystems

- Chat: `backend/chat_engine.py` (Python) and `app/api/chat/route.ts` (Next.js).
  Tools: `fetch_page`, `remember_fact`, `crawl_site` (approval required),
  `start_replication` (approval required), `check_replication`.
- Memory: `backend/memory.py` / `lib/memory.ts`. Deterministic extraction,
  keyword-overlap retrieval per turn.
- Files: `backend/document_engine.py` / `lib/files.ts`. PDF (pypdf/unpdf),
  DOCX (zip/xml or mammoth), HTML, plain text.

## Verification

After changing a stage:

```bash
python -m compileall crawler backend agents
npx tsc --noEmit
npm run replicate -- https://example.com
curl -s -X POST localhost:12001/replicate -d '{"url":"https://example.com"}'
```

Both runs must end `done` with zero failed browser checks, or the failure must be
explainable by the source page itself (for example, a page with no headings and
no sections — example.com is one).
