// T-007 campaign level config tests. The acceptance levels (L1, L4, L11, L26,
// L51, L81, L110) pin every knob spec/02 defines — grid bands, chapter
// categories, proximity tiers, year visibility, shuffle depth, help parameters —
// and the determinism invariant (CLAUDE.md): a campaign level is a pure function
// of (levelNo, salt), so the pinned values are frozen contracts. T-045 prepended
// the "Dawn of Time" deep-time chapter (Ch1, nature), growing the campaign to 11
// chapters / 110 levels and shifting the grid bands +10.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extractEngine, EVENTS_DIR } from './helpers.mjs';
import { loadCatalog } from '../scripts/lib/catalog.mjs';

const {
  CAMPAIGN_SALT, CAMPAIGN_CONFIG, genCampaignLevel, levelPool,
  createRng, sampleEvents, shuffleBoard, isSolvable
} = extractEngine();

// --- frozen contracts ---------------------------------------------------------

test('CAMPAIGN_SALT is pinned (changing it reshuffles every shipped level)', () => {
  assert.equal(CAMPAIGN_SALT, 'bhq-v1');
});

test('genCampaignLevel is deterministic per (levelNo, salt, theme)', () => {
  for (const level of [1, 4, 11, 26, 51, 81, 110]) {
    assert.deepEqual(
      genCampaignLevel(level, CAMPAIGN_SALT),
      genCampaignLevel(level, CAMPAIGN_SALT),
      `L${level} standard repeatable`);
    assert.deepEqual(
      genCampaignLevel(level, CAMPAIGN_SALT, true),
      genCampaignLevel(level, CAMPAIGN_SALT, true),
      `L${level} kids repeatable`);
  }
  // Salt and theme are part of the seed contract.
  assert.notEqual(
    genCampaignLevel(7, CAMPAIGN_SALT).seed,
    genCampaignLevel(7, 'other-salt').seed);
  assert.notEqual(
    genCampaignLevel(7, CAMPAIGN_SALT).seed,
    genCampaignLevel(7, CAMPAIGN_SALT, true).seed);
});

test('rejects out-of-range levels and bad salts', () => {
  for (const bad of [0, 111, 1.5, -3, NaN, '5']) {
    assert.throws(() => genCampaignLevel(bad, CAMPAIGN_SALT), /levelNo/, `level ${bad}`);
  }
  for (const bad of ['', null, undefined, 42]) {
    assert.throws(() => genCampaignLevel(1, bad), /salt/, `salt ${bad}`);
  }
});

// --- the seven acceptance levels (task T-007 / T-045) --------------------------
// Shuffle k is linear over 110 levels: k = 3 + 7·(level−1)/109.

test('L1: 3×3 tutorial, Dawn of Time (nature), T1, years visible, far-apart, k=3', () => {
  const c = genCampaignLevel(1, CAMPAIGN_SALT);
  assert.equal(c.chapter, 1);
  assert.equal(c.grid, 3);
  assert.equal(c.cards, 8);
  assert.equal(c.category, 'nature');
  assert.equal(c.tier, 'T1');
  assert.equal(c.tutorial, true);
  assert.equal(c.yearsVisible, true);
  // Tutorial easy-sampling override: T1's 150 raised to 500 (DEC-014).
  assert.equal(c.sample.minGap, 500);
  assert.equal(c.shuffle.k, 3);
  assert.equal(c.shuffle.steps, 27); // round(3·9)
  assert.deepEqual(c.help,
    { required: 5, quizMinGap: 300, resetOnWrong: true, revealMs: 5000 });
});

test('L4: first post-tutorial level — still Dawn of Time, years hidden, plain T1 gap', () => {
  const c = genCampaignLevel(4, CAMPAIGN_SALT);
  assert.equal(c.chapter, 1);
  assert.equal(c.grid, 3);
  assert.equal(c.category, 'nature');
  assert.equal(c.tutorial, false);
  assert.equal(c.yearsVisible, false);
  assert.equal(c.sample.minGap, 150); // no tutorial override from L4 on
  assert.equal(c.shuffle.steps, 29);  // round((3 + 7·3/109)·9)
});

test('L11: chapter 2 world, still 3×3 band, T1', () => {
  const c = genCampaignLevel(11, CAMPAIGN_SALT);
  assert.equal(c.chapter, 2);
  assert.equal(c.grid, 3);
  assert.equal(c.cards, 8);
  assert.equal(c.category, 'world');
  assert.equal(c.tier, 'T1');
  assert.equal(c.yearsVisible, false);
  assert.equal(c.sample.minGap, 150);
  assert.equal(c.shuffle.steps, 33); // round((3 + 7·10/109)·9)
});

test('L26: 4×4 band starts, chapter 3 science, still T1', () => {
  const c = genCampaignLevel(26, CAMPAIGN_SALT);
  assert.equal(c.chapter, 3);
  assert.equal(c.grid, 4);
  assert.equal(c.cards, 15);
  assert.equal(c.category, 'science');
  assert.equal(c.tier, 'T1');
  assert.equal(c.sample.minGap, 150);
  assert.equal(c.shuffle.steps, 74); // round((3 + 7·25/109)·16)
});

test('L51: 5×5 band starts, chapter 6 world again, T3', () => {
  const c = genCampaignLevel(51, CAMPAIGN_SALT);
  assert.equal(c.chapter, 6);
  assert.equal(c.grid, 5);
  assert.equal(c.cards, 24);
  assert.equal(c.category, 'world');
  assert.equal(c.tier, 'T3');
  assert.equal(c.sample.minGap, 25);
  assert.equal(c.shuffle.steps, 155); // round((3 + 7·50/109)·25)
  assert.equal(c.help.quizMinGap, 200); // ladder: 300 − 50·tierIndex (DEC-015)
});

test('L81: 6×6 band starts, chapter 9 national (locale-resolved), T4', () => {
  const c = genCampaignLevel(81, CAMPAIGN_SALT);
  assert.equal(c.chapter, 9);
  assert.equal(c.grid, 6);
  assert.equal(c.cards, 35);
  assert.equal(c.category, 'national');
  assert.equal(c.tier, 'T4');
  assert.equal(c.sample.minGap, 10);
  assert.equal(c.shuffle.steps, 293); // round((3 + 7·80/109)·36)
  assert.equal(c.help.quizMinGap, 150);
});

test('L110: finale — 6×6, mixed pool, T5 clustering, k=10, quiz gap at floor', () => {
  const c = genCampaignLevel(110, CAMPAIGN_SALT);
  assert.equal(c.chapter, 11);
  assert.equal(c.grid, 6);
  assert.equal(c.category, 'mixed');
  assert.equal(c.tier, 'T5');
  assert.deepEqual(c.sample,
    { minGap: 3, closeWindow: 25, closeFraction: 0.30, crossEraOk: false });
  assert.equal(c.shuffle.k, 10);
  assert.equal(c.shuffle.steps, 360); // round(10·36)
  assert.equal(c.help.quizMinGap, 100); // spec/01 standard floor
});

// --- full-campaign sweeps -------------------------------------------------------

test('all 110 standard levels honor the spec/02 band, chapter, and knob tables', () => {
  const seeds = new Set();
  let prevK = 0;
  for (let level = 1; level <= 110; level++) {
    const c = genCampaignLevel(level, CAMPAIGN_SALT);
    const chapter = Math.ceil(level / 10);
    assert.equal(c.chapter, chapter, `L${level} chapter`);
    const expectedGrid = level <= 25 ? 3 : level <= 50 ? 4 : level <= 80 ? 5 : 6;
    assert.equal(c.grid, expectedGrid, `L${level} grid band`);
    assert.equal(c.cards, expectedGrid * expectedGrid - 1);
    assert.equal(c.category, CAMPAIGN_CONFIG.chapterCategories[chapter - 1]);
    assert.equal(c.tier, CAMPAIGN_CONFIG.chapterTiers[chapter - 1]);
    assert.equal(c.yearsVisible, level <= 3, `L${level} year visibility`);
    assert.equal(c.kids, false);
    // Knob 4: S = round(k·n²), k rising linearly 3 → 10, monotonic.
    assert.equal(c.shuffle.steps, Math.round(c.shuffle.k * c.grid * c.grid));
    assert.ok(c.shuffle.k >= prevK, `L${level} k monotonic`);
    assert.ok(c.shuffle.k >= 3 && c.shuffle.k <= 10);
    prevK = c.shuffle.k;
    assert.ok(Number.isInteger(c.seed) && c.seed >= 0 && c.seed <= 0xFFFFFFFF);
    seeds.add(c.seed);
  }
  assert.equal(seeds.size, 110, 'every level has its own board seed');
});

test('all 110 kids levels: kids pool only, 4×4 cap, easier help', () => {
  for (let level = 1; level <= 110; level++) {
    const c = genCampaignLevel(level, CAMPAIGN_SALT, true);
    assert.equal(c.kids, true);
    assert.equal(c.category, 'kids', `L${level} kids-pool isolation`);
    assert.ok(c.grid <= 4, `L${level} grid capped at 4×4`);
    assert.equal(c.grid, level <= 25 ? 3 : 4);
    assert.deepEqual(c.help,
      { required: 3, quizMinGap: 300, resetOnWrong: false, revealMs: 5000 },
      `L${level} kids help`);
    // Kids T1 chapters use the 500y/cross-era variant (spec/02, DEC-009), EXCEPT
    // tutorial levels 1–3, which disable cross-era for unambiguous far-apart
    // onboarding (spec/02-progression; review FAIL fix).
    if (c.tier === 'T1') {
      assert.equal(c.sample.minGap, 500);
      assert.equal(c.sample.crossEraOk, !c.tutorial);
    }
  }
});

// --- pool resolution (levelPool, DEC-017) ---------------------------------------

test('levelPool augments an undersized chapter pool, chapter cards preferred', () => {
  // Synthetic catalog: 'science' has only 10 distinct years, the level needs 15.
  // All years are 1000+ apart, so the gap constraint never interferes — what's
  // left is pure preference semantics: every science card used, filler only for
  // the 5 seats science cannot cover.
  const mk = (cat, count, base) => Array.from({ length: count }, (_, i) => ({
    id: `${cat}-${String(i + 1).padStart(3, '0')}`, year: base + i * 1000, sub: null
  }));
  const byCategory = {
    science: mk('science', 10, 0),
    world: mk('world', 20, 100000),
    art: mk('art', 10, 300000),
    'national-en': mk('national-en', 10, 500000)
  };
  const config = { kids: false, category: 'science', cards: 15 };
  const { pool, avoidIds } = levelPool(config, byCategory, 'en');
  assert.equal(pool.length, 50);
  assert.equal(avoidIds.length, 40, 'all non-chapter cards are filler');
  for (let seed = 1; seed <= 25; seed++) {
    const r = sampleEvents(pool, 15, createRng(seed), { minGap: 1, avoidIds });
    const science = r.events.filter((e) => e.id.startsWith('science-'));
    assert.equal(science.length, 10, `seed ${seed}: whole chapter pool used first`);
    assert.equal(r.events.length, 15, `seed ${seed}: filler covers the rest`);
  }
});

test('levelPool: sufficient pools are passed through un-augmented', () => {
  const c = genCampaignLevel(1, CAMPAIGN_SALT); // Dawn of Time: nature (10 cards) for 8 seats
  const catalog = loadCatalog(EVENTS_DIR);
  const { pool, avoidIds } = levelPool(c, catalog.byCategory, 'da');
  assert.equal(pool, catalog.byCategory.nature);
  assert.deepEqual(avoidIds, []);
});

test('levelPool throws on a missing pool instead of shipping a short board', () => {
  const c = genCampaignLevel(11, CAMPAIGN_SALT); // chapter 2: world
  assert.throws(() => levelPool(c, { science: [] }, 'da'), /missing or empty/);
  assert.throws(() => levelPool(c, {}, 'da'), /missing or empty/);
});

// --- integration: every campaign config is satisfiable by the real catalog ------

const catalog = loadCatalog(EVENTS_DIR);

test('every standard level fills its board from the real catalog, per locale', () => {
  for (const locale of ['da', 'en', 'de']) {
    for (let level = 1; level <= 110; level++) {
      const c = genCampaignLevel(level, CAMPAIGN_SALT);
      const { pool, avoidIds } = levelPool(c, catalog.byCategory, locale);
      const r = sampleEvents(pool, c.cards, createRng(c.seed),
        { ...c.sample, avoidIds });
      assert.equal(r.events.length, c.cards, `L${level}/${locale} fills the board`);
      assert.equal(new Set(r.events.map((e) => e.year)).size, c.cards,
        `L${level}/${locale} distinct years`);
      for (const e of r.events) {
        assert.doesNotMatch(e.id, /^kids-/, `L${level}/${locale} no kids leakage`);
      }
      // Chapter 8 runs on the augmented national pool (DEC-017): the national
      // flavour must survive — chapter cards present despite the filler.
      if (c.category === 'national' && c.cards > 25) {
        const national = r.events.filter((e) => e.id.startsWith('national-'));
        assert.ok(national.length > 0, `L${level}/${locale} keeps national flavour`);
      }
    }
  }
});

test('every kids level fills its board from the kids pool only', () => {
  for (let level = 1; level <= 110; level++) {
    const c = genCampaignLevel(level, CAMPAIGN_SALT, true);
    const { pool, avoidIds } = levelPool(c, catalog.byCategory, 'da');
    const r = sampleEvents(pool, c.cards, createRng(c.seed),
      { ...c.sample, avoidIds });
    assert.equal(r.events.length, c.cards, `kids L${level} fills the board`);
    for (const e of r.events) {
      assert.match(e.id, /^kids-/, `kids L${level} pool isolation`);
    }
  }
});

// Tutorial onboarding (spec/02-progression): levels 1-3 must present clearly
// far-apart events. Regression guard for the Kids T1 cross-era escape hatch,
// which previously admitted near-year pairs (gaps of 83/32/7 yrs) on kids L1-3.
test('tutorial levels 1-3 keep every adjacent year gap >= tutorialMinGap', () => {
  const minGap = CAMPAIGN_CONFIG.tutorialMinGap;
  for (const kids of [false, true]) {
    for (let level = 1; level <= 3; level++) {
      const c = genCampaignLevel(level, CAMPAIGN_SALT, kids);
      assert.equal(c.sample.crossEraOk, false,
        `${kids ? 'kids' : 'std'} L${level} disables cross-era`);
      const { pool, avoidIds } = levelPool(c, catalog.byCategory, 'da');
      const r = sampleEvents(pool, c.cards, createRng(c.seed),
        { ...c.sample, avoidIds });
      const years = r.events.map((e) => e.year).sort((a, b) => a - b);
      for (let i = 1; i < years.length; i++) {
        assert.ok(years[i] - years[i - 1] >= minGap,
          `${kids ? 'kids' : 'std'} L${level} gap ${years[i] - years[i - 1]} ` +
          `(${years[i - 1]}->${years[i]}) below ${minGap}`);
      }
    }
  }
});

test('acceptance levels shuffle into solvable boards from their own seed', () => {
  for (const level of [1, 4, 11, 26, 51, 81, 110]) {
    const c = genCampaignLevel(level, CAMPAIGN_SALT);
    const rng = createRng(c.seed);
    const board = shuffleBoard(c.grid, c.shuffle.steps, rng);
    assert.equal(board.cells.length, c.grid * c.grid);
    assert.ok(isSolvable(board.cells), `L${level} board is solvable`);
  }
});
