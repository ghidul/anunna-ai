'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';

type ConversationSummary = {
  id: string;
  title: string;
  updatedAt: string;
  messageCount: number;
};

type Status = {
  model: { connected: boolean; label: string };
  counts: { runs: number; memoryFacts: number; files: number };
};

export function Sidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [status, setStatus] = useState<Status | null>(null);
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    const [c, s] = await Promise.all([
      fetch('/api/conversations').then((r) => r.json()).catch(() => ({ conversations: [] })),
      fetch('/api/status').then((r) => r.json()).catch(() => null),
    ]);
    setConversations(c.conversations ?? []);
    if (s) setStatus(s);
  }, []);

  useEffect(() => {
    void refresh();
  }, [pathname, refresh]);

  useEffect(() => {
    const handler = () => void refresh();
    window.addEventListener('aire:refresh', handler);
    return () => window.removeEventListener('aire:refresh', handler);
  }, [refresh]);

  async function newChat() {
    setBusy(true);
    const res = await fetch('/api/conversations', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ title: 'New chat' }),
    }).then((r) => r.json());
    setBusy(false);
    if (res.conversation?.id) router.push(`/chat/${res.conversation.id}`);
  }

  async function remove(id: string, e: React.MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    await fetch(`/api/conversations/${id}`, { method: 'DELETE' });
    if (pathname === `/chat/${id}`) router.push('/');
    void refresh();
  }

  const activeConvo = pathname.startsWith('/chat/') ? pathname.split('/')[2] : null;

  return (
    <aside className="sidebar">
      <Link href="/" className="brand">
        <span className="brand-mark">A</span>
        <span>
          <div className="brand-name">Anunna AI</div>
          <div className="brand-sub">reverse engineering</div>
        </span>
      </Link>

      <nav className="nav">
        <Link href="/" className={`nav-item ${pathname === '/' ? 'active' : ''}`}>
          <span className="ico">◈</span> Overview
        </Link>
        <button className="nav-item" onClick={newChat} disabled={busy}>
          <span className="ico">+</span> New chat
        </button>
        <Link href="/replicate" className={`nav-item ${pathname.startsWith('/replicate') ? 'active' : ''}`}>
          <span className="ico">⇄</span> Reverse engineer
        </Link>
      </nav>

      <div className="side-label">Conversations</div>
      <div className="side-scroll">
        {conversations.length === 0 && <p className="dim small" style={{ padding: '0 10px' }}>No chats yet.</p>}
        {conversations.map((c) => (
          <Link key={c.id} href={`/chat/${c.id}`} className={`convo ${activeConvo === c.id ? 'active' : ''}`}>
            <span className="title">{c.title}</span>
            <span className="del" onClick={(e) => remove(c.id, e)} role="button" aria-label="Delete">
              ×
            </span>
          </Link>
        ))}
      </div>

      <div className="side-footer">
        <div className="status-line">
          <span className={`dot ${status?.model.connected ? 'on' : 'off'}`} />
          {status?.model.connected ? status.model.label : 'no model connected'}
        </div>
        <div className="status-line dim">
          <span>{status?.counts.runs ?? 0} runs</span>·<span>{status?.counts.memoryFacts ?? 0} memories</span>·
          <span>{status?.counts.files ?? 0} files</span>
        </div>
      </div>
    </aside>
  );
}
