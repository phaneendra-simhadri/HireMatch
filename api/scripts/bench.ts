/* Measures the HNSW index against an exact scan, on random clustered vectors. Needs no model. */
import { migrate, toVector } from '../src/db.ts';
import { DIMENSIONS } from '../src/embeddings.ts';
import { temporaryDatabase } from './temporary-database.ts';

const PROFILES = Number(process.argv[2] ?? 20_000);
const CITIES = 100;
const QUERIES = 100;

const gaussian = () => Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random());
const centres = Array.from({ length: 200 }, () => Array.from({ length: DIMENSIONS }, gaussian));
const randomVector = () => {
  const centre = centres[Math.floor(Math.random() * centres.length)]!;
  return toVector(centre.map((x) => Number((x + 0.8 * gaussian()).toFixed(4))));
};

const { db, drop } = await temporaryDatabase();
const client = await db.connect();
try {
  await migrate(db, 'random');
  await client.query('DROP INDEX candidates_embedding_idx');
  for (let done = 0; done < PROFILES; done += 1000) {
    await client.query(
      `INSERT INTO candidates (name, headline, location, years, embedding)
       SELECT 'Person', 'Role', 'city ' || (random() * ${CITIES - 1})::int, 5, v::vector FROM unnest($1::text[]) v`,
      [Array.from({ length: 1000 }, randomVector)]);
  }
  await client.query("SET maintenance_work_mem = '1GB'; SET max_parallel_maintenance_workers = 0");
  const started = performance.now();
  await client.query('CREATE INDEX candidates_embedding_idx ON candidates USING hnsw (embedding vector_cosine_ops)');
  console.log(`Indexed ${PROFILES.toLocaleString('en')} vectors in ${((performance.now() - started) / 1000).toFixed(1)} s`);
  await client.query('ANALYZE candidates');

  const queries = Array.from({ length: QUERIES }, randomVector);
  const run = async (settings: string, where: string) => {
    await client.query(settings);
    const times: number[] = [];
    const results: string[][] = [];
    for (const vector of queries) {
      const start = performance.now();
      const { rows } = await client.query(`SELECT id FROM candidates ${where} ORDER BY embedding <=> $1::vector LIMIT 10`, [vector]);
      times.push(performance.now() - start);
      results.push(rows.map((r) => String(r.id)));
    }
    return { ms: times.sort((a, b) => a - b)[QUERIES / 2]!, results };
  };
  const exactScan = 'SET enable_indexscan = off; SET enable_seqscan = on';
  const index = (mode: string) => `SET enable_indexscan = on; SET enable_seqscan = off; SET hnsw.iterative_scan = '${mode}'`;

  const table: Record<string, object> = {};
  for (const [label, where] of [['all profiles', ''], ['one city (1%)', "WHERE location = 'city 7'"]] as const) {
    const exact = await run(exactScan, where);
    const report = (name: string, found: typeof exact) => {
      const hits = found.results.flatMap((ids, i) => ids.filter((id) => exact.results[i]!.includes(id))).length;
      table[`${label}: ${name}`] = { 'median ms': found.ms.toFixed(1), 'recall@10': `${((100 * hits) / exact.results.flat().length).toFixed(1)}%` };
    };
    report('exact scan', exact);
    for (const mode of ['off', 'strict_order', 'relaxed_order']) report(`HNSW, iterative scan ${mode}`, await run(index(mode), where));
    report('Postgres chooses', await run("RESET enable_indexscan; RESET enable_seqscan; SET hnsw.iterative_scan = 'relaxed_order'", where));
  }
  console.table(table);
} finally {
  client.release();
  await drop();
}
