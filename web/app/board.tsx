'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import type { Candidate, CandidateMatch, Job, JobMatch } from '../../api/src/types.ts';
import { AddDialog } from './add-dialog';
import { Evidence } from './evidence';
import { request } from './request';

type Side = 'jobs' | 'candidates';
interface Row { id: number; title: string; detail: string; coverage: number; jobId: number; candidateId: number }

const years = (n: number) => `${n} year${n === 1 ? '' : 's'}`;
const jobDetail = (j: Job) => `${j.company}, ${j.remote ? 'remote' : j.location}, ${j.minYears}+ years`;
const personDetail = (c: Candidate) => `${c.headline}, ${c.location}, ${years(c.years)}`;

export function Board({ jobs, candidates, readOnly }: { jobs: Job[]; candidates: Candidate[]; readOnly: boolean }) {
  const router = useRouter();
  const [side, setSide] = useState<Side>('jobs');
  const [chosen, setChosen] = useState<Partial<Record<Side, number>>>({});
  const [eligible, setEligible] = useState(false);
  const [adding, setAdding] = useState(false);

  const items = side === 'jobs'
    ? jobs.map((j) => ({ id: j.id, title: j.title, detail: jobDetail(j) }))
    : candidates.map((c) => ({ id: c.id, title: c.name, detail: personDetail(c) }));
  const selected = items.find((i) => i.id === chosen[side]) ?? items[0];
  const choose = (id: number) => setChosen({ ...chosen, [side]: id });

  return (
    <>
      <header className="top">
        <strong className="brand">HireMatch</strong>
        <div className="switch" role="group" aria-label="Match by">
          <button aria-pressed={side === 'jobs'} onClick={() => setSide('jobs')}>Jobs</button>
          <button aria-pressed={side === 'candidates'} onClick={() => setSide('candidates')}>Candidates</button>
        </div>
        {!readOnly && <button onClick={() => setAdding(true)}>{side === 'jobs' ? 'Add a job' : 'Add a candidate'}</button>}
      </header>
      <div className="columns">
        <nav aria-label={side === 'jobs' ? 'Jobs' : 'Candidates'}>
          <select aria-label={side === 'jobs' ? 'Choose a job' : 'Choose a candidate'} value={selected?.id ?? ''} onChange={(e) => choose(Number(e.target.value))}>
            {items.map((i) => <option key={i.id} value={i.id}>{i.title}</option>)}
          </select>
          <ul>
            {items.map((i) => (
              <li key={i.id}>
                <button aria-current={i.id === selected?.id} onClick={() => choose(i.id)}><b>{i.title}</b><span>{i.detail}</span></button>
              </li>
            ))}
          </ul>
        </nav>
        <main>
          {selected ? (
            <>
              <Heading side={side} job={jobs.find((j) => j.id === selected.id)} candidate={candidates.find((c) => c.id === selected.id)} />
              <Matches key={`${side}-${selected.id}-${eligible}`} side={side} id={selected.id} eligible={eligible} onEligible={setEligible} />
            </>
          ) : <p className="note">Nothing here yet. {readOnly ? '' : 'Add the first one to begin.'}</p>}
        </main>
      </div>
      <p className="foot">The sample companies and people are invented. A ranking is a starting point for a person to review, not a decision.</p>
      {adding && <AddDialog side={side} onClose={() => setAdding(false)} onAdded={(id) => { setAdding(false); choose(id); router.refresh(); }} />}
    </>
  );
}

function Heading({ side, job, candidate }: { side: Side; job?: Job; candidate?: Candidate }) {
  const [title, detail, text, lines] = side === 'jobs' && job
    ? [job.title, jobDetail(job), job.description, job.requirements]
    : candidate ? [candidate.name, personDetail(candidate), null, candidate.facts] : ['', '', null, []];
  return (
    <section className="heading">
      <h1>{title}</h1>
      <p className="detail">{detail}</p>
      {text && <p>{text}</p>}
      <ul>{lines.map((line, i) => <li key={i}>{line}</li>)}</ul>
    </section>
  );
}

function Matches({ side, id, eligible, onEligible }: { side: Side; id: number; eligible: boolean; onEligible: (value: boolean) => void }) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState('');
  const [open, setOpen] = useState<number | null>(null);

  useEffect(() => {
    const cancel = new AbortController();
    request<(CandidateMatch | JobMatch)[]>(`/${side}/${id}/matches?eligible=${eligible}`, { signal: cancel.signal })
      .then((matches) => setRows(matches.map((m) => ('candidate' in m
        ? { id: m.candidate.id, title: m.candidate.name, detail: personDetail(m.candidate), coverage: m.coverage, jobId: id, candidateId: m.candidate.id }
        : { id: m.job.id, title: m.job.title, detail: jobDetail(m.job), coverage: m.coverage, jobId: m.job.id, candidateId: id }))))
      .catch((e: Error) => { if (!cancel.signal.aborted) setError(e.message); });
    return () => cancel.abort();
  }, [side, id, eligible]);

  return (
    <section aria-label="Matches" aria-busy={!rows && !error}>
      <div className="bar">
        <h2>{side === 'jobs' ? 'Closest candidates' : 'Closest jobs'}</h2>
        <label><input type="checkbox" checked={eligible} onChange={(e) => onEligible(e.target.checked)} /> Only if location and experience fit</label>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      {!rows && !error && <p className="note">Matching…</p>}
      {rows?.length === 0 && <p className="note">Nothing meets both conditions. Turn the filter off to see the closest anyway.</p>}
      <ol>
        {rows?.map((row, i) => (
          <li key={row.id} className={open === row.id ? 'open' : ''}>
            <button className="row" aria-expanded={open === row.id} onClick={() => setOpen(open === row.id ? null : row.id)}>
              <span className="rank">{i + 1}</span>
              <span className="who"><b>{row.title}</b><span>{row.detail}</span></span>
              <span className="score" title="Average similarity between each requirement and the closest line of the profile">{row.coverage.toFixed(2)}<small>similarity</small></span>
            </button>
            {open === row.id && <Evidence jobId={row.jobId} candidateId={row.candidateId} />}
          </li>
        ))}
      </ol>
    </section>
  );
}
