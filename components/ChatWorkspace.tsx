'use client';

import { useChat } from '@ai-sdk/react';
import { DefaultChatTransport, type UIMessage } from 'ai';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Markdown } from './Markdown';
import { SettingsDialog } from './SettingsDialog';
import { MemoryPanel } from './MemoryPanel';

type AnyPart = { type: string } & Record<string, any>;
type LooseMessage = { id: string; role: string; parts: AnyPart[] };

type ProviderInfo = {
  id: string;
  label: string;
  models: string[];
  hint: string;
  ready?: boolean;
  keyless?: boolean;
};

type Props = {
  conversation: { id: string; title: string; messages: { id: string; role: string; parts: unknown[]; createdAt: string }[] };
  modelLabel: string;
  providers: ProviderInfo[];
  settings: { provider: string; model: string; baseURL: string; hasKey: boolean; keyPreview: string };
  memoryFacts: { id: string; text: string; tags: string[]; createdAt: string }[];
};

const PROMPTS = [
  'What does this workspace do?',
  'Replicate https://example.com and explain what you extracted',
  'Design a memory system for a chat product',
  'Remember that I build with Next.js and Python',
];

function ToolCard({
  part,
  onApprove,
}: {
  part: AnyPart;
  onApprove: (id: string, approved: boolean) => void;
}) {
  const name = part.type.replace(/^tool-/, '');
  const state = part.state as string;
  const input = part.input ? JSON.stringify(part.input, null, 2) : '';
  const output = part.output ? JSON.stringify(part.output, null, 2) : part.errorText ?? '';

  return (
    <div className="tool-card">
      <div className="row">
        <span className="tool-name">{name}</span>
        <span className={`chip ${state === 'output-available' ? 'teal' : state === 'approval-requested' ? 'accent' : ''}`}>
          {state.replace(/-/g, ' ')}
        </span>
      </div>
      {input && <div className="tool-out">{input}</div>}
      {state === 'approval-requested' && part.approval && !part.approval.isAutomatic && (
        <div className="approval">
          <button className="btn btn-sm btn-primary" onClick={() => onApprove(part.approval.id, true)}>
            Approve
          </button>
          <button className="btn btn-sm" onClick={() => onApprove(part.approval.id, false)}>
            Deny
          </button>
          <span className="dim small">Crawling an external site is gated by approval.</span>
        </div>
      )}
      {output && <div className="tool-out">{output}</div>}
    </div>
  );
}

export function ChatWorkspace({ conversation, modelLabel, providers, settings, memoryFacts }: Props) {
  const [input, setInput] = useState('');
  const [attachments, setAttachments] = useState<{ id: string; name: string; chars: number }[]>([]);
  const [useMemory, setUseMemory] = useState(true);
  const [showSettings, setShowSettings] = useState(false);
  const [showMemory, setShowMemory] = useState(false);
  const [facts, setFacts] = useState(memoryFacts);
  const [title, setTitle] = useState(conversation.title);
  const [toast, setToast] = useState('');
  const fileInput = useRef<HTMLInputElement>(null);
  const ctx = useRef({ fileIds: [] as string[], useMemory: true });

  ctx.current = { fileIds: attachments.map((a) => a.id), useMemory };

  const transport = useMemo(
    () =>
      new DefaultChatTransport({
        api: '/api/chat',
        body: () => ({ fileIds: ctx.current.fileIds, useMemory: ctx.current.useMemory }),
      }),
    [],
  );

  const initialMessages = useMemo(
    () =>
      conversation.messages
        .filter((m) => m.role === 'user' || m.role === 'assistant')
        .map((m) => ({ id: m.id, role: m.role, parts: m.parts }) as unknown as UIMessage),
    [conversation.id],
  );

  const { messages, sendMessage, status, error, addToolApprovalResponse, stop } = useChat({
    id: conversation.id,
    messages: initialMessages,
    transport,
  });

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(''), 2600);
    return () => clearTimeout(t);
  }, [toast]);

  // Persist the transcript once a stream settles.
  useEffect(() => {
    if (status !== 'ready' || messages.length === 0) return;
    const timer = setTimeout(async () => {
      const firstUser = (messages as unknown as LooseMessage[]).find((m) => m.role === 'user');
      const firstText =
        firstUser?.parts
          .filter((p) => p.type === 'text')
          .map((p) => p.text)
          .join(' ')
          .slice(0, 60) ?? '';
      const nextTitle = title === 'New chat' && firstText ? firstText : undefined;
      if (nextTitle) setTitle(nextTitle);

      await fetch(`/api/conversations/${conversation.id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ messages, title: nextTitle }),
      }).catch(() => undefined);
      window.dispatchEvent(new Event('aire:refresh'));
    }, 500);
    return () => clearTimeout(timer);
  }, [messages, status, conversation.id, title]);

  async function upload(files: FileList | null) {
    if (!files?.length) return;
    for (const file of Array.from(files)) {
      const form = new FormData();
      form.append('file', file);
      form.append('conversationId', conversation.id);
      const res = await fetch('/api/files', { method: 'POST', body: form }).then((r) => r.json());
      if (res.file) {
        setAttachments((prev) => [...prev, { id: res.file.id, name: res.file.name, chars: res.file.chars }]);
        setToast(`Attached ${res.file.name} · ${res.file.chars} chars extracted`);
      } else {
        setToast(res.error ?? 'upload failed');
      }
    }
  }

  function submit(text?: string) {
    const value = (text ?? input).trim();
    if (!value || status === 'streaming' || status === 'submitted') return;
    void sendMessage({ text: value });
    setInput('');
  }

  const loose = messages as unknown as LooseMessage[];

  return (
    <div className="chat-wrap">
      <div className="chat-head">
        <div className="chat-title">{title}</div>
        <span className={`chip ${modelLabel === 'no model' ? 'red' : 'teal'}`}>{modelLabel}</span>
        <div className="spacer" />
        <button className="btn btn-sm btn-ghost" onClick={() => setShowMemory(true)}>
          Memory · {facts.length}
        </button>
        <button className="btn btn-sm btn-ghost" onClick={() => setShowSettings(true)}>
          Settings
        </button>
      </div>

      <div className="chat-scroll">
        <div className="chat-col">
          {loose.length === 0 && (
            <div className="empty-state" style={{ height: 'auto', paddingTop: 60 }}>
              <h2>What should we replicate?</h2>
              <p>
                Paste a URL to analyse a public AI product, or ask about architecture. Without an API
                key the workspace still runs the full crawl, spec, codegen and test pipeline.
              </p>
              <div className="prompts">
                {PROMPTS.map((p) => (
                  <button key={p} className="prompt-chip" onClick={() => submit(p)}>
                    {p}
                  </button>
                ))}
              </div>
            </div>
          )}

          {loose.map((message) => (
            <div key={message.id} className={`msg ${message.role}`}>
              <div className="avatar">{message.role === 'user' ? 'you' : 'AI'}</div>
              <div className="msg-body">
                {message.parts.map((part, index) => {
                  if (part.type === 'text') {
                    return <Markdown key={index} text={part.text as string} />;
                  }
                  if (part.type === 'reasoning') {
                    return (
                      <details key={index} className="tool-card">
                        <summary className="mono small">reasoning</summary>
                        <div className="tool-out">{part.text as string}</div>
                      </details>
                    );
                  }
                  if (part.type.startsWith('tool-')) {
                    return (
                      <ToolCard
                        key={index}
                        part={part}
                        onApprove={(id, approved) => addToolApprovalResponse({ id, approved })}
                      />
                    );
                  }
                  if (part.type === 'file') {
                    return (
                      <span key={index} className="attach-chip">
                        {part.filename as string}
                      </span>
                    );
                  }
                  if (part.type === 'source-url') {
                    return (
                      <a key={index} className="small" href={part.url as string} target="_blank" rel="noreferrer">
                        source: {part.url as string}
                      </a>
                    );
                  }
                  return null;
                })}
              </div>
            </div>
          ))}

          {status === 'submitted' && <div className="msg assistant"><div className="avatar">AI</div><div className="msg-body"><span className="dim small">thinking…</span></div></div>}
          {error && (
            <div className="tool-card" style={{ borderColor: 'rgba(251,113,133,.4)' }}>
              <span className="tool-name">error</span>
              <div className="tool-out">{error.message}</div>
            </div>
          )}
        </div>
      </div>

      <div className="composer-wrap">
        <div className="composer">
          {attachments.length > 0 && (
            <div className="row" style={{ marginBottom: 6 }}>
              {attachments.map((a) => (
                <span key={a.id} className="attach-chip">
                  📄 {a.name} · {a.chars} chars
                  <button onClick={() => setAttachments((prev) => prev.filter((x) => x.id !== a.id))}>×</button>
                </span>
              ))}
            </div>
          )}
          <textarea
            value={input}
            placeholder="Ask anything, or paste a URL to replicate…"
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                submit();
              }
            }}
            rows={1}
          />
          <div className="composer-bar">
            <input
              ref={fileInput}
              type="file"
              hidden
              multiple
              onChange={(e) => void upload(e.target.files)}
              accept=".pdf,.docx,.txt,.md,.csv,.json,.html"
            />
            <button className="btn btn-sm btn-ghost" onClick={() => fileInput.current?.click()}>
              Attach
            </button>
            <label className="row small muted" style={{ gap: 6 }}>
              <input type="checkbox" checked={useMemory} onChange={(e) => setUseMemory(e.target.checked)} />
              memory
            </label>
            <span className="hint">Enter to send · Shift+Enter for newline</span>
            <div className="spacer" />
            {status === 'streaming' || status === 'submitted' ? (
              <button className="btn btn-sm" onClick={() => stop()}>
                Stop
              </button>
            ) : (
              <button className="btn btn-sm btn-primary" onClick={() => submit()} disabled={!input.trim()}>
                Send
              </button>
            )}
          </div>
        </div>
      </div>

      {showSettings && (
        <SettingsDialog
          providers={providers}
          settings={settings}
          activeLabel={modelLabel}
          onClose={() => setShowSettings(false)}
          onSaved={() => {
            setToast('Provider saved');
            window.dispatchEvent(new Event('aire:refresh'));
          }}
        />
      )}

      {showMemory && (
        <MemoryPanel
          facts={facts}
          onClose={() => setShowMemory(false)}
          onChange={setFacts}
        />
      )}

      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}
