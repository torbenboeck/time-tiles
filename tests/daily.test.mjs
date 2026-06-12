// T-014 daily puzzle tests. The acceptance pins the determinism contract
// (spec/04, CLAUDE.md): a daily board is a pure function of (date, locale) —
// the same date + locale always yields the same board, a different locale a
// different one — plus the fixed parameters (4×4 Standard / 3×3 Kids, T3,
// k = 7, years hidden), kids-pool isolation, and the streak date math.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extractEngine, EVENTS_DIR } from './helpers.mjs';
import { loadCatalog } from '../scripts/lib/catalog.mjs';

const {
  DAILY_CONFIG, genDailyLevel, dateStrToDays, dailyStreak,
  levelPool, createRng, sampleEvents, shuffleBoard, isSolvable
} = extractEngine();

const catalog = loadCatalog(EVENTS_DIR);

// The UI pipeline (buildGame): one rng from config.seed feeds sampleEvents
// first, shuffleBoard second (DEC-020).
function buildBoard(config, locale) {
  const { pool, avoidIds } = levelPool(config, catalog.byCategory, locale);
  const rng = createRng(config.seed);
  const sample = sampleEvents(pool, config.cards, rng, { ...config.sample, avoidIds });
  const board = shuffleBoard(config.grid, config.shuffle.steps, rng);
  return { ids: sample.events.map((e) => e.id), cells: board.cells };
}

// --- frozen contracts -----------------------------------------------------------

test('daily parameters are pinned per spec/04 (4×4 / kids 3×3, T3, k=7)', () => {
  assert.deepEqual(DAILY_CONFIG, { grid: 4, kidsGrid: 3, tier: 'T3', shuffleK: 7 });
});

test('same date + locale ⇒ identical config and identical board', () => {
  for (const locale of ['da', 'en', 'de']) {
    const a = genDailyLevel('2026-06-12', locale);
    const b = genDailyLevel('2026-06-12', locale);
    assert.deepEqual(a, b, `${locale} config repeatable`);
    assert.deepEqual(buildBoard(a, locale), buildBoard(b, locale),
      `${locale} board repeatable`);
  }
});

test('different locale ⇒ different seed and different board (national pools differ)', () => {
  const date = '2026-06-12';
  const seen = new Set();
  for (const locale of ['da', 'en', 'de']) {
    seen.add(genDailyLevel(date, locale).seed);
  }
  assert.equal(seen.size, 3, 'three locales, three seeds');
  const da = buildBoard(genDailyLevel(date, 'da'), 'da');
  const en = buildBoard(genDailyLevel(date, 'en'), 'en');
  assert.notDeepEqual(da.ids, en.ids, 'locales sample different event sets');
});

test('different date ⇒ different seed', () => {
  const seeds = new Set();
  for (const date of ['2026-06-10', '2026-06-11', '2026-06-12', '2027-06-12']) {
    seeds.add(genDailyLevel(date, 'en').seed);
  }
  assert.equal(seeds.size, 4);
});

test('standard daily: 4×4 mixed-pool, T3, k=7, years hidden, standard help', () => {
  const c = genDailyLevel('2026-06-12', 'en');
  assert.equal(c.daily, true);
  assert.equal(c.date, '2026-06-12');
  assert.equal(c.locale, 'en');
  assert.equal(c.kids, false);
  assert.equal(c.grid, 4);
  assert.equal(c.cards, 15);
  assert.equal(c.category, 'mixed');
  assert.equal(c.tier, 'T3');
  assert.equal(c.sample.minGap, 25);
  assert.equal(c.yearsVisible, false);
  assert.equal(c.tutorial, false);
  assert.equal(c.shuffle.steps, 112); // 7 · 4²
  // Help available as always (spec/04), same T3 ladder as the campaign.
  assert.equal(c.help.required, 5);
  assert.equal(c.help.quizMinGap, 200);
  assert.equal(c.help.resetOnWrong, true);
});

test('kids daily: 3×3 kids pool with the same date seed and kids help rules', () => {
  const c = genDailyLevel('2026-06-12', 'en', true);
  assert.equal(c.kids, true);
  assert.equal(c.grid, 3);
  assert.equal(c.cards, 8);
  assert.equal(c.category, 'kids');
  assert.equal(c.shuffle.steps, 63); // 7 · 3²
  assert.equal(c.help.required, 3);
  assert.equal(c.help.resetOnWrong, false);
  // "The same date seed" (spec/04): the seed formula does not branch on the
  // theme — pool + grid make the kids board its own (DEC-043).
  assert.equal(c.seed, genDailyLevel('2026-06-12', 'en').seed);
});

test('kids-pool isolation holds both ways on the daily', () => {
  const date = '2026-06-12';
  const kids = buildBoard(genDailyLevel(date, 'en', true), 'en');
  for (const id of kids.ids) {
    assert.ok(id.startsWith('kids-'), `kids daily card ${id} is from the kids pool`);
  }
  const standard = buildBoard(genDailyLevel(date, 'en'), 'en');
  for (const id of standard.ids) {
    assert.ok(!id.startsWith('kids-'), `standard daily card ${id} is not a kids card`);
  }
});

test('daily boards are solvable with strictly distinct years across dates and locales', () => {
  for (let day = 1; day <= 28; day++) {
    const date = '2026-06-' + String(day).padStart(2, '0');
    for (const locale of ['da', 'en', 'de']) {
      for (const kidsTheme of [false, true]) {
        const c = genDailyLevel(date, locale, kidsTheme);
        const { pool, avoidIds } = levelPool(c, catalog.byCategory, locale);
        const rng = createRng(c.seed);
        const sample = sampleEvents(pool, c.cards, rng, { ...c.sample, avoidIds });
        const years = new Set(sample.events.map((e) => e.year));
        assert.equal(years.size, c.cards, `${date}/${locale} distinct years`);
        const board = shuffleBoard(c.grid, c.shuffle.steps, rng);
        assert.ok(isSolvable(board.cells), `${date}/${locale} kids=${kidsTheme} solvable`);
      }
    }
  }
});

test('rejects malformed dates and unsupported locales', () => {
  for (const bad of ['2026-6-12', '12-06-2026', '2026/06/12', '', null, 20260612]) {
    assert.throws(() => genDailyLevel(bad, 'en'), /dateStr/, `date ${bad}`);
  }
  for (const bad of ['fr', 'en-US', '', null]) {
    assert.throws(() => genDailyLevel('2026-06-12', bad), /locale/, `locale ${bad}`);
  }
});

// --- streak date math -----------------------------------------------------------

test('dateStrToDays: consecutive across month, year and leap boundaries', () => {
  const pairs = [
    ['2026-06-11', '2026-06-12'],
    ['2026-06-30', '2026-07-01'],
    ['2026-12-31', '2027-01-01'],
    ['2024-02-28', '2024-02-29'], // leap day
    ['2024-02-29', '2024-03-01'],
    ['2025-02-28', '2025-03-01'], // non-leap February
    ['1969-12-31', '1970-01-01']
  ];
  for (const [a, b] of pairs) {
    assert.equal(dateStrToDays(b) - dateStrToDays(a), 1, `${a} → ${b}`);
  }
  assert.throws(() => dateStrToDays('2026-6-1'), /YYYY-MM-DD/);
  assert.throws(() => dateStrToDays('2026-13-01'), /calendar date/);
  assert.throws(() => dateStrToDays('2026-00-10'), /calendar date/);
});

test('dailyStreak counts consecutive days ending today', () => {
  const today = '2026-06-12';
  assert.equal(dailyStreak([], today), 0);
  assert.equal(dailyStreak(['2026-06-12'], today), 1);
  assert.equal(dailyStreak(['2026-06-10', '2026-06-11', '2026-06-12'], today), 3);
  // A gap breaks the run — only the tail counts.
  assert.equal(dailyStreak(['2026-06-08', '2026-06-11', '2026-06-12'], today), 2);
  // Input order is irrelevant (localStorage key order is arbitrary).
  assert.equal(dailyStreak(['2026-06-12', '2026-06-10', '2026-06-11'], today), 3);
  // Month boundary inside the run.
  assert.equal(dailyStreak(['2026-05-31', '2026-06-01'], '2026-06-01'), 2);
});

test('dailyStreak: an unsolved today defends yesterday\'s streak, a gap loses it', () => {
  // Today not yet solved: the run up to yesterday still stands (DEC-044).
  assert.equal(dailyStreak(['2026-06-10', '2026-06-11'], '2026-06-12'), 2);
  // Yesterday missed: the streak is gone.
  assert.equal(dailyStreak(['2026-06-09', '2026-06-10'], '2026-06-12'), 0);
});
