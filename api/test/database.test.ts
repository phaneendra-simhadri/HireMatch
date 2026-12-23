import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { temporaryDatabase } from '../scripts/temporary-database.ts';
import { type Db, migrate, toVector } from '../src/db.ts';
import { DIMENSIONS } from '../src/embeddings.ts';
import { addCandidate } from '../src/store.ts';
import { person, wordEmbedder } from './helpers.ts';

let db: Db;
let drop: () => Promise<void>;
before(async () => { ({ db, drop } = await temporaryDatabase()); });
after(() => drop());

test('several servers can migrate at the same time', async () => {
  await Promise.all([migrate(db, 'model-a'), migrate(db, 'model-a'), migrate(db, 'model-a')]);
  assert.equal((await db.query('SELECT count(*) FROM migrations')).rows[0].count, 1);
});

test('refuses to mix vectors from two models', async () => {
  await assert.rejects(migrate(db, 'model-b'), /holds vectors from model-a/);
});

test('a failed insert leaves nothing behind', async () => {
  // The null character is legal JSON but Postgres cannot store it, so the second insert fails.
  await assert.rejects(addCandidate(db, wordEmbedder, person({ facts: ['fine', 'bad\u0000'] })));
  assert.equal((await db.query('SELECT count(*) FROM candidates')).rows[0].count, 0);
});

test('a strict filter still gets a full page from the index', async () => {
  const random = () => toVector(Array.from({ length: DIMENSIONS }, () => Math.random() - 0.5));
  await db.query(
    `INSERT INTO candidates (name, headline, location, years, embedding)
     SELECT 'P', 'H', CASE WHEN n % 100 = 0 THEN 'rare' ELSE 'common' END, 1, v::vector
     FROM unnest($1::text[]) WITH ORDINALITY t (v, n)`, [Array.from({ length: 2000 }, random)]);
  const client = await db.connect();
  try {
    const page = async () => {
      const query = "SELECT id FROM candidates WHERE location = 'rare' ORDER BY embedding <=> $1::vector LIMIT 10";
      const vector = random();
      const plan = (await client.query(`EXPLAIN ${query.replace('$1', `'${vector}'`)}`)).rows.map((r) => r['QUERY PLAN']).join('\n');
      assert.match(plan, /candidates_embedding_idx/);
      return (await client.query(query, [vector])).rows.length;
    };
    await client.query('SET enable_seqscan = off; SET enable_sort = off');
    assert.equal(await page(), 10);
    await client.query("SET hnsw.iterative_scan = 'off'");
    assert.ok(await page() < 10, 'without iterative scanning the same query comes back short');
  } finally {
    client.release(true);
  }
});
