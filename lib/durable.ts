import { promises as fs } from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

const DATA_DIR =
  process.env.ANUNNA_DATA_DIR || process.env.AIRE_DATA_DIR || path.join(process.cwd(), 'data');
const KV_DIR = path.join(DATA_DIR, 'kv');
const LOCK_FILE = path.join(DATA_DIR, '.kv.lock');

const CONNECTION =
  process.env.DATABASE_URL || process.env.ANUNNA_DATABASE_URL || process.env.POSTGRES_URL || '';

export const durable = Boolean(CONNECTION);

type Pool = import('pg').Pool;
let pool: Pool | null = null;

async function connect(): Promise<Pool> {
  if (pool) return pool;
  const { Pool: PgPool } = await import('pg');
  pool = new PgPool({
    connectionString: CONNECTION,
    max: 4,
    ssl: /localhost|127\.0\.0\.1/.test(CONNECTION) ? undefined : { rejectUnauthorized: false },
  });
  await pool.query(
    `create table if not exists anunna_docs (
       key text primary key,
       body jsonb not null,
       updated_at timestamptz not null default now()
     )`,
  );
  return pool;
}

function fileName(key: string) {
  return path.join(KV_DIR, `${encodeURIComponent(key)}.json`);
}

export async function readJson<T>(key: string): Promise<T | null> {
  if (durable) {
    const db = await connect();
    const { rows } = await db.query<{ body: T }>('select body from anunna_docs where key = $1', [key]);
    return rows[0]?.body ?? null;
  }
  try {
    return JSON.parse(await fs.readFile(fileName(key), 'utf8')) as T;
  } catch {
    return null;
  }
}

export async function writeJson(key: string, value: unknown): Promise<void> {
  if (durable) {
    const db = await connect();
    await db.query(
      `insert into anunna_docs (key, body, updated_at) values ($1, $2, now())
       on conflict (key) do update set body = excluded.body, updated_at = now()`,
      [key, JSON.stringify(value)],
    );
    return;
  }
  await fs.mkdir(KV_DIR, { recursive: true });
  const target = fileName(key);
  const tmp = `${target}.${randomUUID()}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(value, null, 2), 'utf8');
  await fs.rename(tmp, target);
}

export async function listKeys(prefix: string): Promise<string[]> {
  if (durable) {
    const db = await connect();
    const { rows } = await db.query<{ key: string }>(
      'select key from anunna_docs where key like $1',
      [`${prefix}%`],
    );
    return rows.map((r) => r.key);
  }
  try {
    const files = await fs.readdir(KV_DIR);
    return files
      .filter((f) => f.endsWith('.json'))
      .map((f) => decodeURIComponent(f.slice(0, -5)))
      .filter((k) => k.startsWith(prefix));
  } catch {
    return [];
  }
}

async function fileLock<T>(fn: () => Promise<T>): Promise<T> {
  await fs.mkdir(DATA_DIR, { recursive: true });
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

/** Serializes read-modify-write cycles across route bundles and processes. */
export async function withLock<T>(fn: () => Promise<T>): Promise<T> {
  if (!durable) return fileLock(fn);
  const db = await connect();
  const client = await db.connect();
  try {
    await client.query('begin');
    await client.query("select pg_advisory_xact_lock(hashtext('anunna'))");
    const result = await fn();
    await client.query('commit');
    return result;
  } catch (err) {
    await client.query('rollback').catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }
}
