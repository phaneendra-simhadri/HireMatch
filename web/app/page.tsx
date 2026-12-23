import { connection } from 'next/server';
import type { Candidate, Job } from '../../api/src/types.ts';
import { Board } from './board';
import { fromApi } from './server-api';

export default async function Page() {
  await connection();
  const [jobs, candidates, health] = await Promise.all([
    fromApi<Job[]>('/jobs'),
    fromApi<Candidate[]>('/candidates'),
    fromApi<{ readOnly: boolean; explanations: string }>('/health'),
  ]);
  return <Board jobs={jobs} candidates={candidates} readOnly={health.readOnly} />;
}
