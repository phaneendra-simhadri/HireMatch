/* Runs the real Google SDK against a local stand-in, to check what is sent and how replies are read. */
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { GoogleGenAI } from '@google/genai';
import { DIMENSIONS, geminiEmbedder } from '../src/embeddings.ts';
import { geminiWriter } from '../src/explain.ts';

const requests: { url: string; body: any }[] = [];
let vectorsPerText = 1;
let client: GoogleGenAI;

const server = createServer(async (req, res) => {
  let text = '';
  for await (const chunk of req) text += chunk;
  const body = JSON.parse(text);
  requests.push({ url: req.url!, body });
  res.setHeader('content-type', 'application/json');
  if (req.url!.includes('mbed')) {
    const count = (body.requests?.length ?? 1) * vectorsPerText;
    res.end(JSON.stringify({ embeddings: Array.from({ length: count }, () => ({ values: new Array(DIMENSIONS).fill(0.5) })) }));
  } else {
    res.end(JSON.stringify({ id: 'x', status: 'completed', steps: [{ type: 'model_output', content: [{ type: 'text', text: '{"points":[]}' }] }] }));
  }
});
before(async () => {
  await new Promise<void>((resolve) => server.listen(0, resolve));
  client = new GoogleGenAI({ apiKey: 'test', httpOptions: { baseUrl: `http://localhost:${(server.address() as AddressInfo).port}` } });
});
after(() => { server.closeAllConnections(); server.close(); });

test('each text gets its own vector, with the prefix for its role', async () => {
  const embedder = geminiEmbedder(client);
  assert.equal((await embedder.embed(['one', 'two'], 'query')).length, 2);
  await embedder.embed(['three'], 'document');
  const sent = requests.map((r) => r.body.requests.map((q: any) => q.content.parts[0].text));
  assert.deepEqual(sent, [['task: search result | query: one', 'task: search result | query: two'], ['title: none | text: three']]);
});

test('a reply with the wrong number of vectors is an error, not a silent mismatch', async () => {
  vectorsPerText = 2;
  await assert.rejects(geminiEmbedder(client).embed(['one'], 'query'), /Expected 1 vectors/);
});

test('the writer asks for JSON and reads it back', async () => {
  requests.length = 0;
  assert.deepEqual(await geminiWriter(client)('rules', 'input'), { points: [] });
  const { url, body } = requests[0]!;
  assert.match(url, /interactions/);
  assert.equal(body.system_instruction, 'rules');
  assert.equal(body.response_format.mime_type, 'application/json');
  assert.ok(body.response_format.schema.properties.points);
});
