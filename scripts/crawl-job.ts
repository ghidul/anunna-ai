/**
 * Runs one replication on a GitHub runner and posts the result to the app.
 * Inputs come from the workflow_dispatch payload as environment variables.
 */
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { runReplicationSync } from '../lib/engine/run';

const url = process.env.INPUT_URL ?? '';
const runId = process.env.INPUT_RUN_ID ?? '';
const key = process.env.INPUT_KEY ?? '';
const callback = (process.env.INPUT_CALLBACK ?? '').replace(/\/$/, '');
const useModel = process.env.INPUT_MODEL === '1';

const ASSETS = ['shot-viewport.png', 'shot-full.png'];
const MAX_ASSET_BYTES = 700_000;

async function main() {
  if (!url || !runId || !key || !callback) {
    throw new Error('url, run_id, key and callback are required');
  }

  console.log(`crawling ${url} as ${runId}`);
  const record = await runReplicationSync(url, { model: null, id: runId, useLLM: useModel });
  console.log(`finished with status ${record.status}`);
  for (const stage of record.stages) {
    console.log(`  ${stage.id.padEnd(9)} ${stage.status.padEnd(8)} ${stage.detail}`);
  }

  const dir = path.join(process.env.ANUNNA_DATA_DIR || 'data', 'runs', record.id);
  const assets: Record<string, string> = {};
  for (const name of ASSETS) {
    const buf = await fs.readFile(path.join(dir, name)).catch(() => null);
    if (buf && buf.byteLength <= MAX_ASSET_BYTES) assets[name] = buf.toString('base64');
  }

  const res = await fetch(`${callback}/api/replicate/ingest`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ run_id: record.id, key, record, assets }),
  });
  console.log(`ingest -> ${res.status} ${(await res.text()).slice(0, 200)}`);
  if (!res.ok) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
