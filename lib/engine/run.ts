import { promises as fs } from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import type { LanguageModel } from 'ai';
import { RUNS_DIR } from '../store';
import { listKeys, readJson, writeJson } from '../durable';
import { limitMb, usedMb } from '../mem';
import { captureSite, closeBrowser } from './capture';
import { polishSpec } from './enrich';
import { assertPublicTarget, checkRobots } from './policy';
import { renderReplicaHtml } from './render';
import { buildSpec, type SiteSpec } from './spec';
import { testReplica, type TestReport } from './test';

export type StageStatus = 'pending' | 'running' | 'done' | 'failed' | 'skipped';

export type Stage = {
  id: string;
  label: string;
  status: StageStatus;
  detail: string;
  ms: number;
};

export type RunRecord = {
  id: string;
  url: string;
  slug: string;
  createdAt: string;
  updatedAt: string;
  status: 'running' | 'done' | 'failed';
  llm: boolean;
  durationMs: number;
  stages: Stage[];
  spec: SiteSpec | null;
  report: TestReport | null;
  replicaHtml?: string;
  remote?: boolean;
  capture: {
    title: string;
    finalUrl: string;
    htmlBytes: number;
    screenshot: string;
    fullScreenshot: string;
    consoleErrors: string[];
    aiSignals: string[];
    pages: { url: string; title: string; headings: string[]; note: string; file?: string }[];
    interaction: {
      attempted: boolean;
      submitted: boolean;
      replyAppeared: boolean;
      streaming: boolean;
      confidence: 'high' | 'low';
      latencyMs: number;
      replyExcerpt: string;
      note: string;
    };
  } | null;
  error: string;
};

const STAGE_LABELS: [string, string][] = [
  ['policy', 'Crawl policy & robots.txt'],
  ['capture', 'Website Analyzer (Playwright)'],
  ['spec', 'Source + structure analyzer'],
  ['ai', 'AI architecture analyzer'],
  ['llm', 'LLM reasoning & copy pass'],
  ['render', 'Replication engine (codegen)'],
  ['test', 'Testing engine (browser checks)'],
];

const inflight = new Map<string, Promise<void>>();
const LOW_MEM = process.env.ANUNNA_LOW_MEM === '1';
const MAX_CONCURRENT = Number(process.env.ANUNNA_MAX_RUNS || (LOW_MEM ? 1 : 2));
const MEM_CEILING_MB = Number(process.env.ANUNNA_MEM_CEILING_MB || 300);

export function busy(): boolean {
  return inflight.size >= MAX_CONCURRENT;
}

/**
 * Chromium is the memory hog; if the process is already close to the instance
 * limit, fail the run instead of letting the kernel kill the whole service.
 */
async function memoryTight(): Promise<number | null> {
  // A GitHub runner has gigabytes to spare; the guard only makes sense on the small instance.
  if ((await limitMb()) > 1_024) return null;
  const mb = await usedMb();
  return mb > MEM_CEILING_MB ? mb : null;
}

function runDir(id: string) {
  return path.join(RUNS_DIR, id);
}

function runFile(id: string) {
  return path.join(RUNS_DIR, `${id}.json`);
}

async function writeRun(record: RunRecord) {
  record.updatedAt = new Date().toISOString();
  await writeJson(`run/${record.id}`, record);
}

const STALE_MS = 10 * 60_000;

export async function getRun(id: string): Promise<RunRecord | null> {
  const record = await readJson<RunRecord>(`run/${id}`);
  if (!record) return null;
  const stale = Date.now() - Date.parse(record.updatedAt) > STALE_MS;
  if (record.status === 'running' && stale && !inflight.has(id)) {
    record.status = 'failed';
    record.error = 'The run stopped reporting back — the instance probably restarted. Start it again.';
    for (const stage of record.stages) {
      if (stage.status === 'running') stage.status = 'failed';
      else if (stage.status === 'pending') stage.status = 'skipped';
    }
    await writeRun(record);
  }
  return record;
}

export async function listRuns(): Promise<
  Pick<RunRecord, 'id' | 'url' | 'slug' | 'status' | 'createdAt' | 'durationMs'>[]
> {
  const keys = await listKeys('run/');
  const records = await Promise.all(keys.map((k) => readJson<RunRecord>(k)));
  return records
    .filter((r): r is RunRecord => Boolean(r))
    .map((r) => ({
      id: r.id,
      url: r.url,
      slug: r.slug,
      status: r.status,
      createdAt: r.createdAt,
      durationMs: r.durationMs,
    }))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 25);
}

export function assetPath(id: string, name: string) {
  const safe = path.basename(name);
  if (!/^[\w.-]+$/.test(safe)) return null;
  return path.join(runDir(id), safe);
}

const DURABLE_ASSETS = ['shot-viewport.png', 'shot-full.png', 'replica.html', 'spec.json'];
const DURABLE_ASSET_MAX = 900_000;

/** Render's disk is wiped on every deploy; keep the screenshots and the replica in the store too. */
const PAGE_FILE_MAX = 3_000_000;

/** Crawled pages keep absolute links to the original host; point the ones we saved at their local copy. */
async function localizePageLinks(
  dir: string,
  pages: { url: string; file?: string }[],
): Promise<void> {
  const saved = pages
    .filter((p) => p.file)
    .map((p) => {
      const url = p.url.replace(/\/$/, '');
      const pathname = new URL(url).pathname.replace(/\/$/, '');
      return { forms: [url, `${url}/`, pathname, `${pathname}/`], file: p.file! };
    })
    .filter((entry) => entry.forms[2] !== '');
  if (!saved.length) return;
  for (const page of pages) {
    if (!page.file) continue;
    const target = path.join(dir, page.file);
    const stat = await fs.stat(target).catch(() => null);
    if (!stat || stat.size > PAGE_FILE_MAX) continue;
    let html = await fs.readFile(target, 'utf8').catch(() => null);
    if (!html) continue;
    for (const link of saved) {
      for (const form of link.forms) {
        html = html.split(`href="${form}"`).join(`href="${link.file}"`);
      }
    }
    await fs.writeFile(target, html, 'utf8');
  }
}

async function persistAssets(id: string, extra: string[] = []) {
  for (const name of [...DURABLE_ASSETS, ...extra]) {
    const file = assetPath(id, name);
    if (!file) continue;
    const buf = await fs.readFile(file).catch(() => null);
    if (!buf || buf.byteLength > DURABLE_ASSET_MAX) continue;
    await writeJson(`asset/${id}/${name}`, { base64: buf.toString('base64') }).catch(() => undefined);
  }
}

async function execute(record: RunRecord, model: LanguageModel | null) {
  const started = Date.now();
  // A crawler that wedges must not hold the instance: drop the browser and let the error path run.
  const watchdog = setTimeout(
    () => void closeBrowser(),
    Number(process.env.ANUNNA_RUN_LIMIT_MS || 240_000),
  );
  const dir = runDir(record.id);
  const stage = (id: string) => record.stages.find((s) => s.id === id)!;

  const tight = await memoryTight();
  if (tight) {
    record.status = 'failed';
    record.error = `Instance is using ${tight} MB already; a browser crawl would push it over the limit. Try again in a minute or run it on the GitHub runner.`;
    await writeRun(record);
    clearTimeout(watchdog);
    return;
  }

  const begin = (id: string) => {
    const s = stage(id);
    s.status = 'running';
    s.detail = '';
  };
  const finish = (id: string, detail: string, status: StageStatus = 'done') => {
    const s = stage(id);
    s.status = status;
    s.detail = detail;
  };
  const fail = (id: string, err: unknown) => {
    const s = stage(id);
    s.status = 'failed';
    s.detail = err instanceof Error ? err.message : String(err);
  };

  try {
    await fs.mkdir(dir, { recursive: true });

    begin('policy');
    const policyStart = Date.now();
    const target = await assertPublicTarget(record.url);
    const robots = await checkRobots(target.href);
    if (!robots.allowed) {
      fail('policy', robots.reason);
      throw new Error(`Blocked by policy: ${robots.reason}`);
    }
    finish('policy', robots.reason);
    stage('policy').ms = Date.now() - policyStart;
    await writeRun(record);

    begin('capture');
    const captureStart = Date.now();
    const capture = await captureSite(target.href, dir);
    record.capture = {
      title: capture.title,
      finalUrl: capture.finalUrl,
      htmlBytes: capture.htmlBytes,
      screenshot: capture.screenshot,
      fullScreenshot: capture.fullScreenshot,
      consoleErrors: capture.consoleErrors,
      aiSignals: capture.ai.signals,
      pages: capture.pages.map((p) => ({
        url: p.url,
        title: p.title,
        headings: p.headings,
        note: p.note,
        file: p.file,
      })),
      interaction: {
        attempted: capture.interaction.attempted,
        submitted: capture.interaction.submitted,
        replyAppeared: capture.interaction.replyAppeared,
        streaming: capture.interaction.streaming,
        confidence: capture.interaction.confidence,
        latencyMs: capture.interaction.latencyMs,
        replyExcerpt: capture.interaction.replyExcerpt,
        note: capture.interaction.note,
      },
    };
    finish(
      'capture',
      `${capture.sections.length} blocks · ${capture.headings.length} headings · ${capture.tech.length} tech fingerprints · ${capture.pages.length} extra pages · probe: ${capture.interaction.note}`,
    );
    stage('capture').ms = Date.now() - captureStart;
    await writeRun(record);
    // The rest of the run is text and CPU work; keep the ~250 MB browser out of it.
    await closeBrowser();

    begin('spec');
    const specStart = Date.now();
    const spec = buildSpec(capture);
    record.spec = spec;
    record.slug = spec.slug;
    finish(
      'spec',
      `${spec.sections.length} sections classified · ${spec.theme.palette.length} design tokens`,
    );
    stage('spec').ms = Date.now() - specStart;
    await writeRun(record);

    begin('ai');
    const aiStart = Date.now();
    finish(
      'ai',
      spec.ai.detected
        ? `AI surface detected: ${spec.ai.signals.slice(0, 4).join(', ') || 'chat composer'}`
        : 'No conversational AI surface observed on this page',
    );
    stage('ai').ms = Date.now() - aiStart;

    begin('llm');
    if (model) {
      const llmStart = Date.now();
      try {
        record.spec = await polishSpec(spec, model);
        finish('llm', 'Copy and section titles refined by the configured model');
      } catch (err) {
        finish('llm', `Skipped: ${(err as Error).message.slice(0, 120)}`, 'skipped');
      }
      stage('llm').ms = Date.now() - llmStart;
    } else {
      finish('llm', 'No model configured — deterministic pipeline only', 'skipped');
    }
    await writeRun(record);

    begin('render');
    const renderStart = Date.now();
    const pages = record.capture?.pages ?? [];
    await localizePageLinks(dir, pages);
    const html = renderReplicaHtml(record.spec!, pages);
    const htmlPath = path.join(dir, 'replica.html');
    record.replicaHtml = html;
    await fs.writeFile(htmlPath, html, 'utf8');
    await fs.writeFile(path.join(dir, 'spec.json'), JSON.stringify(record.spec, null, 2), 'utf8');
    finish('render', `${(Buffer.byteLength(html) / 1024).toFixed(1)} KB standalone HTML + spec.json`);
    stage('render').ms = Date.now() - renderStart;
    await writeRun(record);

    begin('test');
    const testStart = Date.now();
    record.report = await testReplica(htmlPath, record.spec!, dir);
    finish(
      'test',
      `${record.report.passed} passed · ${record.report.failed} failed`,
      record.report.failed > 0 ? 'failed' : 'done',
    );
    stage('test').ms = Date.now() - testStart;

    await persistAssets(
      record.id,
      (record.capture?.pages ?? []).map((p) => p.file).filter((f): f is string => Boolean(f)),
    );
    record.status = 'done';
  } catch (err) {
    record.status = 'failed';
    record.error = err instanceof Error ? err.message : String(err);
    const running = record.stages.find((s) => s.status === 'running');
    if (running) fail(running.id, err);
  } finally {
    clearTimeout(watchdog);
    record.durationMs = Date.now() - started;
    await writeRun(record);
    inflight.delete(record.id);
    // Chromium holds hundreds of MB; a small instance cannot keep it between runs.
    await closeBrowser();
  }
}

export async function startReplication(
  url: string,
  opts: { model?: LanguageModel | null; id?: string } = {},
): Promise<RunRecord> {
  if (!opts.id && busy()) {
    throw new Error(
      `The crawler is busy with ${inflight.size} runs. Try again in a minute.`,
    );
  }
  const id = opts.id ?? `run_${randomUUID().slice(0, 8)}`;
  const record: RunRecord = {
    id,
    url,
    slug: 'pending',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    status: 'running',
    llm: Boolean(opts.model),
    durationMs: 0,
    stages: STAGE_LABELS.map(([sid, label]) => ({ id: sid, label, status: 'pending', detail: '', ms: 0 })),
    spec: null,
    report: null,
    capture: null,
    error: '',
  };

  await writeRun(record);
  const task = execute(record, opts.model ?? null);
  inflight.set(id, task);
  return record;
}

export async function saveRun(record: RunRecord): Promise<void> {
  await writeJson(`run/${record.id}`, record);
}

export async function runReplicationSync(
  url: string,
  opts: { model?: LanguageModel | null; id?: string; useLLM?: boolean } = {},
) {
  const record = await startReplication(url, opts);
  await inflight.get(record.id);
  return (await getRun(record.id))!;
}
