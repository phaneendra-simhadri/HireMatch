import { GoogleGenAI } from '@google/genai';

export const DIMENSIONS = 768;

/** Jobs are embedded as queries and profiles as documents, which is how these models were trained. */
export type TextKind = 'query' | 'document';

export interface Embedder {
  readonly model: string;
  embed(texts: string[], kind: TextKind): Promise<number[][]>;
}

export function geminiEmbedder(client: GoogleGenAI): Embedder {
  const model = 'gemini-embedding-2';
  const prefix = { query: 'task: search result | query: ', document: 'title: none | text: ' };
  return {
    model,
    async embed(texts, kind) {
      const vectors: number[][] = [];
      for (let i = 0; i < texts.length; i += 100) {
        const batch = texts.slice(i, i + 100);
        const response = await client.models.embedContent({
          model,
          // One Content per text. Plain strings would be merged into a single vector.
          contents: batch.map((text) => ({ parts: [{ text: prefix[kind] + text }] })),
          config: { outputDimensionality: DIMENSIONS },
        });
        vectors.push(...(response.embeddings ?? []).map((e) => e.values ?? []));
      }
      return checked(vectors, texts.length);
    },
  };
}

/** Runs on this machine without an account. The model (about 110 MB) is downloaded on first use. */
export async function localEmbedder(): Promise<Embedder> {
  const { env, pipeline } = await import('@huggingface/transformers');
  if (process.env.MODEL_CACHE) env.cacheDir = process.env.MODEL_CACHE;
  const model = 'Xenova/bge-base-en-v1.5';
  const extract = await pipeline('feature-extraction', model, { dtype: 'q8' });
  const prefix = { query: 'Represent this sentence for searching relevant passages: ', document: '' };
  return {
    model,
    async embed(texts, kind) {
      const vectors: number[][] = [];
      for (let i = 0; i < texts.length; i += 16) {
        const batch = texts.slice(i, i + 16).map((text) => prefix[kind] + text);
        vectors.push(...(await extract(batch, { pooling: 'cls', normalize: true })).tolist());
      }
      return checked(vectors, texts.length);
    },
  };
}

function checked(vectors: number[][], expected: number): number[][] {
  if (vectors.length !== expected || vectors.some((v) => v.length !== DIMENSIONS)) {
    throw new Error(`Expected ${expected} vectors of ${DIMENSIONS} numbers from the embedding model`);
  }
  return vectors;
}
