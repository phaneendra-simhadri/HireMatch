import { randomBytes } from 'node:crypto';
import pg from 'pg';
import { connect, type Db } from '../src/db.ts';

const url = process.env.DATABASE_URL ?? 'postgres://hirematch:hirematch@localhost:5433/hirematch';

/** Creates an empty database for one test file or measurement, and removes it afterwards. */
export async function temporaryDatabase(): Promise<{ db: Db; drop: () => Promise<void> }> {
  const name = `hirematch_tmp_${randomBytes(6).toString('hex')}`;
  const admin = async (sql: string) => {
    const client = new pg.Client({ connectionString: url });
    await client.connect();
    try { await client.query(sql); } finally { await client.end(); }
  };
  await admin(`CREATE DATABASE ${name}`);
  const target = new URL(url);
  target.pathname = `/${name}`;
  const db = connect(target.href);
  return { db, drop: async () => { await db.end(); await admin(`DROP DATABASE ${name}`); } };
}
