#!/usr/bin/env bash
# Checks a running stack from the outside, through the web app: matching by meaning, evidence, and adding data.
set -euo pipefail
base="${1:-http://localhost:3000}"

curl -fsS "$base" | grep -q 'DevOps Engineer' || { echo 'The page did not list the sample jobs'; exit 1; }

node --input-type=module - "$base/api" <<'JS'
import assert from 'node:assert/strict';
const base = process.argv[2];
const call = async (path, body) => {
  const response = await fetch(base + path, body && { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  assert.ok(response.ok, `${path} answered ${response.status}`);
  return response.json();
};
const devops = (await call('/jobs')).find((job) => job.title === 'DevOps Engineer');
const [best] = await call(`/jobs/${devops.id}/matches`);
assert.equal(best.candidate.name, 'Ritika Sharma');
const { points } = await call(`/jobs/${devops.id}/candidates/${best.candidate.id}/explanation`, {});
assert.match(points[0].evidence[0].fact, /k8s/);
const added = await call('/candidates', { name: 'Test Person', headline: 'Astronomer', location: 'Pune', years: 4, facts: ['Studies distant galaxies with radio telescopes'] });
const job = await call('/jobs', { title: 'Space researcher', company: 'Test', location: 'Pune', remote: false, minYears: 1, description: 'Observe the sky', requirements: ['Researches stars and planets'] });
assert.equal((await call(`/jobs/${job.id}/matches?eligible=true`))[0].candidate.id, added.id);
console.log('Smoke test passed');
JS
