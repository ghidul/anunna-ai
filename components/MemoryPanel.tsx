'use client';

import { useEffect, useState } from 'react';

type Fact = { id: string; text: string; tags: string[]; createdAt: string };

export function MemoryPanel({
  facts,
  onClose,
  onChange,
}: {
  facts: Fact[];
  onClose: () => void;
  onChange: (facts: Fact[]) => void;
}) {
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void fetch('/api/memory')
      .then((r) => r.json())
      .then((data) => Array.isArray(data.facts) && onChange(data.facts))
      .catch(() => undefined);
  }, [onChange]);

  async function add() {
    if (!draft.trim()) return;
    setBusy(true);
    const res = await fetch('/api/memory', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text: draft, tags: ['manual'] }),
    }).then((r) => r.json());
    setBusy(false);
    if (res.fact) {
      onChange([res.fact, ...facts]);
      setDraft('');
    }
  }

  async function remove(id: string) {
    await fetch(`/api/memory?id=${id}`, { method: 'DELETE' });
    onChange(facts.filter((f) => f.id !== id));
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h2>Long-term memory</h2>
        <p className="modal-sub">
          Facts are extracted from your messages and from the assistant&apos;s <span className="mono">remember_fact</span>{' '}
          tool, then retrieved by keyword overlap for each new turn.
        </p>

        <div className="row" style={{ marginBottom: 16 }}>
          <input
            className="input"
            style={{ flex: 1 }}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="Add a fact, e.g. “I deploy on a Hetzner VPS”"
            onKeyDown={(e) => e.key === 'Enter' && void add()}
          />
          <button className="btn btn-primary" onClick={add} disabled={busy || !draft.trim()}>
            Add
          </button>
        </div>

        {facts.length === 0 && <p className="dim small">Nothing stored yet.</p>}
        <div style={{ display: 'grid', gap: 8 }}>
          {facts.map((f) => (
            <div key={f.id} className="row" style={{ alignItems: 'flex-start', gap: 10 }}>
              <div style={{ flex: 1 }}>
                <div className="small">{f.text}</div>
                <div className="dim small mono">
                  {f.tags.join(' · ') || 'untagged'} · {new Date(f.createdAt).toLocaleString()}
                </div>
              </div>
              <button className="btn btn-sm btn-ghost" onClick={() => remove(f.id)}>
                forget
              </button>
            </div>
          ))}
        </div>

        <div className="row" style={{ marginTop: 20 }}>
          <div className="spacer" />
          <button className="btn" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
