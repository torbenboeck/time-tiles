// T-004 seeded RNG + event sampler tests. The two hard invariants under test
// (CLAUDE.md): determinism — same seed ⇒ same board, always — and the spec/03
// sampling contract: strictly distinct years, temporal-proximity tiers from
// spec/02 with ×0.75 stepwise relaxation, T5 clustering, soft avoid-recent.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extractEngine, EVENTS_DIR } from './helpers.mjs';
import { loadCatalog } from '../scripts/lib/catalog.mjs';

const {
  hashSeed, createRng, rngInt, seededShuffle,
  PROXIMITY_TIERS, tierConstraints, sampleEvents
} = extractEngine();

// Sampler only reads id/year/sub, so synthetic pools stay minimal.
function poolFromYears(years, prefix = 'world') {
  return years.map((year, i) => ({
    id: `${prefix}-${String(i + 1).padStart(3, '0')}`,
    year,
    sub: null
  }));
}

function sortedYears(result) {
  return result.events.map((e) => e.year);
}

function minAdjacentGap(result) {
  const ys = sortedYears(result);
  let min = Infinity;
  for (let i = 1; i < ys.length; i++) min = Math.min(min, ys[i] - ys[i - 1]);
  return min;
}

// --- seeded RNG -----------------------------------------------------------------

test('hashSeed is deterministic, 32-bit, and locale-sensitive (daily seeds)', () => {
  // Pinned forever: a silent algorithm change would reshuffle every shipped board.
  assert.equal(hashSeed('bhq'), 1294133077);
  assert.equal(hashSeed('bhq'), hashSeed('bhq'));
  // spec/04: the daily seed includes the locale, so locales get different boards.
  assert.notEqual(hashSeed('bhq-daily2026-06-11da-DK'), hashSeed('bhq-daily2026-06-11en-US'));
  for (const s of ['', 'a', 'bhq-daily2026-06-11de-DE']) {
    const h = hashSeed(s);
    assert.ok(Number.isInteger(h) && h >= 0 && h <= 0xFFFFFFFF, `uint32 for "${s}"`);
  }
});

test('createRng: same seed same sequence, different seed different, values in [0,1)', () => {
  // Pinned forever (see hashSeed note).
  assert.equal(createRng(1)(), 0.6270739405881613);

  const a = createRng(42);
  const b = createRng(42);
  const c = createRng(43);
  const seqA = [];
  const seqC = [];
  for (let i = 0; i < 1000; i++) {
    const v = a();
    seqA.push(v);
    seqC.push(c());
    assert.ok(v >= 0 && v < 1, 'value in [0,1)');
  }
  assert.deepEqual(seqA, Array.from({ length: 1000 }, () => b()));
  assert.notDeepEqual(seqA, seqC);
});

test('rngInt stays in [0, n) across the stream', () => {
  const rng = createRng(7);
  for (let i = 0; i < 1000; i++) {
    const v = rngInt(rng, 6);
    assert.ok(Number.isInteger(v) && v >= 0 && v < 6);
  }
});

test('seededShuffle: deterministic permutation, input not mutated, seeds differ', () => {
  const input = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
  const frozen = input.slice();
  const a = seededShuffle(input, createRng(hashSeed('shuffle-a')));
  const b = seededShuffle(input, createRng(hashSeed('shuffle-b')));
  assert.deepEqual(input, frozen, 'input array must not be mutated');
  assert.deepEqual(a, [0, 2, 4, 7, 8, 9, 1, 3, 5, 6]); // pinned
  assert.deepEqual([...a].sort((x, y) => x - y), frozen, 'is a permutation');
  assert.notDeepEqual(a, b);
  assert.deepEqual(seededShuffle(input, createRng(hashSeed('shuffle-a'))), a, 'repeatable');
});

// --- proximity tiers (spec/02 defaults) -------------------------------------------

test('PROXIMITY_TIERS pins the spec/02 defaults', () => {
  assert.equal(PROXIMITY_TIERS.T1.minGap, 150);
  assert.equal(PROXIMITY_TIERS.T1.kids.minGap, 500);
  assert.equal(PROXIMITY_TIERS.T2.minGap, 60);
  assert.equal(PROXIMITY_TIERS.T3.minGap, 25);
  assert.equal(PROXIMITY_TIERS.T4.minGap, 10);
  assert.equal(PROXIMITY_TIERS.T5.minGap, 3);
  assert.equal(PROXIMITY_TIERS.T5.closeWindow, 25);
  assert.equal(PROXIMITY_TIERS.T5.closeFraction, 0.30);
});

test('tierConstraints resolves standard and kids variants', () => {
  assert.deepEqual(tierConstraints('T1'),
    { minGap: 150, closeWindow: 0, closeFraction: 0, crossEraOk: false });
  assert.deepEqual(tierConstraints('T1', true),
    { minGap: 500, closeWindow: 0, closeFraction: 0, crossEraOk: true });
  // Tiers without a kids override fall back to the standard gap.
  assert.deepEqual(tierConstraints('T4', true),
    { minGap: 10, closeWindow: 0, closeFraction: 0, crossEraOk: false });
  assert.deepEqual(tierConstraints('T5'),
    { minGap: 3, closeWindow: 25, closeFraction: 0.30, crossEraOk: false });
  assert.throws(() => tierConstraints('T9'), /unknown tier/);
});

// --- sampler: determinism ----------------------------------------------------------

test('sampleEvents is deterministic per seed and varies across seeds', () => {
  const pool = poolFromYears(Array.from({ length: 40 }, (_, i) => i * 37 - 500));
  const ids = (seed) =>
    sampleEvents(pool, 8, createRng(seed), { minGap: 60 }).events.map((e) => e.id);

  const outcomes = new Set();
  for (let seed = 1; seed <= 20; seed++) {
    const first = ids(seed);
    assert.deepEqual(ids(seed), first, `seed ${seed} repeatable`);
    outcomes.add(first.join(','));
  }
  assert.ok(outcomes.size > 1, 'different seeds produce different samples');
});

// --- sampler: distinct years (hard invariant, never relaxed) ------------------------

test('sampled years are strictly distinct even when the pool has duplicates', () => {
  const pool = poolFromYears([100, 100, 200, 200, 300, 300, 400, 400, 500, 500]);
  for (let seed = 1; seed <= 50; seed++) {
    const r = sampleEvents(pool, 5, createRng(seed), { minGap: 1 });
    const ys = sortedYears(r);
    assert.equal(r.events.length, 5);
    assert.equal(new Set(ys).size, 5, `seed ${seed}: years must be distinct`);
  }
});

test('throws when the pool cannot field enough distinct years (content bug)', () => {
  const pool = poolFromYears([1, 1, 2, 2, 3, 3]);
  assert.throws(() => sampleEvents(pool, 4, createRng(1)), /distinct years/);
});

// --- sampler: tier gap + stepwise relaxation ---------------------------------------

test('a satisfiable tier gap is honored without relaxation', () => {
  const pool = poolFromYears(Array.from({ length: 20 }, (_, i) => i * 200));
  for (let seed = 1; seed <= 25; seed++) {
    const r = sampleEvents(pool, 8, createRng(seed), { minGap: 150 });
    assert.equal(r.events.length, 8);
    assert.equal(r.gapUsed, 150, `seed ${seed}: no relaxation needed`);
    assert.equal(r.relaxSteps, 0);
    assert.ok(minAdjacentGap(r) >= 150, `seed ${seed}: all gaps >= 150`);
  }
});

test('an unsatisfiable gap relaxes stepwise by ×0.75 until it fits', () => {
  // 10 events 100 years apart; taking all 10 forces gaps of exactly 100, so
  // minGap 150 fails, 112.5 fails, 84.375 succeeds: exactly two relax steps.
  const pool = poolFromYears(Array.from({ length: 10 }, (_, i) => i * 100));
  for (let seed = 1; seed <= 25; seed++) {
    const r = sampleEvents(pool, 10, createRng(seed), { minGap: 150 });
    assert.equal(r.events.length, 10);
    assert.equal(r.relaxSteps, 2, `seed ${seed}`);
    assert.equal(r.gapUsed, 150 * 0.75 * 0.75);
  }
});

test('relaxation floors at gap 1 (just-distinct) and still fills the board', () => {
  const pool = poolFromYears([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  const r = sampleEvents(pool, 10, createRng(3), { minGap: 150 });
  assert.equal(r.events.length, 10);
  assert.equal(r.gapUsed, 1);
  assert.deepEqual(sortedYears(r), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
});

// --- sampler: T5 clustering ---------------------------------------------------------

test('T5 reaches ≥30% adjacent pairs within 25 years on a clustered pool', () => {
  // 10 clusters of 5 events: within-cluster spacing 5 (≥ minGap 3, width 20 ≤
  // closeWindow 25), cluster centers 500 years apart.
  const years = [];
  for (let c = 0; c < 10; c++) {
    for (let m = 0; m < 5; m++) years.push(c * 500 + m * 5);
  }
  const pool = poolFromYears(years);
  const t5 = tierConstraints('T5');
  for (let seed = 1; seed <= 20; seed++) {
    const r = sampleEvents(pool, 24, createRng(seed), t5);
    assert.equal(r.events.length, 24);
    assert.equal(new Set(sortedYears(r)).size, 24);
    assert.ok(minAdjacentGap(r) >= 3, `seed ${seed}: minGap 3 holds`);
    assert.ok(r.closeAdjacentFraction >= 0.30,
      `seed ${seed}: clustering target, got ${r.closeAdjacentFraction}`);
  }
});

// --- sampler: soft avoid-recent (spec/03 rule 4) -------------------------------------

test('avoidIds is soft: skipped when alternatives exist, used when required', () => {
  const pool = poolFromYears(Array.from({ length: 20 }, (_, i) => i * 1000));
  const avoidSome = pool.slice(0, 8).map((e) => e.id);   // 12 fresh remain
  const avoidMost = pool.slice(0, 15).map((e) => e.id);  // only 5 fresh remain

  for (let seed = 1; seed <= 25; seed++) {
    const a = sampleEvents(pool, 10, createRng(seed), { minGap: 150, avoidIds: avoidSome });
    assert.equal(a.events.filter((e) => avoidSome.includes(e.id)).length, 0,
      `seed ${seed}: enough fresh cards, avoided ones must not appear`);

    const b = sampleEvents(pool, 10, createRng(seed), { minGap: 150, avoidIds: avoidMost });
    assert.equal(b.events.length, 10,
      `seed ${seed}: soft constraint must not shrink the board`);
    assert.equal(b.events.filter((e) => avoidMost.includes(e.id)).length, 5,
      `seed ${seed}: exactly the 5 missing slots fall back to avoided cards`);
  }
});

// --- sampler: kids cross-era alternative (spec/02 T1, DEC-009) ----------------------

test('crossEraOk lets close-year pairs through when their eras differ', () => {
  const pool = [
    { id: 'kids-001', year: 0, sub: 'ancient' },
    { id: 'kids-002', year: 300, sub: 'exploration' }, // 300 < 500, but cross-era
    { id: 'kids-003', year: 5000, sub: 'modern' },
    { id: 'kids-004', year: 9000, sub: 'machines' }
  ];
  const withCross = sampleEvents(pool, 4, createRng(1), { minGap: 500, crossEraOk: true });
  assert.equal(withCross.relaxSteps, 0, 'cross-era pair needs no relaxation');
  assert.equal(withCross.events.length, 4);

  const without = sampleEvents(pool, 4, createRng(1), { minGap: 500 });
  assert.ok(without.relaxSteps > 0, 'same-era reading must relax instead');
  assert.equal(without.events.length, 4);
});

test('crossEraOk never bypasses the distinct-years rule', () => {
  const pool = [
    { id: 'kids-001', year: 1969, sub: 'modern' },
    { id: 'kids-002', year: 1969, sub: 'machines' },
    { id: 'kids-003', year: 100, sub: 'ancient' },
    { id: 'kids-004', year: 1200, sub: 'exploration' }
  ];
  assert.throws(() => sampleEvents(pool, 4, createRng(1), { minGap: 1, crossEraOk: true }),
    /distinct years/);
});

// --- sampler against the real catalog ------------------------------------------------

const catalog = loadCatalog(EVENTS_DIR);

test('real catalog: world pool fills a 5×5 board at T3 across 50 seeds', () => {
  const pool = catalog.byCategory.world;
  const t3 = tierConstraints('T3');
  for (let seed = 1; seed <= 50; seed++) {
    const r = sampleEvents(pool, 24, createRng(seed), t3);
    assert.equal(r.events.length, 24);
    assert.equal(new Set(sortedYears(r)).size, 24, `seed ${seed}: distinct years`);
    for (const e of r.events) assert.match(e.id, /^world-/, 'pool isolation');
    const again = sampleEvents(pool, 24, createRng(seed), t3);
    assert.deepEqual(again.events.map((e) => e.id), r.events.map((e) => e.id),
      `seed ${seed}: deterministic`);
  }
});

test('real catalog: kids pool fills its 4×4 cap at kids-T1 (500y or cross-era)', () => {
  const pool = catalog.byCategory.kids;
  const t1k = tierConstraints('T1', true);
  for (let seed = 1; seed <= 50; seed++) {
    const r = sampleEvents(pool, 15, createRng(seed), t1k);
    assert.equal(r.events.length, 15);
    assert.equal(new Set(sortedYears(r)).size, 15);
    for (const e of r.events) assert.match(e.id, /^kids-/, 'kids-pool isolation');
  }
});

test('real catalog: mixed standard pool fills a 6×6 board at T5, no kids leakage', () => {
  const pool = [
    ...catalog.byCategory.world,
    ...catalog.byCategory.science,
    ...catalog.byCategory.art,
    ...catalog.byCategory['national-en']
  ];
  const t5 = tierConstraints('T5');
  for (let seed = 1; seed <= 50; seed++) {
    const r = sampleEvents(pool, 35, createRng(seed), t5);
    assert.equal(r.events.length, 35);
    assert.equal(new Set(sortedYears(r)).size, 35, `seed ${seed}: distinct years`);
    assert.ok(minAdjacentGap(r) >= 1);
    for (const e of r.events) assert.doesNotMatch(e.id, /^kids-/, 'no kids cards in Standard');
  }
});
