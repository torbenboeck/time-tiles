// T-012 unit tests: the campaign-progress schema (spec/01 §Persistence,
// spec/02 §Level unlock & progress). Pure engine helpers — the UI only
// marshals these through localStorage, so everything testable lives here:
// linear unlock, best-stars-kept, campaign-end cap, purity, and the
// normalizer's corrupt-storage tolerance (junk must degrade to a fresh
// start, never crash the boot).
import test from 'node:test';
import assert from 'node:assert/strict';
import { extractEngine } from './helpers.mjs';

const eng = extractEngine();
const MAX = eng.CAMPAIGN_CONFIG.levels;

test('emptyProgress: level 1 unlocked, no stars', () => {
  assert.deepEqual(eng.emptyProgress(), { unlocked: 1, stars: {} });
});

test('applyWin: finishing level N unlocks N+1 and records the stars', () => {
  const p = eng.applyWin(eng.emptyProgress(), 1, 3, MAX);
  assert.equal(p.unlocked, 2);
  assert.deepEqual(p.stars, { 1: 3 });
});

test('applyWin: replaying keeps the BEST star rating', () => {
  let p = eng.applyWin(eng.emptyProgress(), 1, 3, MAX);
  p = eng.applyWin(p, 1, 1, MAX);
  assert.equal(p.stars[1], 3, 'a worse replay must not lower the rating');
  p = eng.applyWin(p, 2, 1, MAX);
  p = eng.applyWin(p, 2, 2, MAX);
  assert.equal(p.stars[2], 2, 'a better replay raises the rating');
});

test('applyWin: replaying an old level never lowers unlocked', () => {
  let p = eng.applyWin(eng.emptyProgress(), 1, 1, MAX);
  p = eng.applyWin(p, 2, 1, MAX);
  assert.equal(p.unlocked, 3);
  p = eng.applyWin(p, 1, 2, MAX); // replay level 1 (e.g. via restart/level select)
  assert.equal(p.unlocked, 3, 'unlocked is monotonic');
});

test('applyWin: unlocked caps at the campaign end', () => {
  const p = eng.applyWin(eng.emptyProgress(), MAX, 2, MAX);
  assert.equal(p.unlocked, MAX, 'no level beyond the last one');
  assert.equal(p.stars[MAX], 2);
});

test('applyWin: pure — the input object is never mutated', () => {
  const before = eng.applyWin(eng.emptyProgress(), 1, 2, MAX);
  const snapshot = JSON.parse(JSON.stringify(before));
  eng.applyWin(before, 2, 3, MAX);
  assert.deepEqual(before, snapshot);
});

test('applyWin: rejects out-of-range levels and stars', () => {
  for (const lvl of [0, MAX + 1, 1.5, '1', null]) {
    assert.throws(() => eng.applyWin(eng.emptyProgress(), lvl, 1, MAX), /levelNo/);
  }
  for (const s of [0, 4, 2.5, '3', null]) {
    assert.throws(() => eng.applyWin(eng.emptyProgress(), 1, s, MAX), /stars/);
  }
});

test('normalizeProgress: junk input degrades to a fresh start', () => {
  for (const raw of [null, undefined, 42, 'progress', [], { unlocked: 'five' }]) {
    assert.deepEqual(eng.normalizeProgress(raw, MAX), eng.emptyProgress());
  }
});

test('normalizeProgress: clamps unlocked into 1..maxLevels', () => {
  assert.equal(eng.normalizeProgress({ unlocked: -3 }, MAX).unlocked, 1);
  assert.equal(eng.normalizeProgress({ unlocked: 9999 }, MAX).unlocked, MAX);
  assert.equal(eng.normalizeProgress({ unlocked: 41 }, MAX).unlocked, 41);
});

test('normalizeProgress: drops invalid star entries, keeps valid ones', () => {
  const p = eng.normalizeProgress({
    unlocked: 3,
    stars: { 1: 3, 2: 0, 7: 5, x: 2, 1.5: 1, '-1': 3, [MAX + 1]: 2, 4: '3' }
  }, MAX);
  assert.deepEqual(p.stars, { 1: 3 });
});

test('normalizeProgress: a saved progress object round-trips JSON unchanged', () => {
  let p = eng.applyWin(eng.emptyProgress(), 1, 3, MAX);
  p = eng.applyWin(p, 2, 1, MAX);
  assert.deepEqual(eng.normalizeProgress(JSON.parse(JSON.stringify(p)), MAX), p);
});
