/* Compares three ways of ranking candidates against the hand-written labels in data/sample.ts. */
import { GoogleGenAI } from '@google/genai';
import { candidates, jobs } from '../data/sample.ts';
import { migrate } from '../src/db.ts';
import { geminiEmbedder, localEmbedder } from '../src/embeddings.ts';
import { matchCandidates } from '../src/matching.ts';
import { addCandidate, addJob } from '../src/store.ts';
import { temporaryDatabase } from './temporary-database.ts';

const K = 5;
const apiKey = process.env.GEMINI_API_KEY;
const embedder = apiKey ? geminiEmbedder(new GoogleGenAI({ apiKey })) : await localEmbedder();
const { db, drop } = await temporaryDatabase();

/** 1 when the best candidates come first. Strong fits count more, and so do higher positions. */
function ndcg(ranked: string[], fits: Record<string, number>): number {
  const gain = (grades: number[]) => grades.slice(0, K).reduce((sum, g, i) => sum + (2 ** g - 1) / Math.log2(i + 2), 0);
  return gain(ranked.map((name) => fits[name] ?? 0)) / gain(Object.values(fits).sort((a, b) => b - a));
}

try {
  await migrate(db, embedder.model);
  for (const candidate of candidates) await addCandidate(db, embedder, candidate);

  const methods = ['Keyword search', 'One vector per profile', 'Vector search, then rerank'] as const;
  const scores = methods.map(() => ({ ndcg: 0, first: 0, found: 0 }));
  const strong = jobs.flatMap((job) => Object.values(job.fits)).filter((g) => g === 2).length;

  for (const { fits, ...job } of jobs) {
    const { id } = await addJob(db, embedder, job);
    const matches = (await matchCandidates(db, id, { limit: 30, eligible: false }))!;
    const words = await db.query(
      `WITH q AS (SELECT string_agg(quote_literal(lexeme), ' | ')::tsquery AS query
                  FROM unnest(to_tsvector('english', $1)))
       SELECT name FROM candidates c, q, LATERAL (
         SELECT to_tsvector('english', c.headline || ' ' || string_agg(f.text, ' ')) AS doc
         FROM candidate_facts f WHERE f.candidate_id = c.id) d
       WHERE doc @@ query ORDER BY ts_rank_cd(doc, query, 1) DESC, c.id`,
      [[job.title, job.description, ...job.requirements].join(' ')]);
    const rankings = [
      words.rows.map((r) => r.name as string),
      matches.toSorted((a, b) => b.similarity - a.similarity).map((m) => m.candidate.name),
      matches.map((m) => m.candidate.name),
    ];
    console.log(`\n${job.title}`);
    rankings.forEach((ranked, i) => {
      const score = scores[i]!;
      score.ndcg += ndcg(ranked, fits) / jobs.length;
      score.first += Number(fits[ranked[0] ?? ''] === 2) / jobs.length;
      score.found += ranked.slice(0, 3).filter((name) => fits[name] === 2).length / strong;
      console.log(`  ${methods[i]!.padEnd(28)}${ranked.slice(0, 3).map((n) => `${n} (${fits[n] ?? 0})`).join(', ')}`);
    });
  }
  console.log(`\n${embedder.model}, ${jobs.length} jobs, ${candidates.length} candidates`);
  console.table(Object.fromEntries(methods.map((m, i) => [m, {
    [`nDCG@${K}`]: scores[i]!.ndcg.toFixed(3),
    'strong fit ranked first': `${Math.round(scores[i]!.first * jobs.length)} of ${jobs.length}`,
    'strong fits in top 3': `${Math.round(scores[i]!.found * strong)} of ${strong}`,
  }])));
} finally {
  await drop();
}
