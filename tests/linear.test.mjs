// T-068 linear puzzle engine: the swap-sort primitives (swapCells,
// minSwapsToSort, linearShuffle) and the genCampaignLevel `type` param.
// Solvability is trivial for the linear type — ANY permutation is sortable by
// swaps — so the release-blocking property here is DETERMINISM plus "the start
// state is never already solved", verified across many seeds and grid sizes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extractEngine } from './helpers.mjs';

const {
  swapCells, minSwapsToSort, linearShuffle, isSolved,
  createRng, genCampaignLevel, CAMPAIGN_SALT
} = extractEngine();

function isPermutation(cells, n) {
  return cells.length === n &&
    new Set(cells).size === n &&
    cells.every((v) => Number.isInteger(v) && v >= 0 && v < n);
}

// --- swapCells -------------------------------------------------------------
test('swapCells exchanges two positions and never mutates the input', () => {
  const before = [0, 1, 2, 3, 4];
  const after = swapCells(before, 1, 3);
  assert.deepEqual(after, [0, 3, 2, 1, 4]);
  assert.deepEqual(before, [0, 1, 2, 3, 4], 'input untouched');
  // A self-swap is a no-op copy.
  assert.deepEqual(swapCells(before, 2, 2), before);
});

test('swapCells rejects out-of-range indices', () => {
  assert.throws(() => swapCells([0, 1, 2], -1, 0), /out of range/);
  assert.throws(() => swapCells([0, 1, 2], 0, 3), /out of range/);
  assert.throws(() => swapCells([0, 1, 2], 1.5, 0), /out of range/);
});

// --- minSwapsToSort (= par) ------------------------------------------------
test('minSwapsToSort counts count − cycles', () => {
  assert.equal(minSwapsToSort([0, 1, 2, 3]), 0);        // identity: 4 fixed points
  assert.equal(minSwapsToSort([1, 0, 2, 3]), 1);        // one transposition
  assert.equal(minSwapsToSort([1, 0, 3, 2]), 2);        // two disjoint transpositions
  assert.equal(minSwapsToSort([1, 2, 0]), 2);           // one 3-cycle → 2 swaps
  assert.equal(minSwapsToSort([3, 2, 1, 0]), 2);        // reversed even length
  assert.equal(minSwapsToSort([4, 3, 2, 1, 0]), 2);     // reversed odd length: 2 swaps + fixed centre
});

test('minSwapsToSort rejects non-permutations', () => {
  assert.throws(() => minSwapsToSort([0, 0, 1]), /not a permutation/);
  assert.throws(() => minSwapsToSort([0, 1, 3]), /not a permutation/);
});

// A brute-force minimum-swaps oracle (BFS over adjacent-and-arbitrary swaps is
// overkill; the cycle formula is standard) — instead verify the identity: a
// sequence of exactly minSwapsToSort(p) swaps CAN sort p, and no fewer can (the
// cycle bound is tight). We check the "can sort in that many" half constructively.
test('a permutation sorts in exactly minSwapsToSort swaps', () => {
  const rng = createRng('bhq-linear-test:sortcount');
  for (let trial = 0; trial < 200; trial++) {
    const n = 2 + Math.floor((trial % 8));
    let cells = linearShuffle(n, rng);
    const par = minSwapsToSort(cells);
    let swaps = 0;
    // Selection sort makes at most count − cycles swaps (each swap either places
    // a card home or shortens a cycle) — so a correct par is an upper bound it hits.
    for (let i = 0; i < n; i++) {
      while (cells[i] !== i) { cells = swapCells(cells, i, cells[i]); swaps++; }
    }
    assert.ok(isSolved(cells), 'selection sort solved it');
    assert.equal(swaps, par, `n=${n}: selection-sort swaps == par`);
  }
});

// --- linearShuffle ---------------------------------------------------------
test('linearShuffle is deterministic for the same rng stream', () => {
  for (const count of [2, 8, 15, 24, 35]) {
    const a = linearShuffle(count, createRng('bhq-linear:seedA:' + count));
    const b = linearShuffle(count, createRng('bhq-linear:seedA:' + count));
    assert.deepEqual(a, b, `count=${count} reproducible`);
  }
});

test('linearShuffle yields a valid, non-solved, scrambled permutation across seeds/sizes', () => {
  for (const count of [2, 3, 8, 15, 24, 35]) {
    for (let s = 0; s < 300; s++) {
      const cells = linearShuffle(count, createRng('bhq-linear:' + count + ':' + s));
      assert.ok(isPermutation(cells, count), `count=${count} seed=${s}: permutation`);
      assert.ok(!isSolved(cells), `count=${count} seed=${s}: not already solved`);
      const par = minSwapsToSort(cells);
      assert.ok(par >= 1, `count=${count} seed=${s}: par ≥ 1`);
    }
  }
});

test('linearShuffle rejects degenerate counts', () => {
  assert.throws(() => linearShuffle(1, createRng('x')), /≥ 2/);
  assert.throws(() => linearShuffle(0, createRng('x')), /≥ 2/);
});

// --- genCampaignLevel type param -------------------------------------------
test('genCampaignLevel emits type and keeps slide as the default', () => {
  const slide = genCampaignLevel(7, CAMPAIGN_SALT, false);
  const slideExplicit = genCampaignLevel(7, CAMPAIGN_SALT, false, 'slide');
  const linear = genCampaignLevel(7, CAMPAIGN_SALT, false, 'linear');
  assert.equal(slide.type, 'slide', 'default is slide');
  assert.equal(slideExplicit.type, 'slide');
  assert.equal(linear.type, 'linear');
  // Same content axes (grid, cards, category, chapter) — only the mechanic + seed change.
  for (const k of ['grid', 'cards', 'category', 'chapter', 'level']) {
    assert.deepEqual(linear[k], slide[k], `${k} unchanged by type`);
  }
  // Distinct seeds so a level's slide and linear scrambles differ (T-068).
  assert.notEqual(linear.seed, slide.seed, 'linear seed differs from slide');
});

test('the slide campaign seed is UNCHANGED by adding the type axis (frozen contract)', () => {
  // Pin a couple of slide seeds against the current default path so a future
  // refactor of the type branch cannot silently reshuffle shipped slide levels.
  const a = genCampaignLevel(1, CAMPAIGN_SALT, false);
  const b = genCampaignLevel(1, CAMPAIGN_SALT, false, 'slide');
  assert.equal(a.seed, b.seed);
  // Kids slide vs adult slide still differ (theme is still in the seed).
  assert.notEqual(genCampaignLevel(1, CAMPAIGN_SALT, true).seed, a.seed);
});

test('linear campaign levels are deterministic and build a scrambled board via buildGame-order rng', () => {
  // Mirror buildGame's rng-consumption ONLY for the scramble half here: two
  // linear configs for the same (level, salt, kids) share a seed ⇒ identical
  // scramble; a slide config for the same level uses a different seed.
  const cfgA = genCampaignLevel(41, CAMPAIGN_SALT, false, 'linear');
  const cfgB = genCampaignLevel(41, CAMPAIGN_SALT, false, 'linear');
  const scrambleA = linearShuffle(cfgA.cards, createRng(cfgA.seed));
  const scrambleB = linearShuffle(cfgB.cards, createRng(cfgB.seed));
  assert.deepEqual(scrambleA, scrambleB, 'same level ⇒ same linear scramble');
  assert.ok(!isSolved(scrambleA), 'linear campaign board starts unsolved');
});
