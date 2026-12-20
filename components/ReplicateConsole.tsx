'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';

type Stage = { id: string; label: string; status: string; detail: string; ms: number };

type Run = {
  id: string;
  url: string;
  slug: string;
  createdAt: string;
  status: 'running' | 'done' | 'failed';
  durationMs: number;
  llm: boolean;
  error: string;
  stages: Stage[];
  spec: {
    brand: { name: string; title: string; description: string; logo: string };
    theme: {
      bg: string;
      text: string;
      accent: string;
      palette: string[];
      fonts: { heading: string; body: string };
      sizes: { h1: string; h2: string; body: string };
      radius: string;
      darkMode: boolean;
    };
    nav: { label: string; href: string }[];
    sections: { id: string; kind: string; heading: string; items: { title: string }[] }[];
    ai: { detected: boolean; signals: string[]; modules: string[]; capabilities: Record<string, boolean> };
    tech: string[];
    notes: string[];
  } | null;
  remote?: boolean;
  report: {
    passed: number;
    failed: number;
    durationMs: number;
    checks: { name: string; ok: boolean; detail: string }[];
  } | null;
  capture: {
    title: string;
    finalUrl: string;
    htmlBytes: number;
    screenshot: string;
    fullScreenshot: string;
    consoleErrors: string[];
    aiSignals: string[];
    pages?: { url: string; title: string; headings: string[]; note: string }[];
    interaction?: {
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
};

type RunSummary = { id: string; url: string; status: string; createdAt: string; durationMs: number };

const TABS = ['Overview', 'Replica', 'Spec', 'Tests'] as const;

export function ReplicateConsole({ initialRun }: { initialRun: Run | null }) {
  const [url, setUrl] = useState('https://example.com');
  const [run, setRun] = useState<Run | null>(initialRun);
  const [runs, setRuns] = useState<RunSummary[]>([]);
  const [tab, setTab] = useState<(typeof TABS)[number]>('Overview');
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState('');

  const loadRuns = useCallback(async () => {
    const res = await fetch('/api/replicate').then((r) => r.json()).catch(() => ({ runs: [] }));
    setRuns(res.runs ?? []);
  }, []);

  useEffect(() => {
    void loadRuns();
  }, [loadRuns]);

  useEffect(() => {
    if (!run || run.status !== 'running') return;
    const timer = setInterval(async () => {
      const res = await fetch(`/api/replicate/${run.id}`).then((r) => r.json()).catch(() => null);
      if (res?.run) setRun(res.run);
    }, 1500);
    return () => clearInterval(timer);
  }, [run]);

  useEffect(() => {
    if (run?.status === 'done' || run?.status === 'failed') void loadRuns();
  }, [run?.status, loadRuns]);

  async function start() {
    setStarting(true);
    setError('');
    const res = await fetch('/api/replicate', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ url }),
    }).then((r) => r.json());
    setStarting(false);
    if (res.run) {
      setRun(res.run);
      setTab('Overview');
    } else {
      setError(res.error ?? 'could not start');
    }
  }

  const running = run?.status === 'running';

  return (
    <div className="page">
      <div className="page-head" style={{ display: 'block' }}>
        <span className="chip accent">reverse engineering pipeline</span>
        <h1 className="page-title" style={{ marginTop: 10 }}>
          Reverse engineer a public website
        </h1>
        <p className="page-sub">
          The crawler respects robots.txt, refuses private targets and only reads what a normal
          visitor can see. Everything it produces is original code generated from the extracted spec.
        </p>
      </div>

      <div className="panel" style={{ marginBottom: 18 }}>
        <div className="row">
          <input
            className="input"
            style={{ flex: 1, minWidth: 260 }}
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && void start()}
            placeholder="https://product.example.com"
            disabled={running}
          />
          <button className="btn btn-primary" onClick={start} disabled={starting || running || !url.trim()}>
            {running ? 'Running…' : starting ? 'Starting…' : 'Analyse & reverse engineer'}
          </button>
        </div>
        {error && <p className="small" style={{ color: 'var(--red)', marginBottom: 0 }}>{error}</p>}
      </div>

      {!run && (
        <div className="panel">
          <h3>Recent runs</h3>
          {runs.length === 0 && <p className="dim small">Nothing yet. Try https://example.com to see the full pipeline.</p>}
          {runs.map((r) => (
            <Link key={r.id} href={`/replicate/${r.id}`} className="run-row">
              <span className="url">{r.url}</span>
              <span className={`chip ${r.status === 'done' ? 'teal' : r.status === 'failed' ? 'red' : ''}`}>{r.status}</span>
              <span className="dim small mono">{(r.durationMs / 1000).toFixed(1)}s</span>
            </Link>
          ))}
        </div>
      )}

      {run && (
        <>
          <div className="panel" style={{ marginBottom: 16 }}>
            <div className="row" style={{ marginBottom: 12 }}>
              <span className={`chip ${run.status === 'done' ? 'teal' : run.status === 'failed' ? 'red' : 'accent'}`}>
                {run.status}
              </span>
              <span className="mono small muted">{run.url}</span>
              <div className="spacer" />
              <span className="dim small mono">{(run.durationMs / 1000).toFixed(1)}s</span>
              {run.llm && <span className="chip">llm pass</span>}
              {run.remote && <span className="chip">github runner</span>}
              {run.spec && (
                <a className="btn small" href={`/api/replicate/${run.id}/export`}>
                  Export zip
                </a>
              )}
            </div>
            <div className="stage-list">
              {run.stages.map((stage) => (
                <div key={stage.id} className={`stage ${stage.status}`}>
                  <div className="marker">
                    {stage.status === 'done' ? '✓' : stage.status === 'failed' ? '!' : stage.status === 'skipped' ? '–' : '•'}
                  </div>
                  <div>
                    <div className="label">{stage.label}</div>
                    {stage.detail && <div className="detail">{stage.detail}</div>}
                  </div>
                  <div className="ms">{stage.ms ? `${(stage.ms / 1000).toFixed(1)}s` : ''}</div>
                </div>
              ))}
            </div>
            {run.error && (
              <p className="small" style={{ color: 'var(--red)', marginBottom: 0 }}>
                {run.error}
              </p>
            )}
          </div>

          <div className="tabs">
            {TABS.map((t) => (
              <button key={t} className={`tab ${tab === t ? 'active' : ''}`} onClick={() => setTab(t)}>
                {t}
              </button>
            ))}
          </div>

          {tab === 'Overview' && run.spec && run.capture && (
            <div className="grid-2">
              <div className="panel">
                <h3>Source page</h3>
                <div className="shot-frame">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={`/api/replicate/${run.id}/asset?name=${run.capture.fullScreenshot}`} alt="source screenshot" />
                </div>
                <dl className="kv" style={{ marginTop: 14 }}>
                  <dt>Title</dt>
                  <dd>{run.capture.title || '—'}</dd>
                  <dt>HTML size</dt>
                  <dd>{(run.capture.htmlBytes / 1024).toFixed(0)} KB</dd>
                  <dt>Tech</dt>
                  <dd>{run.spec.tech.join(', ') || 'no fingerprints matched'}</dd>
                  <dt>Console errors</dt>
                  <dd>{run.capture.consoleErrors.length}</dd>
                  <dt>Pages crawled</dt>
                  <dd>{run.capture.pages?.length ?? 0}</dd>
                  <dt>Composer probe</dt>
                  <dd>{run.capture.interaction?.note ?? 'not run'}</dd>
                </dl>
              </div>

              <div style={{ display: 'grid', gap: 14 }}>
                <div className="panel">
                  <h3>Design tokens</h3>
                  <div className="swatches">
                    {run.spec.theme.palette.map((color) => (
                      <div key={color} className="swatch">
                        <div className="box" style={{ background: color }} />
                        {color}
                      </div>
                    ))}
                  </div>
                  <dl className="kv" style={{ marginTop: 14 }}>
                    <dt>Heading font</dt>
                    <dd>{run.spec.theme.fonts.heading}</dd>
                    <dt>Body font</dt>
                    <dd>{run.spec.theme.fonts.body}</dd>
                    <dt>Scale</dt>
                    <dd>
                      h1 {run.spec.theme.sizes.h1} · h2 {run.spec.theme.sizes.h2} · body{' '}
                      {run.spec.theme.sizes.body}
                    </dd>
                    <dt>Radius</dt>
                    <dd>{run.spec.theme.radius}</dd>
                    <dt>Mode</dt>
                    <dd>{run.spec.theme.darkMode ? 'dark' : 'light'}</dd>
                  </dl>
                </div>

                <div className="panel">
                  <h3>AI surface</h3>
                  <div className="row" style={{ marginBottom: 8 }}>
                    <span className={`chip ${run.spec.ai.detected ? 'teal' : ''}`}>
                      {run.spec.ai.detected ? 'chat surface detected' : 'no chat surface'}
                    </span>
                    {run.spec.ai.modules.map((m) => (
                      <span key={m} className="chip accent">
                        {m}
                      </span>
                    ))}
                  </div>
                  <ul className="small muted" style={{ margin: 0, paddingLeft: 18 }}>
                    {(run.spec.ai.signals.length ? run.spec.ai.signals : ['no signals on this page']).map((s) => (
                      <li key={s}>{s}</li>
                    ))}
                  </ul>
                </div>
              </div>

              <div className="panel" style={{ gridColumn: '1 / -1' }}>
                <h3>Section map</h3>
                <div className="grid-3">
                  {run.spec.sections.map((s) => (
                    <div key={s.id} className="panel panel-tight">
                      <div className="row" style={{ marginBottom: 4 }}>
                        <span className="chip accent">{s.kind}</span>
                      </div>
                      <div style={{ fontSize: 13.5, fontWeight: 550 }}>{s.heading || '(untitled block)'}</div>
                      {s.items.length > 0 && (
                        <div className="dim small" style={{ marginTop: 4 }}>
                          {s.items.length} items · {s.items.map((i) => i.title).slice(0, 3).join(', ')}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
                <div className="hr" />
                <h3>Provenance</h3>
                <ul className="small muted" style={{ margin: 0, paddingLeft: 18 }}>
                  {run.spec.notes.map((n) => (
                    <li key={n}>{n}</li>
                  ))}
                </ul>
              </div>
            </div>
          )}

          {tab === 'Replica' && (
            <div className="panel">
              <div className="row" style={{ marginBottom: 12 }}>
                <span className="chip teal">standalone html</span>
                <a className="btn btn-sm" href={`/api/replicate/${run.id}/preview`} target="_blank" rel="noreferrer">
                  Open in new tab
                </a>
                <a className="btn btn-sm" href={`/api/replicate/${run.id}/asset?name=replica.html`} download>
                  Download replica.html
                </a>
                <div className="spacer" />
                <span className="dim small">generated by the replication engine</span>
              </div>
              {run.status === 'running' ? (
                <p className="dim small">Waiting for the render stage…</p>
              ) : (
                <iframe
                  className="preview-frame"
                  src={`/api/replicate/${run.id}/preview`}
                  title="replica preview"
                  sandbox="allow-scripts allow-same-origin allow-forms"
                />
              )}
            </div>
          )}

          {tab === 'Spec' && (
            <div className="panel">
              <h3>spec.json</h3>
              <pre className="mono" style={{ maxHeight: 620, overflow: 'auto', fontSize: 11.5, margin: 0 }}>
                {JSON.stringify(run.spec, null, 2)}
              </pre>
            </div>
          )}

          {tab === 'Overview' && run.capture?.interaction && (
            <div className="panel" style={{ marginTop: 14 }}>
              <h3>What the site did when asked a question</h3>
              <p className="dim small" style={{ marginTop: 0 }}>
                One harmless message was typed into the site&apos;s own composer and the page was
                watched for a reply.
              </p>
              <dl className="kv">
                <dt>Composer</dt>
                <dd>{run.capture.interaction.attempted ? 'found and used' : 'not found'}</dd>
                <dt>Reply</dt>
                <dd>
                  {run.capture.interaction.replyAppeared
                    ? `${(run.capture.interaction.latencyMs / 1000).toFixed(1)}s${
                        run.capture.interaction.streaming ? ', streamed' : ''
                      } (${run.capture.interaction.confidence} confidence)`
                    : 'none observed'}
                </dd>
              </dl>
              {run.capture.interaction.replyExcerpt && (
                <blockquote className="small" style={{ margin: '10px 0 0', opacity: 0.8 }}>
                  {run.capture.interaction.replyExcerpt}
                </blockquote>
              )}
              {(run.capture.pages?.length ?? 0) > 0 && (
                <ul className="small dim" style={{ margin: '12px 0 0', paddingLeft: 18 }}>
                  {run.capture.pages!.map((page) => (
                    <li key={page.url}>
                      <span className="mono">{new URL(page.url).pathname}</span> — {page.title || page.note}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {tab === 'Tests' && run.report && (
            <div className="panel">
              <div className="row" style={{ marginBottom: 12 }}>
                <span className="chip teal">{run.report.passed} passed</span>
                <span className={`chip ${run.report.failed ? 'red' : ''}`}>{run.report.failed} failed</span>
                <div className="spacer" />
                <span className="dim small mono">{run.report.durationMs} ms</span>
              </div>
              <table className="checks">
                <tbody>
                  {run.report.checks.map((check) => (
                    <tr key={check.name}>
                      <td style={{ width: 24, color: check.ok ? 'var(--green)' : 'var(--red)' }}>
                        {check.ok ? '✓' : '✕'}
                      </td>
                      <td style={{ width: '38%' }}>{check.name}</td>
                      <td>{check.detail}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="hr" />
              <div className="shot-frame" style={{ maxWidth: 720 }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`/api/replicate/${run.id}/asset?name=replica-shot.png`} alt="replica screenshot" />
              </div>
            </div>
          )}

          {tab === 'Tests' && !run.report && <p className="dim small">Tests run in the final stage.</p>}
        </>
      )}
    </div>
  );
}
