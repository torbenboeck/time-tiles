// T-007 / T-045 / T-072 campaign level config tests. The campaign is an explicit
// chapter LIST dealt WITHOUT REPLACEMENT (DEC-097): no card id appears in two
// levels of a run. Standard is 9 levels over 6 chapters (grids 3→4→5→6); kids is
// 6 levels over 5 chapters (grid capped 4×4, no 6×6 finale). A campaign level is
// a pure function of (levelNo, salt, kids, type), so the pinned values below are
// frozen contracts. The full-run no-repeat + fill sweep is the T-072 acceptance.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extractEngine, EVENTS_DIR } from './helpers.mjs';
import { loadCatalog } from '../scripts/lib/catalog.mjs';

const {
  CAMPAIGN_SALT, CAMPAIGN_CONFIG, campaignChapters, campaignLevelCount,
  campaignLevelInfo, genCampaignLevel, levelPool, createRng, sampleEvents,
  shuffleBoard, isSolvable
} = extractEngine();

const catalog = loadCatalog(EVENTS_DIR);
const STD_LEVELS = campaignLevelCount(false);
const KIDS_LEVELS = campaignLevelCount(true);

// Deal a whole campaign run WITHOUT REPLACEMENT, exactly as buildGame does
// (genCampaignLevel → levelPool → sampleEvents with the running used-set as
// excludeIds). Returns [{ level, config, ids }].
function dealRun(locale, kids, type) {
  const used = new Set();
  const out = [];
  const total = campaignLevelCount(kids);
  for (let n = 1; n <= total; n++) {
    const c = genCampaignLevel(n, CAMPAIGN_SALT, kids, type);
    const { pool, avoidIds } = levelPool(c, catalog.byCategory, locale);
    const r = sampleEvents(pool, c.cards, createRng(c.seed),
      { ...c.sample, avoidIds, excludeIds: [...used] });
    const ids = r.events.map((e) => e.id);
    for (const id of ids) used.add(id);
    out.push({ level: n, config: c, ids });
  }
  return out;
}

// --- frozen contracts ---------------------------------------------------------

test('CAMPAIGN_SALT is pinned (changing it reshuffles every shipped level)', () => {
  assert.equal(CAMPAIGN_SALT, 'bhq-v1');
});

test('campaign length is 9 standard / 6 kids (T-072 interim, DEC-097)', () => {
  assert.equal(STD_LEVELS, 9);
  assert.equal(KIDS_LEVELS, 6);
  assert.equal(campaignChapters(false).length, 6);
  assert.equal(campaignChapters(true).length, 5, 'kids skips the 6×6 finale');
});

test('genCampaignLevel is deterministic per (levelNo, salt, theme, type)', () => {
  for (const level of [1, 3, 4, 7, 9]) {
    assert.deepEqual(
      genCampaignLevel(level, CAMPAIGN_SALT),
      genCampaignLevel(level, CAMPAIGN_SALT), `L${level} standard repeatable`);
  }
  for (const level of [1, 3, 6]) {
    assert.deepEqual(
      genCampaignLevel(level, CAMPAIGN_SALT, true),
      genCampaignLevel(level, CAMPAIGN_SALT, true), `L${level} kids repeatable`);
  }
  // Salt, theme, and type are all part of the seed contract.
  assert.notEqual(
    genCampaignLevel(4, CAMPAIGN_SALT).seed, genCampaignLevel(4, 'other-salt').seed);
  assert.notEqual(
    genCampaignLevel(4, CAMPAIGN_SALT).seed, genCampaignLevel(4, CAMPAIGN_SALT, true).seed);
  assert.notEqual(
    genCampaignLevel(4, CAMPAIGN_SALT).seed,
    genCampaignLevel(4, CAMPAIGN_SALT, false, 'linear').seed);
});

test('rejects out-of-range levels and bad salts (range is theme-aware)', () => {
  for (const bad of [0, STD_LEVELS + 1, 1.5, -3, NaN, '5']) {
    assert.throws(() => genCampaignLevel(bad, CAMPAIGN_SALT), /levelNo/, `std level ${bad}`);
  }
  // Kids has fewer levels: a level valid for standard can be out of range for kids.
  assert.throws(() => genCampaignLevel(KIDS_LEVELS + 1, CAMPAIGN_SALT, true), /levelNo/);
  assert.doesNotThrow(() => genCampaignLevel(STD_LEVELS, CAMPAIGN_SALT, false));
  for (const bad of ['', null, undefined, 42]) {
    assert.throws(() => genCampaignLevel(1, bad), /salt/, `salt ${bad}`);
  }
});

// --- the pinned acceptance levels ---------------------------------------------
// k is linear over the run: standard k = 3 + 7·(level−1)/8.

test('L1: 3×3 tutorial, Dawn of Time (nature), T1, years visible, far-apart, k=3', () => {
  const c = genCampaignLevel(1, CAMPAIGN_SALT);
  assert.equal(c.chapter, 1);
  assert.equal(c.grid, 3);
  assert.equal(c.cards, 8);
  assert.equal(c.category, 'nature');
  assert.equal(c.tier, 'T1');
  assert.equal(c.tutorial, true);
  assert.equal(c.yearsVisible, true);
  assert.equal(c.campaign, true);
  assert.equal(c.sample.minGap, 500); // tutorial easy-sampling target (DEC-014)
  assert.equal(c.shuffle.k, 3);
  assert.equal(c.shuffle.steps, 27); // round(3·9)
  assert.deepEqual(c.help,
    { required: 5, quizMinGap: 300, resetOnWrong: true, revealMs: 5000 });
});

test('L3: last tutorial level — chapter 2 world, still 3×3, years visible', () => {
  const c = genCampaignLevel(3, CAMPAIGN_SALT);
  assert.equal(c.chapter, 2);
  assert.equal(c.grid, 3);
  assert.equal(c.category, 'world');
  assert.equal(c.tier, 'T1');
  assert.equal(c.tutorial, true);
  assert.equal(c.yearsVisible, true);
});

test('L4: 4×4 band, chapter 3 science, years hidden, T2', () => {
  const c = genCampaignLevel(4, CAMPAIGN_SALT);
  assert.equal(c.chapter, 3);
  assert.equal(c.grid, 4);
  assert.equal(c.cards, 15);
  assert.equal(c.category, 'science');
  assert.equal(c.tier, 'T2');
  assert.equal(c.tutorial, false);
  assert.equal(c.yearsVisible, false);
  assert.equal(c.sample.minGap, 60);
  assert.equal(c.help.quizMinGap, 250); // ladder: 300 − 50·tierIndex (DEC-015)
});

test('L7: 5×5 band starts, chapter 4 art, T3', () => {
  const c = genCampaignLevel(7, CAMPAIGN_SALT);
  assert.equal(c.chapter, 4);
  assert.equal(c.grid, 5);
  assert.equal(c.cards, 24);
  assert.equal(c.category, 'art');
  assert.equal(c.tier, 'T3');
  assert.equal(c.sample.minGap, 25);
  assert.equal(c.help.quizMinGap, 200);
});

test('L8: chapter 5 national (locale-resolved), 5×5, T4', () => {
  const c = genCampaignLevel(8, CAMPAIGN_SALT);
  assert.equal(c.chapter, 5);
  assert.equal(c.grid, 5);
  assert.equal(c.category, 'national');
  assert.equal(c.tier, 'T4');
  assert.equal(c.sample.minGap, 10);
  assert.equal(c.help.quizMinGap, 150);
});

test('L9: finale — 6×6, world pool, T5 clustering, k=10, quiz gap at floor', () => {
  const c = genCampaignLevel(9, CAMPAIGN_SALT);
  assert.equal(c.chapter, 6);
  assert.equal(c.grid, 6);
  assert.equal(c.cards, 35);
  assert.equal(c.category, 'world');
  assert.equal(c.tier, 'T5');
  assert.deepEqual(c.sample,
    { minGap: 3, closeWindow: 25, closeFraction: 0.30, crossEraOk: false });
  assert.equal(c.shuffle.k, 10);
  assert.equal(c.shuffle.steps, 360); // round(10·36)
  assert.equal(c.help.quizMinGap, 100); // spec/01 standard floor
});

// --- full-campaign sweeps -----------------------------------------------------

test('every standard level honors its chapter/grid/tier and has its own seed', () => {
  const seeds = new Set();
  let prevK = 0;
  for (let level = 1; level <= STD_LEVELS; level++) {
    const c = genCampaignLevel(level, CAMPAIGN_SALT);
    const info = campaignLevelInfo(level, false);
    assert.equal(c.chapter, info.chapter, `L${level} chapter`);
    assert.equal(c.grid, info.grid, `L${level} grid`);
    assert.equal(c.cards, info.grid * info.grid - 1);
    assert.equal(c.category, info.config.category);
    assert.equal(c.tier, info.config.tier);
    assert.equal(c.yearsVisible, level <= 3, `L${level} year visibility`);
    assert.equal(c.kids, false);
    assert.equal(c.shuffle.steps, Math.round(c.shuffle.k * c.grid * c.grid));
    assert.ok(c.shuffle.k >= prevK, `L${level} k monotonic`);
    assert.ok(c.shuffle.k >= 3 && c.shuffle.k <= 10);
    prevK = c.shuffle.k;
    assert.ok(Number.isInteger(c.seed) && c.seed >= 0 && c.seed <= 0xFFFFFFFF);
    seeds.add(c.seed);
  }
  assert.equal(seeds.size, STD_LEVELS, 'every level has its own board seed');
  // Grid ramp reaches 6×6 exactly once (the finale).
  const grids = Array.from({ length: STD_LEVELS }, (_, i) =>
    genCampaignLevel(i + 1, CAMPAIGN_SALT).grid);
  assert.deepEqual(grids, [3, 3, 3, 4, 4, 4, 5, 5, 6]);
});

test('every kids level: kids pool only, 4×4 cap, easier help, no 6×6', () => {
  for (let level = 1; level <= KIDS_LEVELS; level++) {
    const c = genCampaignLevel(level, CAMPAIGN_SALT, true);
    assert.equal(c.kids, true);
    assert.equal(c.category, 'kids', `L${level} kids-pool isolation`);
    assert.ok(c.grid <= 4, `L${level} grid capped at 4×4`);
    assert.deepEqual(c.help,
      { required: 3, quizMinGap: 300, resetOnWrong: false, revealMs: 5000 },
      `L${level} kids help`);
    if (c.tier === 'T1') {
      assert.equal(c.sample.minGap, 500);
      // Kids T1 uses the cross-era hatch EXCEPT on the tutorial levels 1–3.
      assert.equal(c.sample.crossEraOk, !c.tutorial);
    }
  }
});

// --- T-072 acceptance: no card id appears in two levels of a run --------------

test('T-072: no card id repeats across a campaign run (all locales, themes, types)', () => {
  for (const type of ['slide', 'linear']) {
    for (const kids of [false, true]) {
      const locales = kids ? ['da'] : ['da', 'en', 'de']; // kids pool is locale-agnostic
      for (const locale of locales) {
        const run = dealRun(locale, kids, type);
        const seen = new Map();
        for (const lvl of run) {
          // Each level fills its board with distinct years.
          assert.equal(lvl.ids.length, lvl.config.cards,
            `${type}/${kids ? 'kids' : 'std'}/${locale} L${lvl.level} fills`);
          assert.equal(new Set(run.find((l) => l.level === lvl.level).ids).size,
            lvl.ids.length, `L${lvl.level} distinct ids on its own board`);
          for (const id of lvl.ids) {
            assert.ok(!seen.has(id),
              `${type}/${kids ? 'kids' : 'std'}/${locale}: card ${id} in L${seen.get(id)} AND L${lvl.level}`);
            seen.set(id, lvl.level);
          }
        }
      }
    }
  }
});

test('T-072: the run deal is deterministic (same inputs ⇒ same ids)', () => {
  const a = dealRun('de', false, 'slide').map((l) => l.ids.join(','));
  const b = dealRun('de', false, 'slide').map((l) => l.ids.join(','));
  assert.deepEqual(a, b);
});

test('T-072: pool isolation survives the run (std never draws kids; kids only kids)', () => {
  for (const lvl of dealRun('en', false, 'slide')) {
    for (const id of lvl.ids) assert.doesNotMatch(id, /^kids-/, `std L${lvl.level}`);
  }
  for (const lvl of dealRun('da', true, 'slide')) {
    for (const id of lvl.ids) assert.match(id, /^kids-/, `kids L${lvl.level}`);
  }
});

// --- T-073: campaign national chapter follows the ACTIVE LOCALE ---------------
// The "national" chapter must draw the active locale's national-* pool (Danish
// history under da, Anglophone under en, German under de) — the same locale
// resolution free play already uses, not a fixed default. buildGame resolves it
// via levelPool(config, byCategory, loc) with loc = config.locale || active UI
// locale, and national-<da|en|de> all have >= 24 distinct years (the 5×5 = 24
// national chapter fills WITHOUT augmentation), so every national card is a
// national-<locale> card. dealRun mirrors buildGame's pipeline exactly.

// The 1-based level(s) whose chapter pool is the national category.
const NATIONAL_LEVELS = (() => {
  const out = [];
  for (let level = 1; level <= STD_LEVELS; level++) {
    if (genCampaignLevel(level, CAMPAIGN_SALT).category === 'national') out.push(level);
  }
  return out;
})();

test('T-073: the campaign has a national chapter (guards the fixture below)', () => {
  assert.ok(NATIONAL_LEVELS.length >= 1, 'expected at least one national campaign level');
});

test('T-073: national chapter draws ONLY the active locale\'s national pool', () => {
  for (const locale of ['da', 'en', 'de']) {
    const run = dealRun(locale, false, 'slide');
    for (const level of NATIONAL_LEVELS) {
      const ids = run.find((l) => l.level === level).ids;
      for (const id of ids) {
        assert.ok(id.startsWith('national-' + locale + '-'),
          `${locale} campaign national L${level}: ${id} is not national-${locale}`);
      }
    }
  }
});

test('T-073: national chapter content actually changes with the locale', () => {
  // Not fixed to one locale: the da national board is a different card set from
  // the en and de ones (each locale's own Danmarkshistorie / Anglophone /
  // Deutsche Geschichte pool). Compares the first national level across locales.
  const level = NATIONAL_LEVELS[0];
  const setFor = (loc) => new Set(dealRun(loc, false, 'slide').find((l) => l.level === level).ids);
  const da = setFor('da'), en = setFor('en'), de = setFor('de');
  const disjoint = (a, b) => [...a].every((id) => !b.has(id));
  assert.ok(disjoint(da, en), 'da vs en national boards share no cards');
  assert.ok(disjoint(da, de), 'da vs de national boards share no cards');
  assert.ok(disjoint(en, de), 'en vs de national boards share no cards');
});

// --- pool resolution (levelPool, DEC-017) -------------------------------------

test('levelPool augments an undersized chapter pool, chapter cards preferred', () => {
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
  const { pool, avoidIds } = levelPool(c, catalog.byCategory, 'da');
  assert.equal(pool, catalog.byCategory.nature);
  assert.deepEqual(avoidIds, []);
});

test('levelPool throws on a missing pool instead of shipping a short board', () => {
  const c = genCampaignLevel(3, CAMPAIGN_SALT); // chapter 2: world
  assert.throws(() => levelPool(c, { science: [] }, 'da'), /missing or empty/);
  assert.throws(() => levelPool(c, {}, 'da'), /missing or empty/);
});

// --- tutorial onboarding (spec/02-progression, DEC-097) -----------------------
// Kids tutorial keeps the ≥500y far-apart guarantee (its pool spreads wide).
// Standard L1 (deep-time nature) is astronomically far apart; L2–3 (world at 3×3)
// relax below 500 by design, but years are VISIBLE so ordering stays trivial.
// The load-bearing regression guard is that no tutorial level admits the kids
// cross-era hatch (which previously slipped in near-year pairs).

test('tutorial levels 1-3 disable the cross-era hatch and keep distinct years', () => {
  for (const kids of [false, true]) {
    for (let level = 1; level <= 3; level++) {
      const c = genCampaignLevel(level, CAMPAIGN_SALT, kids);
      assert.equal(c.sample.crossEraOk, false,
        `${kids ? 'kids' : 'std'} L${level} disables cross-era`);
      const { pool, avoidIds } = levelPool(c, catalog.byCategory, 'da');
      const r = sampleEvents(pool, c.cards, createRng(c.seed), { ...c.sample, avoidIds });
      const years = r.events.map((e) => e.year);
      assert.equal(new Set(years).size, years.length,
        `${kids ? 'kids' : 'std'} L${level} strictly distinct years`);
    }
  }
});

test('kids tutorial levels 1-3 keep every adjacent year gap >= 500 (far-apart)', () => {
  for (let level = 1; level <= 3; level++) {
    const c = genCampaignLevel(level, CAMPAIGN_SALT, true);
    const { pool, avoidIds } = levelPool(c, catalog.byCategory, 'da');
    const r = sampleEvents(pool, c.cards, createRng(c.seed), { ...c.sample, avoidIds });
    const years = r.events.map((e) => e.year).sort((a, b) => a - b);
    for (let i = 1; i < years.length; i++) {
      assert.ok(years[i] - years[i - 1] >= CAMPAIGN_CONFIG.tutorialMinGap,
        `kids L${level} gap ${years[i] - years[i - 1]} below 500`);
    }
  }
});

test('standard L1 (deep-time) tutorial is far apart (>= 500y)', () => {
  const c = genCampaignLevel(1, CAMPAIGN_SALT);
  const { pool, avoidIds } = levelPool(c, catalog.byCategory, 'da');
  const r = sampleEvents(pool, c.cards, createRng(c.seed), { ...c.sample, avoidIds });
  const years = r.events.map((e) => e.year).sort((a, b) => a - b);
  for (let i = 1; i < years.length; i++) {
    assert.ok(years[i] - years[i - 1] >= CAMPAIGN_CONFIG.tutorialMinGap,
      `std L1 gap ${years[i] - years[i - 1]} below 500`);
  }
});

// --- solvability --------------------------------------------------------------

test('every campaign level shuffles into a solvable board from its own seed', () => {
  for (let level = 1; level <= STD_LEVELS; level++) {
    const c = genCampaignLevel(level, CAMPAIGN_SALT);
    const board = shuffleBoard(c.grid, c.shuffle.steps, createRng(c.seed));
    assert.equal(board.cells.length, c.grid * c.grid);
    assert.ok(isSolvable(board.cells), `L${level} board is solvable`);
  }
});
