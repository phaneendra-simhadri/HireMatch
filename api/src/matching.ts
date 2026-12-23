import type { Db } from './db.ts';
import { CANDIDATE, JOB } from './store.ts';
import type { Candidate, CandidateMatch, Job, JobMatch, Score } from './types.ts';

export interface MatchOptions {
  limit: number;
  /** Keep only pairs where the experience is enough and the location fits or the job is remote. */
  eligible: boolean;
}

/*
 * Matching has two stages.
 *
 * 1. Retrieve: the HNSW index finds the profiles nearest to the job as a whole. Fast, but one vector
 *    per profile blurs the details.
 * 2. Rerank: for every requirement, find the closest single line of the profile, then average. A
 *    candidate has to have something for each requirement, not just sound similar overall.
 *
 * The second stage is exact, so it only runs on the shortlist from the first.
 */
const shortlist = (limit: number) => Math.max(50, limit * 4);

const COVERAGE = `
  SELECT avg(best) AS coverage FROM (
    SELECT max(1 - (f.embedding <=> r.embedding)) AS best
    FROM job_requirements r CROSS JOIN candidate_facts f
    WHERE r.job_id = near.job_id AND f.candidate_id = near.candidate_id
    GROUP BY r.id
  ) per_requirement`;

/** Returns null if the job does not exist. */
export async function matchCandidates(db: Db, jobId: number, options: MatchOptions): Promise<CandidateMatch[] | null> {
  const job = (await db.query('SELECT embedding::text, location, remote, min_years FROM jobs WHERE id = $1', [jobId])).rows[0];
  if (!job) return null;
  const { rows } = await db.query<Candidate & Score>(
    `WITH near AS MATERIALIZED (
       SELECT id AS candidate_id, $1::bigint AS job_id, 1 - (embedding <=> $2::vector) AS similarity
       FROM candidates
       WHERE NOT $3 OR (years >= $4 AND ($5 OR lower(location) = lower($6)))
       ORDER BY embedding <=> $2::vector LIMIT $7
     )
     SELECT ${CANDIDATE}, near.similarity, coverage
     FROM near CROSS JOIN LATERAL (${COVERAGE}) s JOIN candidates c ON c.id = near.candidate_id
     ORDER BY coverage DESC, c.id LIMIT $8`,
    [jobId, job.embedding, options.eligible, job.min_years, job.remote, job.location, shortlist(options.limit), options.limit]);
  return rows.map(({ similarity, coverage, ...candidate }) => ({ similarity, coverage, candidate }));
}

/** Returns null if the candidate does not exist. */
export async function matchJobs(db: Db, candidateId: number, options: MatchOptions): Promise<JobMatch[] | null> {
  const candidate = (await db.query('SELECT embedding::text, location, years FROM candidates WHERE id = $1', [candidateId])).rows[0];
  if (!candidate) return null;
  const { rows } = await db.query<Job & Score>(
    `WITH near AS MATERIALIZED (
       SELECT id AS job_id, $1::bigint AS candidate_id, 1 - (embedding <=> $2::vector) AS similarity
       FROM jobs
       WHERE NOT $3 OR (min_years <= $4 AND (remote OR lower(location) = lower($5)))
       ORDER BY embedding <=> $2::vector LIMIT $6
     )
     SELECT ${JOB}, near.similarity, coverage
     FROM near CROSS JOIN LATERAL (${COVERAGE}) s JOIN jobs j ON j.id = near.job_id
     ORDER BY coverage DESC, j.id LIMIT $7`,
    [candidateId, candidate.embedding, options.eligible, candidate.years, candidate.location, shortlist(options.limit), options.limit]);
  return rows.map(({ similarity, coverage, ...job }) => ({ similarity, coverage, job }));
}
