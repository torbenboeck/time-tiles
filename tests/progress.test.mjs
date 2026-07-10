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
const MAX = eng.campaignLevelCount(false); // standard campaign length (T-072: 9)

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
  assert.equal(eng.normalizeProgress({ unlocked: 5 }, MAX).unlocked, 5); // in-range kept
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

// --- chapterStats (T-013, spec/02; T-072/DEC-097 theme-aware variable sizes) --
// Standard campaign: 6 chapters with sizes [1,2,3,1,1,1] over levels 1..9.
const CHAPTERS = eng.campaignChapters(false).length;
// [first, last, size] per standard chapter, derived from the config.
const RANGES = [[1, 1, 1], [2, 3, 2], [4, 6, 3], [7, 7, 1], [8, 8, 1], [9, 9, 1]];

test('chapterStats: fresh progress — only chapter 1 unlocked, all rings empty', () => {
  const p = eng.emptyProgress();
  for (let ch = 1; ch <= CHAPTERS; ch++) {
    const [first, last, size] = RANGES[ch - 1];
    assert.deepEqual(eng.chapterStats(p, ch, false), {
      chapter: ch, first, last, size, unlocked: ch === 1, completed: 0, stars: 0
    });
  }
});

test('chapterStats: kids campaign has one fewer chapter (no 6×6 finale)', () => {
  assert.equal(eng.campaignChapters(true).length, 5);
  // Kids chapter sizes [1,2,1,1,1] over levels 1..6.
  const kidsRanges = [[1, 1, 1], [2, 3, 2], [4, 4, 1], [5, 5, 1], [6, 6, 1]];
  const p = eng.emptyProgress();
  for (let ch = 1; ch <= 5; ch++) {
    const [first, last, size] = kidsRanges[ch - 1];
    const s = eng.chapterStats(p, ch, true);
    assert.equal(s.first, first);
    assert.equal(s.last, last);
    assert.equal(s.size, size);
  }
});

test('chapterStats: completed levels and star totals stay within their chapter', () => {
  let p = eng.emptyProgress();
  p = eng.applyWin(p, 1, 3, MAX); // chapter 1 (level 1 only)
  p = eng.applyWin(p, 2, 2, MAX); // chapter 2 (levels 2-3)
  // An out-of-order replayed win in chapter 3's range (levels 4-6) must not leak.
  p = eng.normalizeProgress({ unlocked: 6, stars: { ...p.stars, 5: 1 } }, MAX);
  const ch1 = eng.chapterStats(p, 1, false);
  assert.equal(ch1.completed, 1, 'level 1 completed in chapter 1');
  assert.equal(ch1.stars, 3);
  const ch2 = eng.chapterStats(p, 2, false);
  assert.equal(ch2.completed, 1, 'level 2 belongs to chapter 2');
  assert.equal(ch2.stars, 2);
  const ch3 = eng.chapterStats(p, 3, false);
  assert.equal(ch3.completed, 1, 'level 5 belongs to chapter 3');
  assert.equal(ch3.stars, 1);
  assert.equal(eng.chapterStats(p, 4, false).completed, 0);
});

test('chapterStats: a chapter unlocks exactly when its first level does', () => {
  const cases = [
    [1, 1],   // level 1 unlocked: chapter 2's first (2) still locked
    [2, 2],   // level 2 unlocked: chapter 2 reachable
    [7, 4],   // level 7 unlocked: chapter 4 (its first level) reachable
    [MAX, CHAPTERS] // campaign end: everything reachable
  ];
  for (const [unlocked, reachable] of cases) {
    const p = eng.normalizeProgress({ unlocked }, MAX);
    for (let ch = 1; ch <= CHAPTERS; ch++) {
      assert.equal(eng.chapterStats(p, ch, false).unlocked, ch <= reachable,
        `unlocked=${unlocked}: chapter ${ch} reachable iff ${ch} <= ${reachable}`);
    }
  }
});

test('chapterStats: a fully completed chapter fills its ring and caps its stars', () => {
  let p = eng.emptyProgress();
  for (let lvl = 2; lvl <= 3; lvl++) p = eng.applyWin(p, lvl, 3, MAX); // chapter 2, size 2
  const s = eng.chapterStats(p, 2, false);
  assert.equal(s.completed, 2);
  assert.equal(s.stars, 6);
});

test('chapterStats: rejects out-of-range chapters', () => {
  for (const ch of [0, CHAPTERS + 1, 1.5, '1', null]) {
    assert.throws(() => eng.chapterStats(eng.emptyProgress(), ch, false), /chapter/);
  }
});
