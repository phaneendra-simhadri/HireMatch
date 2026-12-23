/** Shapes shared by the API and the web app. */

export interface NewJob {
  title: string;
  company: string;
  location: string;
  remote: boolean;
  minYears: number;
  description: string;
  requirements: string[];
}

export interface NewCandidate {
  name: string;
  headline: string;
  location: string;
  years: number;
  /** One statement per line of the profile: experience, skills, education. */
  facts: string[];
}

export type Job = NewJob & { id: number };
export type Candidate = NewCandidate & { id: number };

export interface Score {
  /** Cosine similarity of the whole job and the whole profile. */
  similarity: number;
  /** For each requirement, the similarity of the closest profile line, averaged. Decides the order. */
  coverage: number;
}

export type CandidateMatch = Score & { candidate: Candidate };
export type JobMatch = Score & { job: Job };

export interface ExplanationPoint {
  requirement: string;
  /** "closest" means nothing was judged: it only shows the nearest line of the profile. */
  verdict: 'met' | 'partial' | 'not_shown' | 'closest';
  summary: string | null;
  evidence: { fact: string; quote: string }[];
}

export interface Explanation {
  /** "gemini" if a model worded the summaries, "extract" if only profile lines are shown. */
  source: 'gemini' | 'extract';
  points: ExplanationPoint[];
  /** Statements the model made that its evidence did not support. */
  removed: number;
}
