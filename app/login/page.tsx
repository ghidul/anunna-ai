type Params = { searchParams: Promise<{ e?: string }> };

export default async function LoginPage({ searchParams }: Params) {
  const { e } = await searchParams;

  return (
    <main style={{ display: 'grid', placeItems: 'center', minHeight: '100vh', padding: 24 }}>
      <form
        method="post"
        action="/api/auth"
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
          name="password"
          autoFocus
          required
          placeholder="Password"
          autoComplete="current-password"
          style={{
            padding: '10px 12px',
            borderRadius: 10,
            border: '1px solid rgba(255,255,255,0.16)',
            background: 'rgba(0,0,0,0.25)',
            color: 'inherit',
            fontSize: 15,
          }}
        />
        {e && <span style={{ color: '#f87171', fontSize: 13 }}>Wrong password.</span>}
        <button
          type="submit"
          style={{
            padding: '10px 14px',
            borderRadius: 10,
            border: 'none',
            background: '#8b7bf7',
            color: '#0b0b12',
            fontWeight: 600,
            cursor: 'pointer',
          }}
        >
          Enter
        </button>
      </form>
    </main>
  );
}
