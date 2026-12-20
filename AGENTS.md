<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

# AIRE — repository notes

AI replication workspace: chat (Vercel AI SDK 7), conversations, settings, files,
memory, and a Playwright pipeline that analyses a public site and generates a
tested replica.

## Commands

```bash
npm run dev                 # port 12000
npm run typecheck           # tsc --noEmit, must stay clean
npm run build && npm start  # production check
npm run replicate -- <url>  # CLI against a running server
```

## Layout

- `app/api/*` — route handlers. Each imports from `lib/` only.
- `lib/store.ts` — JSON persistence in `data/db.json`. Reads from disk on every
  call and writes under `data/.db.lock`; do not reintroduce an in-process cache
  (Next.js instantiates a module once per route bundle, so caches diverge).
- `lib/providers.ts` — provider registry, env fallbacks, `resolveModel`.
- `lib/engine/*` — one module per pipeline stage; `run.ts` orchestrates and
  persists to `data/runs/<id>/`.
- `components/*` — client components. `app/*/page.tsx` are server components that
  read the store directly and pass plain objects down.

## Conventions

- AI SDK 7: `useChat` from `@ai-sdk/react` with `DefaultChatTransport`; messages
  are `UIMessage` with `parts`. Tool parts are `tool-<name>` with `state`,
  `input`, `output`, `approval`. Server side: `streamText` +
  `toUIMessageStreamResponse()`, `convertToModelMessages`, `stepCountIs`.
- No markdown dependency: `components/Markdown.tsx` renders a safe subset
  without `dangerouslySetInnerHTML`.
- Styling is hand-written CSS in `app/globals.css` (dark, violet accent). No
  Tailwind.
- Replication output must always carry the provenance banner and stay free of
  references to the source site's private APIs.

## Gotchas

- Next.js blocks dev asset requests from the runtime work hosts; the hosts are
  listed in `next.config.ts` under `allowedDevOrigins`. Without it the UI renders
  server-side but never hydrates.
- Playwright uses `playwright-core` with `CHROMIUM_PATH` (default
  `/usr/bin/chromium`) and `--no-sandbox`.
- `data/` is runtime state. Do not commit it.

## Python engine (skill package)

`.agents/skills/ai-replication-engine/` is a second, standalone implementation of
the same pipeline: `crawler/` (policy + Playwright capture), `agents/` (website,
AI surface, replication, testing), `backend/` (FastAPI, LLM connector, chat,
memory, documents). It writes to `output/` and is the better fit for a VPS.

```bash
cd .agents/skills/ai-replication-engine
./install.sh && source .venv/bin/activate
uvicorn backend.main:app --port 12001        # runs on the work-2 host
```

- Dependencies live in `requirements.txt`; `install.sh` creates `.venv` and
  reuses `/usr/bin/chromium` when present.
- `output/`, `.env` and `.venv/` are ignored by git — never commit run artifacts.
- `docker compose config` validates the compose file without a daemon; the
  frontend service mounts the repository root.
- Both engines must reject private targets. The Python API does it in the
  endpoint (`check_target`) and again inside `crawl()`.

## Runtime (local instance)

- `./serve.sh` brings up everything: Ollama on 11434, python engine on 12001, web app (production build) on 12000.
- Local model lives at `~/ollama/bin/ollama` with `qwen2.5:1.5b`; the app is configured with provider `ollama`, base URL `http://127.0.0.1:11434/v1`.
- The web app must be built (`npm run build`) before `next start`; `serve.sh` assumes the build exists.
- Data: `data/db.json`, `data/runs/<id>/`, `data/uploads/`.

## Android app (APK)

- Source: `android/` (plain `Activity` + `WebView`, no AndroidX, no external deps).
- Toolchain lives outside the repo: `~/jdk` (Temurin 17), `~/android-sdk`, `~/gradle/gradle-8.7`.
- Build: `cd android && JAVA_HOME=~/jdk ANDROID_HOME=~/android-sdk ~/gradle/gradle-8.7/bin/gradle assembleRelease --no-daemon`
- The release variant is signed with the debug keystore, which is fine for sideloading but not for Play.
- Published artifact: `public/anunna-ai-1.0.apk`, served by `app/api/apk/route.ts` (`next start` did not serve it from `public/`).
- The app asks for a server URL on first launch (default: the current sandbox URL) and remembers it; menu has "Server URL" and "Reload".

## Replica navigation

- `crawlPages` saves each extra page as `page-N.html` and records `file` on the
  page summary, so links can point at a local copy.
- `renderReplicaHtml(spec, pages)` rewrites nav and action links that resolve to
  a crawled page (absolute or root-relative) to that page's file. Links to pages
  that were not crawled keep the original target.
- `localizePageLinks` in `run.ts` does the same inside the saved page files.
- Remote runs upload the page files as assets (cap 2.8 MB each, 6 MB total,
  ingest accepts 4 MB of base64); preview serves them at `?p=N`, export ships
  them as `page-N.html` and both fall back to the durable store.
