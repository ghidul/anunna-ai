import { promises as fs } from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { readJson, withLock, writeJson } from './durable';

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
    | 'kilo'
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

/** Reads on every call: Next.js can instantiate this module once per route bundle. */
async function load(): Promise<DB> {
  const parsed = await readJson<Partial<DB>>('db');
  if (!parsed) return emptyDb();
  return { ...emptyDb(), ...parsed, settings: { ...emptyDb().settings, ...parsed.settings } };
}

async function persist(db: DB) {
  await writeJson('db', db);
}

/** Serializes read-modify-write cycles so concurrent requests cannot clobber each other. */
export function updateDb<T>(fn: (db: DB) => T | Promise<T>): Promise<T> {
  const run = queue.then(() =>
    withLock(async () => {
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
