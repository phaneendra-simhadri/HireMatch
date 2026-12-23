'use client';

import { useEffect, useState } from 'react';
import type { Explanation, ExplanationPoint } from '../../api/src/types.ts';
import { post } from './request';

const labels: Record<ExplanationPoint['verdict'], string> = {
  met: 'Shown in the profile', partial: 'Partly shown', not_shown: 'Not shown in the profile', closest: 'Closest line in the profile',
};

export function Evidence({ jobId, candidateId }: { jobId: number; candidateId: number }) {
  const [explanation, setExplanation] = useState<Explanation | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let current = true;
    post<Explanation>(`/jobs/${jobId}/candidates/${candidateId}/explanation`)
      .then((e) => { if (current) setExplanation(e); }, (e: Error) => { if (current) setError(e.message); });
    return () => { current = false; };
  }, [jobId, candidateId]);

  if (error) return <p className="error evidence" role="alert">{error}</p>;
  if (!explanation) return <p className="note evidence">Finding evidence…</p>;
  return (
    <div className="evidence">
      <dl>
        {explanation.points.map((point, i) => (
          <div key={i}>
            <dt>{point.requirement}</dt>
            <dd>
              <span className={`verdict ${point.verdict}`}>{labels[point.verdict]}</span>
              {point.summary && <p>{point.summary}</p>}
              {point.evidence.map((e, j) => <blockquote key={j}><Quoted {...e} /></blockquote>)}
            </dd>
          </div>
        ))}
      </dl>
      <p className="note">
        {explanation.source === 'gemini'
          ? 'Sentences written by Gemini. Each one had to quote the profile.'
          : 'These are the candidate’s own words. The closest line is not always a good match, so read it.'}
        {explanation.removed > 0 && ` ${explanation.removed} unsupported ${explanation.removed === 1 ? 'statement was' : 'statements were'} removed.`}
      </p>
    </div>
  );
}

/** Shows the whole profile line with the quoted part marked. */
function Quoted({ fact, quote }: { fact: string; quote: string }) {
  const start = fact.toLowerCase().indexOf(quote.toLowerCase());
  if (start < 0 || quote.length === fact.length) return <>{fact}</>;
  return <>{fact.slice(0, start)}<mark>{fact.slice(start, start + quote.length)}</mark>{fact.slice(start + quote.length)}</>;
}
