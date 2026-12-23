import { GoogleGenAI } from '@google/genai';
import type { Services } from './app.ts';
import { connect, migrate } from './db.ts';
import { geminiEmbedder, localEmbedder } from './embeddings.ts';
import { geminiWriter } from './explain.ts';

/** Uses Gemini when GEMINI_API_KEY is set, and a local model with no generated text otherwise. */
export async function createServices(): Promise<Services> {
  const db = connect(process.env.DATABASE_URL ?? 'postgres://hirematch:hirematch@localhost:5433/hirematch');
  const apiKey = process.env.GEMINI_API_KEY;
  const gemini = apiKey ? new GoogleGenAI({ apiKey }) : null;
  const embedder = gemini ? geminiEmbedder(gemini) : await localEmbedder();
  await migrate(db, embedder.model);
  return {
    db, embedder,
    writer: gemini && geminiWriter(gemini, process.env.GEMINI_MODEL || undefined),
    readOnly: process.env.READ_ONLY === 'true',
  };
}
