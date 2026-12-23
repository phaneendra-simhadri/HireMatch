import { type Db, toVector, transaction } from './db.ts';
import type { Embedder } from './embeddings.ts';
import type { Candidate, Job, NewCandidate, NewJob } from './types.ts';

/*
 * Name, company and location are never embedded. A person's name says nothing about their skills, and
 * a model could pick up on what it suggests about gender or origin. Location is a filter instead.
 */
const jobText = (job: NewJob) => [job.title, job.description, ...job.requirements].join('\n');
const candidateText = (candidate: NewCandidate) => [candidate.headline, ...candidate.facts].join('\n');

export const JOB = `j.id, j.title, j.company, j.location, j.remote, j.min_years AS "minYears", j.description,
  ARRAY(SELECT r.text FROM job_requirements r WHERE r.job_id = j.id ORDER BY r.id) AS requirements`;
export const CANDIDATE = `c.id, c.name, c.headline, c.location, c.years,
  ARRAY(SELECT f.text FROM candidate_facts f WHERE f.candidate_id = c.id ORDER BY f.id) AS facts`;

export async function addJob(db: Db, embedder: Embedder, job: NewJob): Promise<Job> {
  // Embedding is a slow outside call, so it happens before the transaction opens.
  const [whole, ...parts] = (await embedder.embed([jobText(job), ...job.requirements], 'query')).map(toVector);
  return transaction(db, async (client) => {
    const { rows } = await client.query(
      `INSERT INTO jobs (title, company, location, remote, min_years, description, embedding)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
      [job.title, job.company, job.location, job.remote, job.minYears, job.description, whole]);
    await client.query(
      `INSERT INTO job_requirements (job_id, text, embedding)
       SELECT $1, text, embedding::vector FROM unnest($2::text[], $3::text[])
         WITH ORDINALITY AS t (text, embedding, position) ORDER BY position`,
      [rows[0].id, job.requirements, parts]);
    return { id: rows[0].id, ...job };
  });
}

export async function addCandidate(db: Db, embedder: Embedder, candidate: NewCandidate): Promise<Candidate> {
  const [whole, ...parts] = (await embedder.embed([candidateText(candidate), ...candidate.facts], 'document')).map(toVector);
  return transaction(db, async (client) => {
    const { rows } = await client.query(
      `INSERT INTO candidates (name, headline, location, years, embedding)
       VALUES ($1, $2, $3, $4, $5) RETURNING id`,
      [candidate.name, candidate.headline, candidate.location, candidate.years, whole]);
    await client.query(
      `INSERT INTO candidate_facts (candidate_id, text, embedding)
       SELECT $1, text, embedding::vector FROM unnest($2::text[], $3::text[])
         WITH ORDINALITY AS t (text, embedding, position) ORDER BY position`,
      [rows[0].id, candidate.facts, parts]);
    return { id: rows[0].id, ...candidate };
  });
}

export async function listJobs(db: Db): Promise<Job[]> {
  return (await db.query(`SELECT ${JOB} FROM jobs j ORDER BY j.id DESC LIMIT 100`)).rows;
}

export async function listCandidates(db: Db): Promise<Candidate[]> {
  return (await db.query(`SELECT ${CANDIDATE} FROM candidates c ORDER BY c.id DESC LIMIT 100`)).rows;
}
