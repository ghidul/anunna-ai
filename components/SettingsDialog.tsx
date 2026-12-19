'use client';

import { useState } from 'react';

type ProviderInfo = {
  id: string;
  label: string;
  models: string[];
  hint: string;
  ready?: boolean;
  keyless?: boolean;
};

export function SettingsDialog({
  providers,
  settings,
  activeLabel,
  onClose,
  onSaved,
}: {
  providers: ProviderInfo[];
  activeLabel?: string;
  settings: { provider: string; model: string; baseURL: string; hasKey: boolean; keyPreview: string };
  onClose: () => void;
  onSaved: () => void;
}) {
  const activeId = activeLabel?.split('/')[0];
  const initial =
    settings.provider !== 'none'
      ? settings.provider
      : activeId && providers.some((p) => p.id === activeId)
        ? activeId
        : 'openai';
  const [provider, setProvider] = useState(initial);
  const [model, setModel] = useState(settings.model);
  const [apiKey, setApiKey] = useState('');
  const [baseURL, setBaseURL] = useState(settings.baseURL);
  const [saving, setSaving] = useState(false);

  const meta = providers.find((p) => p.id === provider);

  async function save() {
    setSaving(true);
    await fetch('/api/settings', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        provider,
        model: model || meta?.models[0] || '',
        apiKey: apiKey || undefined,
        baseURL,
      }),
    });
    setSaving(false);
    onSaved();
    onClose();
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h2>Model provider</h2>
        <p className="modal-sub" style={{ color: 'var(--ok, #6ee7a8)' }}>
          Active now: <strong>{activeLabel || 'no model'}</strong>
          {settings.provider === 'none' ? ' — chosen automatically' : ''}
        </p>
        <p className="modal-sub">
          Keys are stored server-side in <span className="mono">data/db.json</span> and never sent to
          the browser again. Environment variables win when no key is stored.
        </p>

        <div style={{ display: 'grid', gap: 14 }}>
          <label className="field">
            Provider
            <select
              className="select"
              value={provider}
              onChange={(e) => {
                const next = e.target.value;
                setProvider(next);
                const nextMeta = providers.find((p) => p.id === next);
                setModel(nextMeta?.models[0] ?? '');
              }}
            >
              {providers.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                  {p.keyless ? ' · keyless' : p.ready ? ' · ready' : ' · needs key'}
                </option>
              ))}
            </select>
          </label>

          <label className="field">
            Model
            <input
              className="input"
              list="model-options"
              value={model}
              onChange={(e) => setModel(e.target.value)}
              placeholder={meta?.models[0] ?? 'model id'}
            />
            <datalist id="model-options">
              {meta?.models.map((m) => (
                <option key={m} value={m} />
              ))}
            </datalist>
          </label>

          <label className="field">
            API key {settings.hasKey && <span className="dim">(stored: {settings.keyPreview})</span>}
            <input
              className="input"
              type="password"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder={settings.hasKey ? 'leave blank to keep current key' : 'sk-…'}
              autoComplete="off"
            />
            <span className="dim small">{meta?.hint}</span>
          </label>

          <label className="field">
            Base URL (optional)
            <input
              className="input"
              value={baseURL}
              onChange={(e) => setBaseURL(e.target.value)}
              placeholder={provider === 'ollama' ? 'http://localhost:11434/v1' : 'default endpoint'}
            />
          </label>
        </div>

        <div className="row" style={{ marginTop: 20 }}>
          <button className="btn" onClick={onClose}>
            Cancel
          </button>
          <div className="spacer" />
          <button className="btn btn-primary" onClick={save} disabled={saving}>
            {saving ? 'Saving…' : 'Save provider'}
          </button>
        </div>
      </div>
    </div>
  );
}
