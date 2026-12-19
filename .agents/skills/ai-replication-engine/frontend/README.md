# Frontend

The conversational workspace is the Next.js application at the repository root
(`/workspace/project`): App Router, AI SDK 7, chat, conversations, settings,
memory, file upload and the replicate console.

It runs on port 12000:

```bash
npm install
npm run dev
```

## Two engines, one contract

| Concern | Next.js app (`app/api/*`) | Python engine (`backend/main.py`) |
| --- | --- | --- |
| Chat streaming | `/api/chat` (AI SDK UI stream) | `POST /chat` (JSON) |
| Replication | `/api/replicate` | `POST /replicate` |
| Memory | `/api/memory` | `/memory` |
| Files | `/api/files` | `/documents` |
| Settings | `/api/settings` | environment variables |

Both implement the same stages and write the same kind of artifacts, so the
workspace works whether the pipeline runs in-process (Node) or as a service.

## Pointing the workspace at the Python engine

Set `AIRE_BACKEND_URL` (for example `http://localhost:12001`) and use
`client.ts` in this folder:

```ts
import { analyze, startReplication, pollRun } from './client';

const run = await startReplication('https://example.com');
const finished = await pollRun(run.id, (r) => console.log(r.status));
```

The Python service is the better fit for a VPS deployment: it keeps Playwright,
uploads and long-running crawls out of the Next.js request path.
