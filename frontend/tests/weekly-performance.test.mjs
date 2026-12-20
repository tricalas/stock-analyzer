import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

const source = readFileSync(new URL('../src/lib/weeklyPerformance.ts', import.meta.url), 'utf8');
const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext } }).outputText;
const { summarizePicks } = await import('data:text/javascript;base64,' + Buffer.from(js).toString('base64'));

const pick = (rank, percent) => ({
  rank,
  performance: {
    returns: [
      { weeks: 1, date: '2026-09-18', status: percent == null ? 'missing' : 'ready', percent },
      { weeks: 4, date: '2026-10-09', status: 'pending', percent: null },
    ],
  },
});

test('only ranked picks with confirmed results contribute, including zero returns', () => {
  const { picks, summaries } = summarizePicks([pick(1, 10), pick(2, -4), pick(3, 0), pick(4, null), pick(null, 50)]);
  assert.equal(picks.length, 4);
  assert.deepEqual(summaries[0], {
    weeks: 1, date: '2026-09-18', count: 3, positive: 1, average: 2, pending: false,
  });
  assert.equal(summaries[1].average, null);
  assert.equal(summaries[1].pending, true);
});

test('missing data and unranked history do not produce a zero average', () => {
  const { summaries } = summarizePicks([pick(1, null), { rank: 2 }, pick(null, 10)]);
  assert.equal(summaries[0].count, 0);
  assert.equal(summaries[0].average, null);
  assert.equal(summaries[0].pending, false);
  assert.equal(summarizePicks([pick(null, 1)]).picks.length, 0);
});
