import { readdir, readFile } from 'node:fs/promises';
import pg from 'pg';

pg.types.setTypeParser(pg.types.builtins.INT8, Number);

export type Db = pg.Pool;
type Queryable = Pick<pg.Pool, 'query'>;

export function connect(connectionString: string): Db {
  const pool = new pg.Pool({ connectionString, max: 10 });
  // A filter is applied after the index has picked its nearest rows, so a strict filter could leave
  // too few. With iterative scanning, Postgres keeps reading the index until the limit is reached.
  // Relaxed order finds more of the true nearest rows, and matching sorts the shortlist again anyway.
  pool.on('connect', (client) => {
    client.query("SET hnsw.iterative_scan = 'relaxed_order'; SET hnsw.ef_search = 100").catch(() => {});
  });
  pool.on('error', (error) => console.error('Idle database connection failed:', error.message));
  return pool;
}

export async function transaction<T>(db: Db, work: (client: Queryable) => Promise<T>): Promise<T> {
  const client = await db.connect();
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

/** Applies new migrations in order. The lock lets several servers start at the same time. */
export async function migrate(db: Db, model: string): Promise<void> {
  const folder = new URL('../migrations/', import.meta.url);
  await transaction(db, async (client) => {
    await client.query("SELECT pg_advisory_xact_lock(hashtext('hirematch-migrations'))");
    await client.query('CREATE TABLE IF NOT EXISTS migrations (name text PRIMARY KEY)');
    const done = new Set((await client.query('SELECT name FROM migrations')).rows.map((r) => r.name));
    for (const name of (await readdir(folder)).filter((f) => f.endsWith('.sql')).sort()) {
      if (done.has(name)) continue;
      await client.query(await readFile(new URL(name, folder), 'utf8'));
      await client.query('INSERT INTO migrations VALUES ($1)', [name]);
    }
    await client.query('INSERT INTO embedding_space (model) VALUES ($1) ON CONFLICT DO NOTHING', [model]);
    const stored = (await client.query('SELECT model FROM embedding_space')).rows[0].model;
    if (stored !== model) {
      throw new Error(`This database holds vectors from ${stored}, but the server uses ${model}. `
        + 'Use the same model, or load the data again into an empty database.');
    }
  });
}

/** pgvector's text format. */
export const toVector = (values: number[]) => `[${values.join(',')}]`;
