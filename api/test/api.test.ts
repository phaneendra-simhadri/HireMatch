import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { job, person, startApi } from './helpers.ts';

let api: Awaited<ReturnType<typeof startApi>>;
before(async () => { api = await startApi(); });
after(() => api.stop());
beforeEach(() => api.db.query('TRUNCATE jobs, candidates CASCADE'));

const add = async (path: string, body: unknown) => {
  const response = await api.call(path, body);
  assert.equal(response.status, 201, JSON.stringify(response.body));
  return response.body.id as number;
};
const names = (matches: any[]) => matches.map((m) => m.candidate.name);

test('ranks candidates for a job and jobs for a candidate', async () => {
  const jobId = await add('/jobs', job());
  await add('/jobs', job({ title: 'Pastry chef', description: 'Bake', requirements: ['bakes bread'] }));
  const asha = await add('/candidates', person());
  await add('/candidates', person({ name: 'Ben', facts: ['bakes bread', 'decorates cakes'] }));

  const candidates = await api.call(`/jobs/${jobId}/matches`);
  assert.deepEqual(names(candidates.body), ['Asha', 'Ben']);
  assert.deepEqual(candidates.body[0].candidate, { id: asha, ...person() });
  const jobs = await api.call(`/candidates/${asha}/matches`);
  assert.deepEqual(jobs.body.map((m: any) => m.job.title), ['Backend engineer', 'Pastry chef']);
  assert.deepEqual(jobs.body[0].job, { id: jobId, ...job() });
});

test('covering every requirement beats repeating one of them', async () => {
  const jobId = await add('/jobs', job({ title: 'X', description: 'kotlin kotlin kotlin' }));
  await add('/candidates', person({ name: 'OneNote', headline: 'kotlin', facts: ['kotlin services', 'kotlin kotlin', 'more kotlin'] }));
  await add('/candidates', person({ name: 'Complete', headline: 'person', facts: ['kotlin services', 'postgres tuning', 'enjoys long walks by the sea'] }));
  const { body } = await api.call(`/jobs/${jobId}/matches`);
  assert.deepEqual(names(body), ['Complete', 'OneNote']);
  assert.ok(body[1].similarity > body[0].similarity, 'the single-vector score alone would have chosen the other one');
});

test('a name, city or employer never changes a score', async () => {
  const jobId = await add('/jobs', job({ remote: true }));
  await add('/candidates', person({ name: 'Kotlin Postgres' }));
  await add('/candidates', person({ name: 'Somebody Else', location: 'Oslo' }));
  const [a, b] = (await api.call(`/jobs/${jobId}/matches`)).body;
  assert.equal(a.coverage, b.coverage);
  assert.equal(a.similarity, b.similarity);
});

test('the eligibility filter checks experience, and location unless the job is remote', async () => {
  const onSite = await add('/jobs', job());
  const remote = await add('/jobs', job({ remote: true }));
  await add('/candidates', person({ name: 'Fits', location: 'PUNE' }));
  await add('/candidates', person({ name: 'Junior', years: 2 }));
  const far = await add('/candidates', person({ name: 'Far', location: 'Delhi' }));
  const eligible = async (id: number) => names((await api.call(`/jobs/${id}/matches?eligible=true`)).body).sort();
  assert.deepEqual(await eligible(onSite), ['Fits']);
  assert.deepEqual(await eligible(remote), ['Far', 'Fits']);
  const jobs = await api.call(`/candidates/${far}/matches?eligible=true`);
  assert.deepEqual(jobs.body.map((m: any) => m.job.id), [remote]);
});

test('limit is respected', async () => {
  const jobId = await add('/jobs', job());
  for (let i = 0; i < 4; i++) await add('/candidates', person());
  assert.equal((await api.call(`/jobs/${jobId}/matches?limit=3`)).body.length, 3);
});

test('bad input is refused with a reason, and nothing is stored', async () => {
  for (const [path, body] of [
    ['/jobs', job({ requirements: [] })],
    ['/jobs', { ...job(), salary: 5 }],
    ['/candidates', person({ years: -1 })],
    ['/candidates', person({ facts: ['  '] })],
    ['/candidates', '{not json'],
  ] as const) {
    const response = await api.call(path, body);
    assert.equal(response.status, 400);
    assert.ok(response.body.error);
  }
  assert.deepEqual((await api.call('/candidates')).body, []);
  assert.equal((await api.call('/jobs/abc/matches')).status, 400);
  assert.equal((await api.call('/jobs/1/matches?limit=9999')).status, 400);
});

test('missing records are 404', async () => {
  const jobId = await add('/jobs', job());
  assert.equal((await api.call('/jobs/999999/matches')).status, 404);
  assert.equal((await api.call('/candidates/999999/matches')).status, 404);
  assert.equal((await api.call(`/jobs/${jobId}/candidates/999999/explanation`, {})).status, 404);
  assert.equal((await api.call('/nothing')).status, 404);
});

test('without a model, an explanation shows the closest profile line for each requirement', async () => {
  const jobId = await add('/jobs', job());
  const id = await add('/candidates', person({ facts: ['Likes tea', 'Did postgres tuning', 'Wrote kotlin services'] }));
  const { body } = await api.call(`/jobs/${jobId}/candidates/${id}/explanation`, {});
  assert.equal(body.source, 'extract');
  assert.deepEqual(body.points.map((p: any) => [p.requirement, p.verdict, p.evidence[0].fact]), [
    ['kotlin services', 'closest', 'Wrote kotlin services'],
    ['postgres tuning', 'closest', 'Did postgres tuning'],
  ]);
});

test('a read-only demo refuses changes but still answers', async () => {
  const demo = await startApi({ readOnly: true });
  try {
    assert.equal((await demo.call('/jobs', job())).status, 403);
    assert.equal((await demo.call('/candidates', person())).status, 403);
    assert.equal((await demo.call('/jobs')).status, 200);
  } finally {
    await demo.stop();
  }
});
