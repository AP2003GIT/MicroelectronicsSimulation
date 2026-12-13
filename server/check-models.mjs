import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const [address = 'http://127.0.0.1:8080'] = process.argv.slice(2);
const cases = JSON.parse(await readFile(new URL('../src/model-checks.json', import.meta.url), 'utf8'));
for (const [model, { inputs, metric, expected, tolerance }] of Object.entries(cases)) {
  const url = new URL('/api/simulations/' + model, address);
  url.search = new URLSearchParams(inputs);
  const response = await fetch(url);
  assert(response.ok, model + ' ' + await response.clone().text());
  const { metrics } = await response.json();
  const actual = metrics[metric];
  assert(Math.abs(actual - expected) <= tolerance, `${model} ${metric}: expected ${expected} ± ${tolerance}, got ${actual}`);
}
console.log(`Verified ${Object.keys(cases).length} model reference cases.`);
