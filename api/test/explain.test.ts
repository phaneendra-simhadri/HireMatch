import assert from 'node:assert/strict';
import { test } from 'node:test';
import { explain, guard, type RequirementEvidence } from '../src/explain.ts';

const items: RequirementEvidence[] = [
  { requirement: '5 years of Java', facts: [{ id: 1, text: 'Built order APIs in Java for 3 years' }, { id: 2, text: 'Plays chess' }] },
  { requirement: 'Knows Kafka', facts: [{ id: 2, text: 'Plays chess' }] },
];
const point = (changes: object = {}) => ({
  requirement: 1, verdict: 'partial' as const, summary: 'Has 3 years of Java.', evidence: [{ id: 1, quote: 'in Java for 3 years' }], ...changes,
});
const missing = { requirement: 2, verdict: 'not_shown' as const, summary: 'Kafka is not mentioned.', evidence: [] };

test('keeps a statement whose quote is really in the profile', () => {
  const result = guard({ points: [point({ evidence: [{ id: 1, quote: 'IN  java for 3 years' }] }), missing] }, items);
  assert.equal(result.removed, 0);
  assert.equal(result.points[0]!.verdict, 'partial');
  assert.equal(result.points[1]!.verdict, 'not_shown');
});

for (const [name, changes] of Object.entries({
  'a quote that is not in the profile': { evidence: [{ id: 1, quote: 'ten years of Java' }] },
  'a line that was never retrieved': { evidence: [{ id: 99, quote: 'in Java for 3 years' }] },
  'a real quote pinned to the wrong line': { evidence: [{ id: 2, quote: 'in Java for 3 years' }] },
  'no evidence at all': { evidence: [] },
  'one good and one invented quote': { evidence: [{ id: 1, quote: 'in Java for 3 years' }, { id: 1, quote: 'led a team' }] },
  'a number the evidence does not contain': { summary: 'Has 5 years of Java.' },
  'an empty quote': { evidence: [{ id: 1, quote: ' ' }] },
})) {
  test(`removes a statement with ${name}`, () => {
    const result = guard({ points: [point(changes), missing] }, items);
    assert.equal(result.removed, 1);
    assert.deepEqual(result.points[0], {
      requirement: '5 years of Java', verdict: 'closest', summary: null,
      evidence: [{ fact: items[0]!.facts[0]!.text, quote: items[0]!.facts[0]!.text }],
    });
  });
}

test('a requirement the model skipped shows the closest line', () => {
  assert.equal(guard({ points: [point()] }, items).points[1]!.verdict, 'closest');
});

test('falls back to profile lines if the model fails or returns the wrong shape', async (t) => {
  t.mock.method(console, 'error', () => {});
  for (const writer of [async () => { throw new Error('timeout'); }, async () => ({ points: 'none' })]) {
    const result = await explain(items, writer);
    assert.equal(result.source, 'extract');
    assert.equal(result.points.length, 2);
  }
});
