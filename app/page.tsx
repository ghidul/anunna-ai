import Link from 'next/link';
import { listConversations, getSettings, readDb } from '@/lib/store';
import { resolveModel } from '@/lib/providers';
import { listRuns } from '@/lib/engine/run';

export const dynamic = 'force-dynamic';

const STAGES = [
  ['Website Analyzer', 'Playwright loads the page, dismisses cookie walls, captures DOM, computed styles and screenshots.'],
  ['Source Inspector', 'Reads the public HTML, script fingerprints and headers to name the stack.'],
  ['AI Architecture Analyzer', 'Detects the conversational surface: composer, message log, model picker, uploads, memory wording.'],
  ['LLM Reasoning', 'Optional pass that cleans copy and section titles — never invents features.'],
  ['Replication Engine', 'Emits a standalone, self-contained implementation from the extracted spec.'],
  ['Testing Engine', 'Loads the replica in a real browser and asserts tokens, structure, chat flow and responsive layout.'],
];

export default async function Overview() {
  const [conversations, settings, runs, db] = await Promise.all([
    listConversations(),
    getSettings(),
    listRuns(),
    readDb(),
  ]);
  const model = resolveModel(settings);

  return (
    <div className="page">
      <div className="page-head" style={{ display: 'block', marginBottom: 26 }}>
        <span className="chip accent">Anunna AI · reverse engineering</span>
        <h1 className="page-title" style={{ fontSize: 30, marginTop: 12 }}>
          Reverse engineering for AI products.
        </h1>
        <p className="page-sub">
          Give Anunna AI a URL. It crawls the page, extracts design tokens and section structure,
          maps the AI surface, generates a working replica under your own brand, and verifies
          the result in a browser. It replicates observable behaviour — not proprietary code,
          weights or private endpoints.
        </p>
        <div className="row" style={{ marginTop: 18 }}>
          <Link className="btn btn-primary" href="/replicate">
            Reverse engineer a website
          </Link>
          <Link className="btn" href="/chat">
            Open chat workspace
          </Link>
          <a className="btn" href="/api/apk">
            Android app
          </a>
        </div>
        <div className="row" style={{ marginTop: 14, gap: 8, flexWrap: 'wrap' }}>
          {['design tokens', 'section spec', 'AI surface map', 'replica.html', 'browser test report'].map((item) => (
            <span key={item} className="chip">
              {item}
            </span>
          ))}
        </div>
      </div>

      <div className="grid-3" style={{ marginBottom: 18 }}>
        <div className="panel">
          <h3>Model</h3>
          <div className="row">
            <span className={`dot ${model ? 'on' : 'off'}`} />
            <span style={{ fontSize: 14 }}>{model ? model.label : 'not connected'}</span>
          </div>
          <p className="dim small" style={{ marginTop: 8 }}>
            {model
              ? 'Chat streams, tools and the copy-polish stage are active.'
              : 'Deterministic pipeline runs without a key. Add a provider in any chat → Settings.'}
          </p>
        </div>
        <div className="panel">
          <h3>Workspace</h3>
          <div className="kv">
            <dt>Conversations</dt>
            <dd>{db.conversations.length}</dd>
            <dt>Memory facts</dt>
            <dd>{db.memory.length}</dd>
            <dt>Files</dt>
            <dd>{db.files.length}</dd>
            <dt>Runs</dt>
            <dd>{runs.length}</dd>
          </div>
        </div>
        <div className="panel">
          <h3>Guardrails</h3>
          <ul className="small muted" style={{ margin: 0, paddingLeft: 18 }}>
            <li>robots.txt checked before every crawl</li>
            <li>private / loopback targets refused</li>
            <li>external crawls gated by tool approval</li>
            <li>replica ships with provenance banner</li>
          </ul>
        </div>
      </div>

      <div className="grid-2">
        <div className="panel">
          <h3>Pipeline</h3>
          <div className="stage-list">
            {STAGES.map(([label, detail], i) => (
              <div className="stage" key={label}>
                <div className="marker">{i + 1}</div>
                <div>
                  <div className="label">{label}</div>
                  <div className="detail">{detail}</div>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div>
          <div className="panel" style={{ marginBottom: 14 }}>
            <h3>Recent runs</h3>
            {runs.length === 0 && <p className="dim small">No runs yet — start with any public URL.</p>}
            {runs.slice(0, 4).map((run) => (
              <Link key={run.id} href={`/replicate/${run.id}`} className="run-row">
                <span className="url">{run.url}</span>
                <span className={`chip ${run.status === 'done' ? 'teal' : run.status === 'failed' ? 'red' : ''}`}>
                  {run.status}
                </span>
                <span className="dim small mono">{(run.durationMs / 1000).toFixed(1)}s</span>
              </Link>
            ))}
          </div>

          <div className="panel">
            <h3>Recent chats</h3>
            {conversations.length === 0 && <p className="dim small">No conversations yet.</p>}
            {conversations.slice(0, 4).map((c) => (
              <Link key={c.id} href={`/chat/${c.id}`} className="run-row">
                <span className="url" style={{ fontFamily: 'var(--sans)' }}>{c.title}</span>
                <span className="dim small">{c.messageCount} msg</span>
                <span className="dim small mono">{new Date(c.updatedAt).toLocaleDateString()}</span>
              </Link>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
