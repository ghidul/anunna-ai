# Anunna AI — reverse engineering engine

Analyse a public AI product or website, describe what is observable, then rebuild
that behaviour with your own models. The package ships a Python engine (crawler,
backend, agents) and documents how the Next.js workspace in this repository uses
it.

It replicates **observable behaviour** — layout, design tokens, section structure,
flows, copy structure. It never copies proprietary code, model weights, private
endpoints, or anything behind a login or paywall.

```
ai-replication-engine/
├── SKILL.md               agent-facing contract (how to run the engine)
├── README.md              this file
├── install.sh             venv + deps + browser check
├── Dockerfile             python engine image
├── docker-compose.yml     backend + Next.js workspace
├── requirements.txt
├── .env.example
│
├── crawler/
│   ├── crawler.py         policy (SSRF, robots) + Playwright capture
│   ├── source_analyzer.py stack fingerprints
│   └── screenshot.py      browser launch + screenshots
│
├── backend/
│   ├── main.py            FastAPI: /analyze /replicate /chat /memory /documents
│   ├── llm_engine.py      one interface over OpenAI-compatible APIs + Anthropic
│   ├── chat_engine.py     conversation, memory injection, page fetching
│   ├── memory.py          deterministic fact extraction + keyword retrieval
│   ├── document_engine.py PDF, DOCX, HTML and text extraction
│   └── store.py           output layout and run records
│
├── frontend/              notes + client for the Next.js workspace
│
├── agents/
│   ├── website_agent.py   crawl + stack analysis
│   ├── ai_analyzer.py     observable AI surface
│   ├── replication_agent.py spec + standalone replica renderer
│   └── testing_agent.py   real-browser assertions
│
└── output/
    ├── analysis/          <slug>.json
    ├── screenshots/       source and replica captures
    └── generated_projects/<slug>/{index.html,spec.json,report.json,README.md}
```

## Quick start

```bash
./install.sh                     # venv, deps, .env, output dirs
source .venv/bin/activate
uvicorn backend.main:app --port 12001
```

Then either use the Next.js workspace (`npm run dev` at the repository root) or
call the API directly:

```bash
curl -s -X POST localhost:12001/replicate \
  -H 'content-type: application/json' \
  -d '{"url":"https://example.com"}' | jq -r '.run.id'

curl -s localhost:12001/runs/<id> | jq '.run.stages'
```

No provider key is required. Without one the pipeline is deterministic and the
chat returns local tooling guidance. Add `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`,
`OPENROUTER_API_KEY`, `GROQ_API_KEY`, `DEEPSEEK_API_KEY`, `MISTRAL_API_KEY`,
`TOGETHER_API_KEY` or `OLLAMA_BASE_URL` to enable model answers and the optional
copy-refinement pass.

## Stages

| Stage | File | Output |
| --- | --- | --- |
| Crawl policy | `crawler/crawler.py` | URL validation, SSRF guard, robots verdict |
| Website Analyzer | `crawler/crawler.py` | DOM, computed styles, tokens, sections, screenshots |
| Source Inspector | `crawler/source_analyzer.py` | framework and edge fingerprints |
| AI Architecture Analyzer | `agents/ai_analyzer.py` | composer, message log, model picker, uploads, memory/agent wording, entry points |
| Replication Engine | `agents/replication_agent.py` | `spec.json` + `index.html` |
| Testing Engine | `agents/testing_agent.py` | browser report in `report.json` |

## API

| Method | Route | Purpose |
| --- | --- | --- |
| `GET` | `/health` | engine status, model label, chromium presence |
| `POST` | `/analyze` | crawl one URL, return analysis + AI surface |
| `POST` | `/replicate` | start a full run, returns a run id |
| `GET` | `/runs`, `/runs/{id}` | run list and detail with per-stage status |
| `POST` | `/chat` | `{message, docIds, useMemory}` → reply, model, memory used |
| `GET/POST/DELETE` | `/memory` | list, add, forget facts |
| `GET/POST` | `/documents` | list and upload documents |
| `GET` | `/output/...` | screenshots, analysis JSON, generated projects |

## Docker

```bash
cp .env.example .env
docker compose up --build        # backend :12001, workspace :12000
```

The `frontend` service mounts the repository root (three levels up) into
`/app` and runs the Next.js dev server.

## Guardrails

- robots.txt is checked before every crawl; disallowed paths are refused.
- Loopback, private-range and non-HTTP targets are rejected at the API boundary
  and again inside the crawler.
- Generated replicas carry a provenance banner and no reference to private APIs.
- Uploads are capped at 20 MB and stored under `output/documents/`.
