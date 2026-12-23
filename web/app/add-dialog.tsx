'use client';

import { type FormEvent, useEffect, useRef, useState } from 'react';
import type { Candidate, Job, NewCandidate, NewJob } from '../../api/src/types.ts';
import { post } from './request';

interface Props { side: 'jobs' | 'candidates'; onClose: () => void; onAdded: (id: number) => void }

export function AddDialog({ side, onClose, onAdded }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  useEffect(() => { dialog.current?.showModal(); }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) ?? '').trim();
    const lines = (name: string) => text(name).split('\n').map((l) => l.trim()).filter(Boolean);
    setSaving(true);
    setError('');
    try {
      const added = side === 'jobs'
        ? await post<Job>('/jobs', {
          title: text('title'), company: text('company'), location: text('location'), remote: form.has('remote'),
          minYears: Number(text('years')), description: text('description'), requirements: lines('lines'),
        } satisfies NewJob)
        : await post<Candidate>('/candidates', {
          name: text('name'), headline: text('headline'), location: text('location'), years: Number(text('years')), facts: lines('lines'),
        } satisfies NewCandidate);
      onAdded(added.id);
    } catch (e) {
      setError((e as Error).message);
      setSaving(false);
    }
  }

  return (
    <dialog ref={dialog} onClose={onClose} aria-labelledby="add-title">
      <form onSubmit={submit}>
        <h2 id="add-title">{side === 'jobs' ? 'Add a job' : 'Add a candidate'}</h2>
        {side === 'jobs' ? (
          <>
            <label>Job title<input name="title" required maxLength={150} /></label>
            <label>Company<input name="company" required maxLength={150} /></label>
          </>
        ) : (
          <>
            <label>Name<input name="name" required maxLength={150} /></label>
            <label>Headline<input name="headline" required maxLength={200} placeholder="Backend engineer" /></label>
          </>
        )}
        <div className="pair">
          <label>Location<input name="location" required maxLength={100} /></label>
          <label>{side === 'jobs' ? 'Years needed' : 'Years of experience'}<input name="years" type="number" min={0} max={50} defaultValue={0} required /></label>
        </div>
        {side === 'jobs' && (
          <>
            <label className="check"><input name="remote" type="checkbox" /> Remote</label>
            <label>Description<textarea name="description" required rows={2} maxLength={4000} /></label>
          </>
        )}
        <label>{side === 'jobs' ? 'Requirements, one per line' : 'Experience and skills, one per line'}<textarea name="lines" required rows={5} /></label>
        {error && <p className="error" role="alert">{error}</p>}
        <div className="actions">
          <button type="button" onClick={() => dialog.current?.close()}>Cancel</button>
          <button className="primary" disabled={saving}>{saving ? 'Saving…' : side === 'jobs' ? 'Add job' : 'Add candidate'}</button>
        </div>
      </form>
    </dialog>
  );
}
