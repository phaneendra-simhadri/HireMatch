import { candidates, jobs } from '../data/sample.ts';
import { createServices } from '../src/services.ts';
import { addCandidate, addJob } from '../src/store.ts';

const { db, embedder } = await createServices();
try {
  const { rows } = await db.query('SELECT (SELECT count(*) FROM jobs) + (SELECT count(*) FROM candidates) AS count');
  if (rows[0].count > 0) {
    console.log('The database already has data, so nothing was added.');
  } else {
    for (const candidate of candidates) await addCandidate(db, embedder, candidate);
    for (const { fits: _, ...job } of jobs) await addJob(db, embedder, job);
    console.log(`Added ${jobs.length} jobs and ${candidates.length} candidates using ${embedder.model}.`);
  }
} finally {
  await db.end();
}
