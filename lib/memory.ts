import { newId, readDb, updateDb, type MemoryFact } from './store';

const STOP = new Set(
  'the a an and or of to in on for with is are was were be been it this that my i you your we our'.split(
    ' ',
  ),
);

function tokens(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((t) => t.length > 2 && !STOP.has(t));
}

export function scoreFact(fact: MemoryFact, query: string): number {
  const q = new Set(tokens(query));
  if (!q.size) return 0;
  let hits = 0;
  for (const t of tokens(fact.text)) if (q.has(t)) hits += 1;
  const tagHits = fact.tags.filter((tag) => q.has(tag.toLowerCase())).length;
  return hits + tagHits * 2;
}

export async function searchMemory(query: string, limit = 6): Promise<MemoryFact[]> {
  const db = await readDb();
  return db.memory
    .map((f) => ({ fact: f, score: scoreFact(f, query) }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((x) => x.fact);
}

export async function listMemory(): Promise<MemoryFact[]> {
  const db = await readDb();
  return [...db.memory].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function addFact(text: string, opts: { tags?: string[]; source?: string } = {}) {
  const clean = text.trim();
  if (!clean) return null;
  const fact: MemoryFact = {
    id: newId('mem'),
    text: clean.slice(0, 500),
    tags: opts.tags ?? [],
    source: opts.source ?? 'chat',
    createdAt: new Date().toISOString(),
  };
  await updateDb((db) => {
    const duplicate = db.memory.some((m) => m.text.toLowerCase() === fact.text.toLowerCase());
    if (!duplicate) db.memory.push(fact);
  });
  return fact;
}

export async function removeFact(id: string) {
  return updateDb((db) => {
    const before = db.memory.length;
    db.memory = db.memory.filter((m) => m.id !== id);
    return db.memory.length !== before;
  });
}

const PATTERNS: { re: RegExp; tags: string[] }[] = [
  { re: /\b(remember|keep in mind|note that|reține|ține minte)\b/i, tags: ['explicit'] },
  { re: /\bmy name is\b|\bnum[eă]sc\b|\bmă numesc\b/i, tags: ['identity'] },
  { re: /\bi (prefer|like|want|need)\b|\bprefer\b|\bvrea[u]?\b/i, tags: ['preference'] },
  { re: /\bi('| a)?m (building|working on)\b|\blucrez la\b|\bproiectul\b/i, tags: ['project'] },
  { re: /\b(always|never|don't|do not)\b|\bîntotdeauna\b|\bniciodată\b/i, tags: ['instruction'] },
  { re: /\bstack\b|\bframework\b|\btypescript\b|\bpython\b/i, tags: ['stack'] },
  { re: /\bmy (stack|team|company|goal)\b|\bstack(ul)? (meu|nostru)\b/i, tags: ['context'] },
];

/** Cheap, deterministic memory extraction so the feature works without an API key. */
export function extractFacts(userText: string): { text: string; tags: string[] }[] {
  const sentences = userText
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 8 && s.length <= 240);

  const found: { text: string; tags: string[] }[] = [];
  for (const sentence of sentences) {
    const match = PATTERNS.find((p) => p.re.test(sentence));
    if (match) found.push({ text: sentence, tags: match.tags });
  }
  return found.slice(0, 3);
}

export async function ingestExchange(userText: string) {
  for (const fact of extractFacts(userText)) {
    await addFact(fact.text, { tags: fact.tags, source: 'auto' });
  }
}

export function memoryBlock(facts: MemoryFact[]) {
  if (!facts.length) return '';
  return `Known facts about the user (long-term memory):\n${facts.map((f) => `- ${f.text}`).join('\n')}`;
}
