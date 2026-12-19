import { promises as fs } from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

export type Role = 'user' | 'assistant' | 'system';

export type StoredMessage = {
  id: string;
  role: Role;
  parts: unknown[];
  createdAt: string;
};

export type Conversation = {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  messages: StoredMessage[];
};

export type FileRecord = {
  id: string;
  name: string;
  mime: string;
  size: number;
  text: string;
  createdAt: string;
  conversationId?: string;
};

export type MemoryFact = {
  id: string;
  text: string;
  tags: string[];
  source: string;
  createdAt: string;
};

export type Settings = {
  provider:
    | 'openai'
    | 'anthropic'
    | 'openrouter'
    | 'groq'
    | 'deepseek'
    | 'mistral'
    | 'together'
    | 'github'
    | 'google'
    | 'ollama'
    | 'pollinations'
    | 'none';
  model: string;
  apiKey: string;
  baseURL: string;
  updatedAt: string;
};

export type DB = {
  conversations: Conversation[];
  files: FileRecord[];
  memory: MemoryFact[];
  settings: Settings;
};

export const DATA_DIR =
  process.env.ANUNNA_DATA_DIR || process.env.AIRE_DATA_DIR || path.join(process.cwd(), 'data');
export const RUNS_DIR = path.join(DATA_DIR, 'runs');
export const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');

const DB_FILE = path.join(DATA_DIR, 'db.json');

const emptyDb = (): DB => ({
  conversations: [],
  files: [],
  memory: [],
  settings: {
    provider: 'none',
    model: '',
    apiKey: '',
    baseURL: '',
    updatedAt: new Date().toISOString(),
  },
});

let queue: Promise<unknown> = Promise.resolve();

async function ensureDirs() {
  await fs.mkdir(RUNS_DIR, { recursive: true });
  await fs.mkdir(UPLOADS_DIR, { recursive: true });
}

/** Reads from disk on every call: Next.js can instantiate this module once per route bundle. */
async function load(): Promise<DB> {
  await ensureDirs();
  try {
    const raw = await fs.readFile(DB_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<DB>;
    return { ...emptyDb(), ...parsed, settings: { ...emptyDb().settings, ...parsed.settings } };
  } catch {
    return emptyDb();
  }
}

async function persist(db: DB) {
  await ensureDirs();
  const tmp = `${DB_FILE}.${randomUUID()}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(db, null, 2), 'utf8');
  await fs.rename(tmp, DB_FILE);
}

const LOCK_FILE = path.join(DATA_DIR, '.db.lock');

/** Cross-process lock so parallel route bundles cannot lose each other's writes. */
async function withFileLock<T>(fn: () => Promise<T>): Promise<T> {
  const started = Date.now();
  let handle: Awaited<ReturnType<typeof fs.open>> | null = null;
  while (!handle) {
    try {
      handle = await fs.open(LOCK_FILE, 'wx');
    } catch {
      const stat = await fs.stat(LOCK_FILE).catch(() => null);
      if (stat && Date.now() - stat.mtimeMs > 10_000) await fs.unlink(LOCK_FILE).catch(() => undefined);
      if (Date.now() - started > 8_000) throw new Error('timed out waiting for the data lock');
      await new Promise((r) => setTimeout(r, 20));
    }
  }
  try {
    return await fn();
  } finally {
    await handle.close().catch(() => undefined);
    await fs.unlink(LOCK_FILE).catch(() => undefined);
  }
}

/** Serializes read-modify-write cycles so concurrent requests cannot clobber each other. */
export function updateDb<T>(fn: (db: DB) => T | Promise<T>): Promise<T> {
  const run = queue.then(() =>
    withFileLock(async () => {
      const db = await load();
      const result = await fn(db);
      await persist(db);
      return result;
    }),
  );
  queue = run.catch(() => undefined);
  return run;
}

export async function readDb(): Promise<DB> {
  return load();
}

export function newId(prefix: string) {
  return `${prefix}_${randomUUID().slice(0, 8)}`;
}

export async function listConversations() {
  const db = await load();
  return [...db.conversations]
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .map((c) => ({
      id: c.id,
      title: c.title,
      updatedAt: c.updatedAt,
      messageCount: c.messages.length,
    }));
}

export async function getConversation(id: string) {
  const db = await load();
  return db.conversations.find((c) => c.id === id) ?? null;
}

export async function createConversation(title = 'New chat') {
  return updateDb((db) => {
    const now = new Date().toISOString();
    const convo: Conversation = {
      id: newId('conv'),
      title,
      createdAt: now,
      updatedAt: now,
      messages: [],
    };
    db.conversations.push(convo);
    return convo;
  });
}

export async function saveConversation(
  id: string,
  patch: { messages?: StoredMessage[]; title?: string },
) {
  return updateDb((db) => {
    const convo = db.conversations.find((c) => c.id === id);
    if (!convo) return null;
    if (patch.messages) convo.messages = patch.messages;
    if (patch.title) convo.title = patch.title;
    convo.updatedAt = new Date().toISOString();
    return convo;
  });
}

export async function deleteConversation(id: string) {
  return updateDb((db) => {
    const before = db.conversations.length;
    db.conversations = db.conversations.filter((c) => c.id !== id);
    db.files = db.files.filter((f) => f.conversationId !== id);
    return db.conversations.length !== before;
  });
}

export async function getSettings() {
  const db = await load();
  return db.settings;
}

export async function saveSettings(patch: Partial<Settings>) {
  return updateDb((db) => {
    db.settings = { ...db.settings, ...patch, updatedAt: new Date().toISOString() };
    return db.settings;
  });
}
