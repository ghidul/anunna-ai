/**
 * CLI front-end for the replication pipeline.
 * Usage: npm run replicate -- https://example.com [--base http://localhost:12000]
 */
const args = process.argv.slice(2);
const baseFlag = args.indexOf('--base');
const base = baseFlag >= 0 ? args[baseFlag + 1] : process.env.AIRE_BASE ?? 'http://localhost:12000';
const url = args.find((a) => !a.startsWith('--') && a !== base);

if (!url) {
  console.error('usage: npm run replicate -- <url> [--base http://localhost:12000]');
  process.exit(1);
}

type Stage = { id: string; label: string; status: string; detail: string; ms: number };
type Run = {
  id: string;
  status: string;
  durationMs: number;
  error: string;
  stages: Stage[];
  spec: { sections: { kind: string }[]; tech: string[]; ai: { detected: boolean } } | null;
  report: { passed: number; failed: number; checks: { name: string; ok: boolean }[] } | null;
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function main() {
  let res: Response;
  try {
    res = await fetch(`${base}/api/replicate`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ url }),
    });
  } catch {
    console.error(`cannot reach ${base} — start it with "npm run dev" first`);
    process.exit(1);
  }

  const created = (await res.json()) as { run?: Run; error?: string };
  if (!created.run) {
    console.error(`failed to start: ${created.error ?? res.status}`);
    process.exit(1);
  }

  const id = created.run.id;
  console.log(`run ${id} started for ${url}\n`);

  const printed = new Set<string>();
  let run = created.run;

  while (run.status === 'running') {
    for (const stage of run.stages) {
      if (stage.status === 'pending' || printed.has(stage.id)) continue;
      printed.add(stage.id);
      const mark = stage.status === 'done' ? '✓' : stage.status === 'failed' ? '✗' : '–';
      console.log(` ${mark} ${stage.label.padEnd(34)} ${(stage.detail || stage.status).slice(0, 90)}`);
    }
    await sleep(700);
    run = ((await (await fetch(`${base}/api/replicate/${id}`)).json()) as { run: Run }).run;
  }

  for (const stage of run.stages) {
    if (stage.status === 'pending' || printed.has(stage.id)) continue;
    printed.add(stage.id);
    const mark = stage.status === 'done' ? '✓' : stage.status === 'failed' ? '✗' : '–';
    console.log(` ${mark} ${stage.label.padEnd(34)} ${(stage.detail || stage.status).slice(0, 90)}`);
  }

  console.log('');
  if (run.error) console.log(`error: ${run.error}`);
  if (run.spec) {
    console.log(`sections   ${run.spec.sections.map((s) => s.kind).join(', ')}`);
    console.log(`tech       ${run.spec.tech.join(', ') || '—'}`);
    console.log(`ai surface ${run.spec.ai.detected ? 'detected' : 'not detected'}`);
  }
  if (run.report) console.log(`tests      ${run.report.passed} passed, ${run.report.failed} failed`);
  console.log(`duration   ${(run.durationMs / 1000).toFixed(1)}s`);
  console.log(`open       ${base}/replicate/${id}`);
  process.exit(run.status === 'done' ? 0 : 1);
}

void main();
