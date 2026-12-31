// The server's scoring rules must stay identical to the ones the page shows.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import * as rules from '../api/_lib/rules.js';
import { computeScore } from '../api/_lib/score.js';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const ctx = { window: {} };
vm.runInNewContext([...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]).find(s => s.includes('window.D')), ctx);

test('rules match the page', () => {
  for (const k of ['LV', 'criteria', 'actions', 'questions']) assert.equal(JSON.stringify(rules[k]), JSON.stringify(ctx.window.D[k]), k);
});

test('sample partners and courses match the page', () => {
  const { investors, smes, courses } = ctx.window.D;
  assert.deepEqual(rules.partners, Object.fromEntries([...investors, ...smes].map(p => [p.id, !!(p.likes || p.live)])));
  assert.deepEqual(rules.courses, Object.fromEntries(courses.map(c => [c.id, [c.les, c.done]])));
});

test('demo path scores and caps', () => {
  const path = [[], ['data'], ['data', 'visit'], ['data', 'visit', 'course'], ['data', 'visit', 'course', 'reviews'], ['data', 'visit', 'course', 'reviews', 'forum']];
  assert.deepEqual(path.map(p => computeScore(p).live), [65, 69, 78, 82, 84, 86]);
  assert.equal(computeScore(['data']).cap, 'visit');
});
