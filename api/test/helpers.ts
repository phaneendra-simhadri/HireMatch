import type { AddressInfo } from 'node:net';
import { temporaryDatabase } from '../scripts/temporary-database.ts';
import { createApp, type Services } from '../src/app.ts';
import { migrate } from '../src/db.ts';
import { DIMENSIONS, type Embedder } from '../src/embeddings.ts';
import type { NewCandidate, NewJob } from '../src/types.ts';

/** Texts that share words get similar vectors. Enough to test the plumbing without a real model. */
export const wordEmbedder: Embedder = {
  model: 'test-words',
  async embed(texts) {
    return texts.map((text) => {
      const vector = new Array<number>(DIMENSIONS).fill(0);
      for (const word of text.toLowerCase().match(/[a-z0-9]+/g) ?? []) {
        let hash = 7;
        for (const char of word) hash = (hash * 31 + char.charCodeAt(0)) % 1_000_003;
        vector[hash % DIMENSIONS]! += 1;
      }
      return vector;
    });
  },
};

export async function startApi(overrides: Partial<Services> = {}) {
  const { db, drop } = await temporaryDatabase();
  await migrate(db, wordEmbedder.model);
  const server = createApp({ db, embedder: wordEmbedder, writer: null, readOnly: false, ...overrides }).listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const base = `http://localhost:${(server.address() as AddressInfo).port}/api`;
  return {
    db,
    async call(path: string, body?: unknown): Promise<{ status: number; body: any }> {
      const response = await fetch(base + path, body === undefined ? {} : {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: typeof body === 'string' ? body : JSON.stringify(body),
      });
      return { status: response.status, body: await response.json() };
    },
    async stop() {
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
      await drop();
    },
  };
}

export const job = (changes: Partial<NewJob> = {}): NewJob => ({
  title: 'Backend engineer', company: 'Acme', location: 'Pune', remote: false, minYears: 3,
  description: 'Build payment services', requirements: ['kotlin services', 'postgres tuning'], ...changes,
});

export const person = (changes: Partial<NewCandidate> = {}): NewCandidate => ({
  name: 'Asha', headline: 'Engineer', location: 'Pune', years: 5,
  facts: ['Wrote kotlin services', 'Did postgres tuning'], ...changes,
});
