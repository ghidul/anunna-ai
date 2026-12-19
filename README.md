# Anunna AI — reverse engineering engine

**Live:** https://anunna-ai.onrender.com · **Android:** https://anunna-ai.onrender.com/api/apk

The Render free instance sleeps after ~15 minutes idle, so the first request
can take ~30 seconds. It has no persistent disk: conversations and runs reset
on every deploy.

Give Anunna AI a public URL. It loads the page in a real browser, extracts the design
system, the section structure and the AI surface, generates a self-contained
replica, then tests that replica in a browser. The same workspace holds a chat
client with tools, long-term memory and document upload, so the replica can be
driven and refined conversationally.

It replicates **observable behaviour** — layout, tokens, flows, copy structure.
It never copies proprietary code, weights, private endpoints, or anything behind
a login or a paywall.

```
            URL
             │
      Crawl policy ── robots.txt · SSRF guard
             │
   Website Analyzer ── Playwright · DOM · computed styles · screenshots
             │
   Source Inspector ── framework fingerprints
             │
 AI Architecture Analyzer ── composer · model picker · uploads · memory · agents
             │
      LLM Reasoning ── optional copy pass (skipped without a provider)
             │
  Replication Engine ── spec.json + standalone replica.html
             │
    Testing Engine ── real-browser assertions
             │
        chat · memory · files
```

## Quick start

```bash
npm install
npm run dev                       # http://localhost:12000
```

No API key is required. Without a provider the pipeline is fully deterministic
and the chat answers with local tooling only.

To enable streaming answers, open any chat → **Settings** and add a provider
(OpenAI, Anthropic, OpenRouter, Groq, Mistral, DeepSeek, Together, or a local
Ollama endpoint). Keys are stored server-side in `data/db.json`.

```bash
npm run replicate -- https://example.com    # CLI, needs the server running
npm run typecheck
npm run build && npm start
```

## What each surface does

**Overview** — model status, workspace counters, pipeline map, recent runs.

**Chat** — streaming chat (Vercel AI SDK 7), persisted transcripts, tool calls
with approval gates, memory toggle, file attachments, provider settings.

Tools available to the model:

| Tool | Purpose | Approval |
| --- | --- | --- |
| `fetch_page` | read a public page as text | no |
| `remember_fact` | write to long-term memory | no |
| `crawl_site` | full Playwright capture of a URL | yes |
| `start_replication` | run the whole pipeline | yes |
| `check_replication` | poll a run | no |

**Replicate** — URL form, live stage progress, source screenshot, extracted
tokens, section map, AI-surface report, replica preview, spec JSON and the
browser test report.

**Memory** — facts extracted from user messages (deterministic patterns) and
from the `remember_fact` tool, ranked by keyword overlap per turn.

**Files** — PDF (`unpdf`), DOCX (`mammoth`) and plain text extraction, summarised
into the system prompt.

## API

| Method | Route | Notes |
| --- | --- | --- |
| `POST` | `/api/chat` | AI SDK UI message stream |
| `GET/POST` | `/api/conversations` | list / create |
| `GET/PATCH/DELETE` | `/api/conversations/[id]` | load / save transcript / delete |
| `GET/POST` | `/api/settings` | provider config (key never returned) |
| `GET/POST/DELETE` | `/api/files` | list / upload / delete |
| `GET/POST/DELETE` | `/api/memory` | list / add / forget |
| `GET/POST` | `/api/replicate` | list runs / start run |
| `GET` | `/api/replicate/[id]` | run state |
| `GET` | `/api/replicate/[id]/preview` | replica HTML |
| `GET` | `/api/replicate/[id]/asset?name=` | screenshots, spec, replica |
| `GET` | `/api/status` | model + counters |

## Configuration

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `12000` | dev/start port |
| `CHROMIUM_PATH` | `/usr/bin/chromium` | browser used by capture and tests |
| `Anunna AI_DEV_ORIGINS` | – | extra comma-separated hosts allowed in dev |
| `OPENAI_API_KEY` / `ANTHROPIC_API_KEY` / `OPENROUTER_API_KEY` / `OLLAMA_BASE_URL` | – | fallback credentials when none are stored in the UI |

## Data

Everything lives in `data/`: `db.json` (conversations, memory, files, settings),
`runs/<id>/` (spec, screenshots, replica), `uploads/` (raw documents). Delete the
folder to reset the workspace. The file is written under a cross-process lock,
so parallel route handlers cannot lose writes.

## Guardrails

- robots.txt is checked before every crawl; disallowed paths are refused.
- Private, loopback and non-HTTP targets are rejected.
- External crawls from chat require explicit approval.
- Replicas ship with a provenance banner and no reference to private APIs.

## Stack

Next.js 16 (App Router) · React 19 · Vercel AI SDK 7 · Playwright · Cheerio ·
Zod · unpdf · mammoth · plain JSON storage.
