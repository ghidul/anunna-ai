'use client';

import { useState } from 'react';

export default function LoginPage() {
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    const res = await fetch('/api/auth', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ password }),
    });
    setBusy(false);
    if (res.ok) {
      window.location.href = '/';
      return;
    }
    setError('Wrong password.');
  }

  return (
    <main style={{ display: 'grid', placeItems: 'center', minHeight: '100vh', padding: 24 }}>
      <form
        onSubmit={submit}
        style={{
          width: '100%',
          maxWidth: 380,
          display: 'grid',
          gap: 14,
          padding: 28,
          border: '1px solid rgba(255,255,255,0.12)',
          borderRadius: 16,
          background: 'rgba(255,255,255,0.03)',
        }}
      >
        <h1 style={{ fontSize: 22, margin: 0 }}>Anunna AI</h1>
        <p style={{ margin: 0, opacity: 0.65, fontSize: 14 }}>
          This workspace is private. Enter the password to continue.
        </p>
        <input
          type="password"
          autoFocus
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Password"
          style={{
            padding: '10px 12px',
            borderRadius: 10,
            border: '1px solid rgba(255,255,255,0.16)',
            background: 'rgba(0,0,0,0.25)',
            color: 'inherit',
            fontSize: 15,
          }}
        />
        {error && <span style={{ color: '#f87171', fontSize: 13 }}>{error}</span>}
        <button
          type="submit"
          disabled={busy || !password}
          style={{
            padding: '10px 14px',
            borderRadius: 10,
            border: 'none',
            background: '#8b7bf7',
            color: '#0b0b12',
            fontWeight: 600,
            cursor: busy || !password ? 'default' : 'pointer',
            opacity: busy || !password ? 0.6 : 1,
          }}
        >
          {busy ? 'Checking…' : 'Enter'}
        </button>
      </form>
    </main>
  );
}
