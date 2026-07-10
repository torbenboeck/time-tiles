// T-015 free play tests. The acceptance pins the determinism contract
// (spec/04, CLAUDE.md): a free-play board is a pure function of its options +
// seed — no wall-clock anywhere in the engine (the UI draws the random seed) —
// plus the spec/04 difficulty table (Easy/Medium/Hard → (T1,4)/(T3,7)/(T5,10)),
// theme-scoped category choice, kids-pool isolation, and the replay-code
// round-trip ("entered to replay the exact board").
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extractEngine, EVENTS_DIR } from './helpers.mjs';
import { loadCatalog } from '../scripts/lib/catalog.mjs';

const {
  FREE_DIFFICULTIES, freeCategories, freeGrids, genFreeLevel, encodeFreeCode,
  decodeFreeCode, GRID_SIZES, STANDARD_CATEGORIES, levelPool, createRng,
  sampleEvents, shuffleBoard, isSolvable
} = extractEngine();

const catalog = loadCatalog(EVENTS_DIR);
const LOCALES = ['da', 'en', 'de'];

// The UI pipeline (buildGame): one rng from config.seed feeds sampleEvents
// first, shuffleBoard second (DEC-020).
function buildBoard(config) {
  const { pool, avoidIds } = levelPool(config, catalog.byCategory, config.locale);
  const rng = createRng(config.seed);
  const sample = sampleEvents(pool, config.cards, rng, { ...config.sample, avoidIds });
  const board = shuffleBoard(config.grid, config.shuffle.steps, rng);
  return { ids: sample.events.map((e) => e.id), cells: board.cells };
}

function opts(over) {
  return { grid: 4, category: 'mixed', difficulty: 'medium', locale: 'en', kids: false, seed: 12345, ...over };
}

// --- frozen contracts -----------------------------------------------------------

test('difficulty table is pinned per spec/04: (T1,4) / (T3,7) / (T5,10)', () => {
  assert.deepEqual(FREE_DIFFICULTIES, {
    easy: { tier: 'T1', shuffleK: 4 },
    medium: { tier: 'T3', shuffleK: 7 },
    hard: { tier: 'T5', shuffleK: 10 }
  });
});

test('category choice is theme-scoped: standard picks mixed or any standard pool, kids exactly its own', () => {
  assert.deepEqual(freeCategories(false), ['mixed', ...STANDARD_CATEGORIES]);
  assert.deepEqual(freeCategories(true), ['kids']);
});

test('grid choice is theme-scoped: standard 3..6, kids capped at 4×4 (spec/05)', () => {
  assert.deepEqual(freeGrids(false), [3, 4, 5, 6]);
  assert.deepEqual(freeGrids(true), [3, 4]);
  assert.throws(() => genFreeLevel(opts({ grid: 5, category: 'kids', kids: true })), /grid/);
  assert.throws(() => genFreeLevel(opts({ grid: 6, category: 'kids', kids: true })), /grid/);
});

test('config shape: grid band, hidden years, par from k·n², help from the tier ladder', () => {
  const c = genFreeLevel(opts({ grid: 5, category: 'science', difficulty: 'hard', seed: 7 }));
  assert.equal(c.free, true);
  assert.equal(c.locale, 'en');
  assert.equal(c.kids, false);
  assert.equal(c.grid, 5);
  assert.equal(c.cards, 24);
  assert.equal(c.category, 'science');
  assert.equal(c.difficulty, 'hard');
  assert.equal(c.tier, 'T5');
  assert.equal(c.sample.minGap, 3);
  assert.equal(c.yearsVisible, false, 'free play has no tutorial: years hidden (spec/04)');
  assert.equal(c.tutorial, false);
  assert.equal(c.shuffle.steps, 250); // 10 · 5²
  // Help available at every difficulty (spec/04), same tier ladder as elsewhere.
  assert.equal(c.help.required, 5);
  assert.equal(c.help.resetOnWrong, true);
  assert.equal(c.type, 'slide', 'game type defaults to slide (T-079)');
  assert.equal(c.seed, 7, 'the seed passes through untouched — it IS the board identity');
});

test('game type is an independent axis: slide (default) or linear, anything else → slide', () => {
  assert.equal(genFreeLevel(opts({ type: 'linear' })).type, 'linear');
  assert.equal(genFreeLevel(opts({ type: 'slide' })).type, 'slide');
  assert.equal(genFreeLevel(opts({ type: 'nonsense' })).type, 'slide', 'unknown coerces to slide');
  assert.equal(genFreeLevel(opts()).type, 'slide', 'absent coerces to slide');
});

test('same options + seed ⇒ identical config and identical board', () => {
  const a = genFreeLevel(opts({ seed: 99 }));
  const b = genFreeLevel(opts({ seed: 99 }));
  assert.deepEqual(a, b, 'config repeatable');
  assert.deepEqual(buildBoard(a), buildBoard(b), 'board repeatable');
});

test('different seed ⇒ different board', () => {
  const a = buildBoard(genFreeLevel(opts({ seed: 1 })));
  const b = buildBoard(genFreeLevel(opts({ seed: 2 })));
  assert.notDeepEqual([a.ids, a.cells], [b.ids, b.cells]);
});

test('kids free play draws only kids-pool cards; standard mixed never does', () => {
  const kids = buildBoard(genFreeLevel(opts({ grid: 3, category: 'kids', kids: true, seed: 5 })));
  for (const id of kids.ids) {
    assert.ok(id.startsWith('kids-'), `kids free-play card ${id} is from the kids pool`);
  }
  const standard = buildBoard(genFreeLevel(opts({ seed: 5 })));
  for (const id of standard.ids) {
    assert.ok(!id.startsWith('kids-'), `standard free-play card ${id} is not a kids card`);
  }
});

test('rejects bad grids, difficulties, locales, seeds, and cross-theme categories', () => {
  for (const bad of [2, 7, '4', null, undefined]) {
    assert.throws(() => genFreeLevel(opts({ grid: bad })), /grid/, `grid ${bad}`);
  }
  for (const bad of ['extreme', '', null, 'T3']) {
    assert.throws(() => genFreeLevel(opts({ difficulty: bad })), /difficulty/, `difficulty ${bad}`);
  }
  for (const bad of ['fr', 'en-US', '', null]) {
    assert.throws(() => genFreeLevel(opts({ locale: bad })), /locale/, `locale ${bad}`);
  }
  for (const bad of [-1, 0x100000000, 1.5, '7', NaN, null, undefined]) {
    assert.throws(() => genFreeLevel(opts({ seed: bad })), /seed/, `seed ${bad}`);
  }
  // The isolation invariant cuts both ways (CLAUDE.md): no kids category on
  // the standard theme, no standard category on the kids theme.
  assert.throws(() => genFreeLevel(opts({ category: 'kids' })), /category/);
  assert.throws(() => genFreeLevel(opts({ category: 'world', kids: true })), /category/);
  assert.throws(() => genFreeLevel(opts({ category: 'national-en' })), /category/);
});

// --- replay codes -----------------------------------------------------------------

test('encode/decode round-trips every grid × category × difficulty × locale × type × edge seeds', () => {
  for (const kids of [false, true]) {
    for (const type of ['slide', 'linear']) {
      for (const grid of freeGrids(kids)) {
        for (const category of freeCategories(kids)) {
          for (const difficulty of Object.keys(FREE_DIFFICULTIES)) {
            for (const locale of LOCALES) {
              for (const seed of [0, 1, 35, 36, 12345, 0xFFFFFFFF]) {
                const o = { grid, category, difficulty, locale, kids, type, seed };
                const code = encodeFreeCode(genFreeLevel(o));
                assert.deepEqual(decodeFreeCode(code), o, `round-trip ${code}`);
                assert.match(code, /^[3-6][WSANMK][EMH][DEG]L?-[0-9A-Z]+$/, `code shape ${code}`);
                assert.equal(/L-/.test(code), type === 'linear', `L marker iff linear ${code}`);
              }
            }
          }
        }
      }
    }
  }
});

test('decoding forgives case, whitespace and a missing dash (slide default)', () => {
  const o = opts({ grid: 3, category: 'world', difficulty: 'easy', locale: 'da', seed: 0xCAFE });
  const code = encodeFreeCode(genFreeLevel(o));
  const want = { grid: 3, category: 'world', difficulty: 'easy', locale: 'da', kids: false, type: 'slide', seed: 0xCAFE };
  assert.deepEqual(decodeFreeCode(code.toLowerCase()), want, 'lowercase');
  assert.deepEqual(decodeFreeCode('  ' + code + '  '), want, 'padding');
  assert.deepEqual(decodeFreeCode(code.replace('-', '')), want, 'dashless');
  assert.deepEqual(decodeFreeCode(code.replace('-', ' ')), want, 'space for dash');
});

test('the linear type marker is dash-anchored: a leading-L seed is never misread', () => {
  const lin = encodeFreeCode(genFreeLevel(opts({ type: 'linear', seed: 0xABC })));
  assert.match(lin, /L-[0-9A-Z]+$/, 'linear code carries the L marker before the dash');
  assert.equal(decodeFreeCode(lin).type, 'linear');
  // Seed 21 encodes as base36 "L"; the marker must not swallow it as linear.
  const slideCode = encodeFreeCode(genFreeLevel(opts({ type: 'slide', seed: 21 })));
  assert.match(slideCode, /-L$/, 'slide code whose seed encodes as L');
  assert.equal(decodeFreeCode(slideCode).type, 'slide');
  const dashless = slideCode.replace('-', ''); // "…L"
  assert.equal(decodeFreeCode(dashless).type, 'slide', 'dashless leading-L seed stays slide');
  assert.equal(decodeFreeCode(dashless).seed, 21);
});

test('decoding returns null for garbage — the UI message, never a throw', () => {
  const bad = [
    null, undefined, 42, '', '   ', 'hello', '4WME', '4WME-', '-K7QZ2',
    '7WME-12', '4XME-12', '4WXE-12', '4WMX-12', '4WME-1Z!41',
    '4WME-12345678', // 8 seed chars: longer than any uint32 in base36
    '4WME-ZZZZZZZ', // 7 chars but > 0xFFFFFFFF
    '44WME-12', '4WMEE-12',
    '5KMD-12', '6KED-12' // kids codes above the 4×4 theme cap (spec/05)
  ];
  for (const s of bad) {
    assert.equal(decodeFreeCode(s), null, `"${s}" must not decode`);
  }
  // The largest uint32 is fine; one more is not.
  assert.equal(decodeFreeCode('4WME-1Z141Z3').seed, 0xFFFFFFFF);
  assert.equal(decodeFreeCode('4WME-1Z141Z4'), null);
});

test('encodeFreeCode rejects a non-uint32 seed', () => {
  assert.throws(() => encodeFreeCode(opts({ seed: -1 })), /seed/);
  assert.throws(() => encodeFreeCode(opts({ seed: 0x100000000 })), /seed/);
  assert.throws(() => encodeFreeCode(opts({ seed: 1.5 })), /seed/);
});

// --- solvability & distinct years across the option space -------------------------
// The 1000-seed-per-grid release gate lives in shuffle.test.mjs; this pass
// asserts the invariant holds through the free-play CONFIG path for every
// grid × difficulty (incl. the kids pool at its grids).

test('free-play boards are solvable with strictly distinct years across grids and difficulties', () => {
  for (const grid of GRID_SIZES) {
    for (const difficulty of Object.keys(FREE_DIFFICULTIES)) {
      for (let seed = 0; seed < 10; seed++) {
        const c = genFreeLevel(opts({ grid, difficulty, seed }));
        const { pool, avoidIds } = levelPool(c, catalog.byCategory, c.locale);
        const rng = createRng(c.seed);
        const sample = sampleEvents(pool, c.cards, rng, { ...c.sample, avoidIds });
        const years = new Set(sample.events.map((e) => e.year));
        assert.equal(years.size, c.cards, `${grid}×${grid} ${difficulty} #${seed} distinct years`);
        const board = shuffleBoard(c.grid, c.shuffle.steps, rng);
        assert.ok(isSolvable(board.cells), `${grid}×${grid} ${difficulty} #${seed} solvable`);
      }
    }
  }
  // Kids pool at its theme-capped grids (spec/05: kids caps at 4×4).
  for (const grid of freeGrids(true)) {
    for (let seed = 0; seed < 10; seed++) {
      const c = genFreeLevel(opts({ grid, category: 'kids', kids: true, seed }));
      const { pool, avoidIds } = levelPool(c, catalog.byCategory, c.locale);
      const rng = createRng(c.seed);
      const sample = sampleEvents(pool, c.cards, rng, { ...c.sample, avoidIds });
      assert.equal(new Set(sample.events.map((e) => e.year)).size, c.cards);
      assert.ok(isSolvable(shuffleBoard(c.grid, c.shuffle.steps, rng).cells));
    }
  }
});
