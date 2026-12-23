import express, { type ErrorRequestHandler, type Response } from 'express';
import { rateLimit } from 'express-rate-limit';
import { ZodError } from 'zod';
import type { Db } from './db.ts';
import type { Embedder } from './embeddings.ts';
import { explain, retrieveEvidence, type Writer } from './explain.ts';
import { matchCandidates, matchJobs } from './matching.ts';
import * as schemas from './schemas.ts';
import { addCandidate, addJob, listCandidates, listJobs } from './store.ts';
import type { Candidate, CandidateMatch, Explanation, Job, JobMatch } from './types.ts';

export interface Services {
  db: Db;
  embedder: Embedder;
  writer: Writer | null;
  /** For public demos: visitors can look and match, but not add anything. */
  readOnly: boolean;
}

type Reply<T> = Response<T | { error: string }>;

export function createApp({ db, embedder, writer, readOnly }: Services) {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '64kb' }));

  const canWrite: express.RequestHandler = (_req, res, next) => {
    if (readOnly) res.status(403).json({ error: 'This demo is read-only.' });
    else next();
  };
  // Each explanation can cost money. Everyone using the web app shares this limit, which caps the bill.
  const explainLimit = rateLimit({ windowMs: 60_000, limit: 30, message: { error: 'Too many explanations. Try again in a minute.' } });

  app.get('/api/health', async (_req, res) => {
    await db.query('SELECT 1');
    res.json({ status: 'ok', embeddings: embedder.model, explanations: writer ? 'gemini' : 'extract', readOnly });
  });

  app.get('/api/jobs', async (_req, res: Reply<Job[]>) => { res.json(await listJobs(db)); });
  app.post('/api/jobs', canWrite, async (req, res: Reply<Job>) => {
    res.status(201).json(await addJob(db, embedder, schemas.newJob.parse(req.body)));
  });
  app.get('/api/jobs/:id/matches', async (req, res: Reply<CandidateMatch[]>) => {
    const matches = await matchCandidates(db, schemas.id.parse(req.params.id), schemas.matchQuery.parse(req.query));
    if (matches) res.json(matches);
    else res.status(404).json({ error: 'No such job.' });
  });

  app.get('/api/candidates', async (_req, res: Reply<Candidate[]>) => { res.json(await listCandidates(db)); });
  app.post('/api/candidates', canWrite, async (req, res: Reply<Candidate>) => {
    res.status(201).json(await addCandidate(db, embedder, schemas.newCandidate.parse(req.body)));
  });
  app.get('/api/candidates/:id/matches', async (req, res: Reply<JobMatch[]>) => {
    const matches = await matchJobs(db, schemas.id.parse(req.params.id), schemas.matchQuery.parse(req.query));
    if (matches) res.json(matches);
    else res.status(404).json({ error: 'No such candidate.' });
  });

  app.post('/api/jobs/:jobId/candidates/:candidateId/explanation', explainLimit, async (req, res: Reply<Explanation>) => {
    const evidence = await retrieveEvidence(db, schemas.id.parse(req.params.jobId), schemas.id.parse(req.params.candidateId));
    if (evidence) res.json(await explain(evidence, writer));
    else res.status(404).json({ error: 'No such job or candidate.' });
  });

  app.use((_req, res) => { res.status(404).json({ error: 'Not found.' }); });
  app.use(handleError);
  return app;
}

const handleError: ErrorRequestHandler = (error, _req, res, _next) => {
  if (error instanceof ZodError) {
    res.status(400).json({ error: error.issues.map((i) => `${i.path.join('.') || 'body'}: ${i.message}`).join('; ') });
  } else if (typeof error?.status === 'number' && error.status < 500) {
    res.status(error.status).json({ error: 'The request could not be read.' });
  } else {
    console.error(error);
    res.status(500).json({ error: 'Something went wrong.' });
  }
};
