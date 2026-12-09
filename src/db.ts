import pg from 'pg';
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from './config.js';

pg.types.setTypeParser(1082, (v) => v); // date -> 'YYYY-MM-DD'
pg.types.setTypeParser(20, (v) => Number(v)); // bigint (cents, counts) -> number

let pool: pg.Pool | null = null;

export function db(): pg.Pool {
  if (!pool) {
    const url = config.databaseUrl();
    // Render's internal database address doesn't use TLS; its external one does.
    const ssl = /render\.com/.test(url) ? { rejectUnauthorized: false } : undefined;
    pool = new pg.Pool({ connectionString: url, max: 10, ssl, keepAlive: true, idleTimeoutMillis: 10_000 });
    // The database (or the network) can close a connection that is sitting idle in the pool, for example while the
    // nightly sweep waits on the CRM. Without a handler that is an unhandled error that stops the whole process;
    // with one, the pool drops that connection and opens a fresh one for the next query.
    pool.on('error', (e) => console.error('[db] idle connection closed:', e.message));
  }
  return pool;
}

export async function closeDb() {
  if (pool) await pool.end();
  pool = null;
}

export type Db = Pick<pg.Pool, 'query'>;

export async function q<T extends pg.QueryResultRow = any>(sql: string, params: unknown[] = [], c: Db = db()): Promise<T[]> {
  return (await c.query<T>(sql, params)).rows;
}

export async function one<T extends pg.QueryResultRow = any>(sql: string, params: unknown[] = [], c: Db = db()): Promise<T | undefined> {
  return (await q<T>(sql, params, c))[0];
}

export async function tx<T>(fn: (c: pg.PoolClient) => Promise<T>): Promise<T> {
  const c = await db().connect();
  try {
    await c.query('BEGIN');
    const out = await fn(c);
    await c.query('COMMIT');
    return out;
  } catch (e) {
    await c.query('ROLLBACK');
    throw e;
  } finally {
    c.release();
  }
}

const migrationsDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'migrations');

export async function migrate() {
  await q('CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())');
  const done = new Set((await q<{ name: string }>('SELECT name FROM schema_migrations')).map((r) => r.name));
  for (const f of readdirSync(migrationsDir).filter((f) => f.endsWith('.sql')).sort()) {
    if (done.has(f)) continue;
    await tx(async (c) => {
      await c.query(readFileSync(join(migrationsDir, f), 'utf8'));
      await c.query('INSERT INTO schema_migrations (name) VALUES ($1)', [f]);
    });
  }
}
