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

// --- chapterStats (T-013, spec/02 §Level unlock & progress) ------------------

const CH_SIZE = eng.CAMPAIGN_CONFIG.chapterSize;
const CHAPTERS = MAX / CH_SIZE;

test('chapterStats: fresh progress — only chapter 1 unlocked, all rings empty', () => {
  const p = eng.emptyProgress();
  for (let ch = 1; ch <= CHAPTERS; ch++) {
    const s = eng.chapterStats(p, ch);
    assert.deepEqual(s, {
      chapter: ch,
      first: (ch - 1) * CH_SIZE + 1,
      last: ch * CH_SIZE,
      size: CH_SIZE,
      unlocked: ch === 1,
      completed: 0,
      stars: 0
    });
  }
});

test('chapterStats: completed levels and star totals stay within their chapter', () => {
  let p = eng.emptyProgress();
  p = eng.applyWin(p, 1, 3, MAX);
  p = eng.applyWin(p, 2, 2, MAX);
  // An out-of-order replayed win deep in chapter 2's range must not leak back.
  p = eng.normalizeProgress({ unlocked: 15, stars: { ...p.stars, 12: 1 } }, MAX);
  const ch1 = eng.chapterStats(p, 1);
  assert.equal(ch1.completed, 2, 'levels 1+2 completed in chapter 1');
  assert.equal(ch1.stars, 5, 'chapter 1 star total is 3+2');
  const ch2 = eng.chapterStats(p, 2);
  assert.equal(ch2.completed, 1, 'level 12 belongs to chapter 2');
  assert.equal(ch2.stars, 1);
  assert.equal(eng.chapterStats(p, 3).completed, 0);
});

test('chapterStats: a chapter unlocks exactly when its first level does', () => {
  const cases = [
    [10, 1],  // level 10 unlocked: chapter 2's first (11) still locked
    [11, 2],  // level 11 unlocked: chapter 2 reachable
    [MAX, CHAPTERS] // campaign end: everything reachable
  ];
  for (const [unlocked, reachable] of cases) {
    const p = eng.normalizeProgress({ unlocked }, MAX);
    for (let ch = 1; ch <= CHAPTERS; ch++) {
      assert.equal(eng.chapterStats(p, ch).unlocked, ch <= reachable,
        `unlocked=${unlocked}: chapter ${ch} reachable iff ${ch} <= ${reachable}`);
    }
  }
});

test('chapterStats: a fully completed chapter fills its ring and caps its stars', () => {
  let p = eng.emptyProgress();
  for (let lvl = 1; lvl <= CH_SIZE; lvl++) p = eng.applyWin(p, lvl, 3, MAX);
  const s = eng.chapterStats(p, 1);
  assert.equal(s.completed, CH_SIZE);
  assert.equal(s.stars, 3 * CH_SIZE);
});

test('chapterStats: rejects out-of-range chapters', () => {
  for (const ch of [0, CHAPTERS + 1, 1.5, '1', null]) {
    assert.throws(() => eng.chapterStats(eng.emptyProgress(), ch), /chapter/);
  }
});
