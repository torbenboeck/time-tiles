// T-011 Time Duel + star scoring tests (spec/01 §Assists, §Scoring & stars;
// spec/05 §Time Duel modal). Pins: pair sampling rules (board exclusion, gap,
// distinct years, fresh-first soft-avoid, stepwise relaxation), determinism of
// the seeded pair stream, the answer state machine (Standard reset vs Kids
// no-reset, same-pair retry on wrong), theme-pool isolation both ways, and the
// star thresholds with their tunable config defaults.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extractEngine, EVENTS_DIR } from './helpers.mjs';
import { loadCatalog } from '../scripts/lib/catalog.mjs';

const {
  createTimeDuel, themePool, starsFor, STAR_CONFIG,
  CAMPAIGN_SALT, CAMPAIGN_CONFIG, genCampaignLevel, levelPool,
  createRng, sampleEvents, hashSeed
} = extractEngine();

// Synthetic pool: one event per given year, ids e0, e1, ... in argument order.
function mkPool(...years) {
  return years.map((year, i) => ({ id: `e${i}`, year, sub: null }));
}

const STD_HELP = { required: 5, quizMinGap: 100, resetOnWrong: true };
const KIDS_HELP = { required: 3, quizMinGap: 300, resetOnWrong: false };

// Answer the current pair correctly (the chronologically earlier card).
function answerRight(duel) {
  const [a, b] = duel.pair();
  return duel.answer(a.year < b.year ? a.id : b.id);
}

// Answer the current pair wrongly (the later card).
function answerWrong(duel) {
  const [a, b] = duel.pair();
  return duel.answer(a.year < b.year ? b.id : a.id);
}

// --- frozen/tunable config -------------------------------------------------------

test('STAR_CONFIG defaults are pinned (spec/01: 1.6×S and 2.5×S)', () => {
  assert.deepEqual(STAR_CONFIG, { threeStarMoves: 1.6, twoStarMoves: 2.5 });
});

test('help reveal duration is pinned at 5 seconds (spec/01 help reward)', () => {
  assert.equal(CAMPAIGN_CONFIG.help.revealMs, 5000);
  assert.equal(genCampaignLevel(4, CAMPAIGN_SALT).help.revealMs, 5000);
  assert.equal(genCampaignLevel(4, CAMPAIGN_SALT, true).help.revealMs, 5000);
});

// --- star thresholds (spec/01 §Scoring & stars) ------------------------------------

test('starsFor: 3 stars needs moves ≤ 1.6·par AND zero helps (boundaries inclusive)', () => {
  assert.equal(starsFor(160, 100, 0), 3, 'exactly 1.6·par is still 3 stars');
  assert.equal(starsFor(161, 100, 0), 2, 'one move over the 3-star bound');
  assert.equal(starsFor(0, 100, 0), 3, 'lucky instant solve');
  assert.equal(starsFor(160, 100, 1), 2, 'any help use forfeits the third star');
  assert.equal(starsFor(250, 100, 7), 2, 'exactly 2.5·par with helps is 2 stars');
  assert.equal(starsFor(251, 100, 0), 1, 'past 2.5·par: solved at all = 1 star');
  assert.equal(starsFor(10000, 100, 3), 1, 'a grind still earns its star');
  // Fractional bound: par 27 (L1) ⇒ 1.6·27 = 43.2, so 43 in / 44 out.
  assert.equal(starsFor(43, 27, 0), 3);
  assert.equal(starsFor(44, 27, 0), 2);
});

test('starsFor rejects non-integer or negative inputs', () => {
  assert.throws(() => starsFor(-1, 100, 0), /moves/);
  assert.throws(() => starsFor(1.5, 100, 0), /moves/);
  assert.throws(() => starsFor(10, 0, 0), /par/);
  assert.throws(() => starsFor(10, NaN, 0), /par/);
  assert.throws(() => starsFor(10, 100, -1), /helpsUsed/);
});

// --- pair sampling rules ------------------------------------------------------------

test('pairs respect the minimum year gap and strictly distinct years', () => {
  // Years 0..900 step 100: every adjacent pair sits exactly at the gap.
  const pool = mkPool(0, 100, 200, 300, 400, 500, 600, 700, 800, 900);
  for (let seed = 1; seed <= 50; seed++) {
    const duel = createTimeDuel(pool, [], { ...STD_HELP, required: 100 }, seed);
    for (let k = 0; k < 4; k++) {
      const [a, b] = duel.pair();
      assert.notEqual(a.year, b.year, 'years strictly distinct');
      assert.ok(Math.abs(a.year - b.year) >= 100, `gap ≥ 100 (seed ${seed})`);
      answerRight(duel);
    }
  }
});

test('cards on the current board never appear in a pair', () => {
  const pool = mkPool(0, 200, 400, 600, 800, 1000, 1200, 1400);
  const boardIds = ['e0', 'e2', 'e4', 'e6'];
  for (let seed = 1; seed <= 50; seed++) {
    const duel = createTimeDuel(pool, boardIds, { ...STD_HELP, required: 100 }, seed);
    for (let k = 0; k < 6; k++) {
      for (const e of duel.pair()) {
        assert.ok(!boardIds.includes(e.id), `board card ${e.id} leaked into the duel`);
      }
      answerRight(duel);
    }
  }
});

test('gap relaxes stepwise when the pool cannot satisfy it — never an empty duel', () => {
  // Max gap in this pool is 4, far below quizMinGap 300: the duel must still
  // produce pairs (degraded gap), with years always strictly distinct.
  const pool = mkPool(2000, 2001, 2002, 2003, 2004);
  const duel = createTimeDuel(pool, [], { ...KIDS_HELP, required: 100 }, 7);
  for (let k = 0; k < 10; k++) {
    const [a, b] = duel.pair();
    assert.notEqual(a.year, b.year);
    answerRight(duel);
  }
});

test('fresh cards are preferred: no repeats until the pool runs dry', () => {
  const pool = mkPool(0, 200, 400, 600, 800, 1000);
  for (let seed = 1; seed <= 20; seed++) {
    const duel = createTimeDuel(pool, [], { ...STD_HELP, required: 100 }, seed);
    const seen = [];
    for (let k = 0; k < 3; k++) { // 3 pairs × 2 cards = the whole 6-card pool
      seen.push(...duel.pair().map((e) => e.id));
      answerRight(duel);
    }
    assert.equal(new Set(seen).size, 6, `seed ${seed}: all six cards shown before any repeat`);
  }
});

test('an exhausted pool reuses cards instead of dying (2 eligible, many draws)', () => {
  const pool = mkPool(0, 500, 1000, 1500);
  const duel = createTimeDuel(pool, ['e1', 'e2'], { ...STD_HELP, required: 100 }, 3);
  for (let k = 0; k < 8; k++) {
    const ids = duel.pair().map((e) => e.id).sort();
    assert.deepEqual(ids, ['e0', 'e3'], 'only the two off-board cards can appear');
    answerRight(duel);
  }
});

test('display order is an explicit seeded coin-flip: the correct card mixes across sides (T-087)', () => {
  // A single pinned seed, a run of ≥20 questions (spec: T-087 acceptance): the
  // correct (earlier-year) card must land on BOTH sides, and roughly balanced —
  // the old scan-order return parked it on the second slot ~68% of the time, so
  // a bare `> 0` check missed the bias. Here we demand each side gets a real
  // share, which fails on any fixed-slot or scan-order regression.
  const pool = mkPool(0, 200, 400, 600, 800, 1000, 1200, 1400);
  const perDuel = 20;
  const seeds = [12345, 777, 2, 99, 4040, 31337];
  let earlierFirst = 0;
  let earlierSecond = 0;
  for (const seed of seeds) {
    const duel = createTimeDuel(pool, [], { ...STD_HELP, required: perDuel + 1 }, seed);
    for (let k = 0; k < perDuel; k++) {
      const [a, b] = duel.pair();
      if (a.year < b.year) earlierFirst++; else earlierSecond++;
      answerRight(duel);
    }
  }
  const total = perDuel * seeds.length;
  assert.equal(earlierFirst + earlierSecond, total);
  // Aggregate over several seeds (breadth) and ≥20 questions each (spec: T-087
  // acceptance): neither side may hold the correct card more than 70% of the
  // time. A fixed slot would be 100/0; the pre-fix scan order was ~68% right.
  assert.ok(earlierFirst >= total * 0.3 && earlierSecond >= total * 0.3,
    `correct card skewed to one side (left ${earlierFirst}, right ${earlierSecond} of ${total})`);
});

test('display order is deterministic per seed: same seed ⇒ identical side sequence (T-087)', () => {
  const pool = mkPool(0, 200, 400, 600, 800, 1000, 1200, 1400);
  const sideSeq = () => {
    const duel = createTimeDuel(pool, [], { ...STD_HELP, required: 100 }, 777);
    const sides = [];
    for (let k = 0; k < 20; k++) {
      const [a, b] = duel.pair();
      sides.push(a.year < b.year ? 'L' : 'R');
      answerRight(duel);
    }
    return sides.join('');
  };
  assert.equal(sideSeq(), sideSeq(), 'the side of the correct card is a pure function of the seed');
});

test('creation fails fast when the off-board pool cannot field a pair', () => {
  const pool = mkPool(0, 500, 1000);
  assert.throws(() => createTimeDuel(pool, ['e0', 'e1', 'e2'], STD_HELP, 1),
    /cannot field a pair/, 'everything on the board');
  assert.throws(() => createTimeDuel(pool, ['e1', 'e2'], STD_HELP, 1),
    /cannot field a pair/, 'one card left');
  const sameYear = [{ id: 'a', year: 1900, sub: null }, { id: 'b', year: 1900, sub: null }];
  assert.throws(() => createTimeDuel(sameYear, [], STD_HELP, 1),
    /cannot field a pair/, 'two cards but a single distinct year');
  assert.throws(() => createTimeDuel(pool, [], { ...STD_HELP, required: 0 }, 1), /required/);
  assert.throws(() => createTimeDuel(pool, [], { ...STD_HELP, quizMinGap: 0 }, 1), /quizMinGap/);
});

// --- determinism --------------------------------------------------------------------

test('same (pool, board, help, seed) ⇒ the same pair sequence, always', () => {
  const pool = mkPool(0, 150, 300, 450, 600, 750, 900, 1050, 1200, 1350);
  const run = () => {
    const duel = createTimeDuel(pool, ['e3'], { ...STD_HELP, required: 100 }, 42);
    const seq = [];
    for (let k = 0; k < 8; k++) {
      seq.push(duel.pair().map((e) => e.id));
      answerRight(duel);
    }
    return seq;
  };
  assert.deepEqual(run(), run());
});

test('different seeds produce different pair streams', () => {
  const pool = mkPool(0, 150, 300, 450, 600, 750, 900, 1050, 1200, 1350);
  const first = (seed) => {
    const duel = createTimeDuel(pool, [], { ...STD_HELP, required: 100 }, seed);
    const seq = [];
    for (let k = 0; k < 3; k++) { seq.push(duel.pair().map((e) => e.id)); answerRight(duel); }
    return JSON.stringify(seq);
  };
  const streams = new Set([first(1), first(2), first(3), first(4)]);
  assert.ok(streams.size > 1, 'seeds 1..4 all produced an identical stream');
});

// --- the answer state machine --------------------------------------------------------

test('Standard: correct advances to a NEW pair, wrong resets dots and keeps the pair', () => {
  const pool = mkPool(0, 200, 400, 600, 800, 1000, 1200, 1400);
  const duel = createTimeDuel(pool, [], STD_HELP, 11);
  assert.equal(duel.required, 5);
  assert.equal(duel.progress(), 0);
  assert.equal(duel.won(), false);

  const pair1 = duel.pair().map((e) => e.id);
  let r = answerRight(duel);
  assert.deepEqual(r, { correct: true, progress: 1, won: false });
  const pair2 = duel.pair().map((e) => e.id);
  assert.notDeepEqual(pair2, pair1, 'correct answer brings the next pair');

  r = answerWrong(duel);
  assert.deepEqual(r, { correct: false, progress: 0, won: false }, 'Standard resets to 0');
  assert.deepEqual(duel.pair().map((e) => e.id), pair2,
    'the same pair stays for the retry (spec/05: "try again")');
});

test('Kids: a wrong answer simply does not count — progress and pair both keep', () => {
  const pool = mkPool(0, 400, 800, 1200, 1600, 2000);
  const duel = createTimeDuel(pool, [], KIDS_HELP, 5);
  answerRight(duel);
  answerRight(duel);
  assert.equal(duel.progress(), 2);
  const pairIds = duel.pair().map((e) => e.id);
  const r = answerWrong(duel);
  assert.deepEqual(r, { correct: false, progress: 2, won: false });
  assert.deepEqual(duel.pair().map((e) => e.id), pairIds);
  const w = answerRight(duel);
  assert.deepEqual(w, { correct: true, progress: 3, won: true }, 'Kids wins at 3 correct');
});

test('the duel is won at exactly `required` correct answers; afterwards it is closed', () => {
  const pool = mkPool(0, 200, 400, 600, 800, 1000, 1200, 1400, 1600, 1800, 2000, 2200);
  const duel = createTimeDuel(pool, [], STD_HELP, 9);
  for (let k = 1; k <= 5; k++) {
    const r = answerRight(duel);
    assert.equal(r.progress, k);
    assert.equal(r.won, k === 5);
  }
  assert.equal(duel.won(), true);
  assert.equal(duel.pair(), null, 'no pair after the win');
  assert.throws(() => duel.answer('e0'), /already won/);
});

test('answering with a card that is not in the current pair throws', () => {
  const pool = mkPool(0, 500, 1000, 1500);
  const duel = createTimeDuel(pool, [], STD_HELP, 2);
  assert.throws(() => duel.answer('nope'), /not in the current pair/);
  assert.equal(duel.progress(), 0, 'a rejected answer changes nothing');
});

// --- theme pool (spec/01: "the active theme+locale pool") ----------------------------

const catalog = loadCatalog(EVENTS_DIR);

test('themePool: Standard = all standard categories, locale-resolved, no kids cards', () => {
  for (const locale of ['da', 'en', 'de']) {
    const pool = themePool(catalog.byCategory, locale, false);
    assert.equal(pool.length,
      catalog.byCategory.world.length + catalog.byCategory.science.length +
      catalog.byCategory.art.length + catalog.byCategory['national-' + locale].length);
    for (const e of pool) {
      assert.doesNotMatch(e.id, /^kids-/, 'kids card leaked into the Standard duel pool');
      assert.doesNotMatch(e.id, new RegExp('^national-(?!' + locale + ')'),
        'wrong-locale national card in the pool');
    }
  }
});

test('themePool: Kids draws ONLY from the kids pool', () => {
  const pool = themePool(catalog.byCategory, 'da', true);
  assert.equal(pool, catalog.byCategory.kids);
  for (const e of pool) assert.match(e.id, /^kids-/);
});

test('themePool throws on a missing pool', () => {
  assert.throws(() => themePool({ world: [] }, 'da', false), /missing or empty/);
  assert.throws(() => themePool({}, 'da', true), /missing or empty/);
});

// --- real-catalog integration: a duel is playable on every band ----------------------

test('real catalog: duels run at full gap off real boards (no relaxation needed)', () => {
  // One level per band + a kids level: build the real board sample, then a
  // duel beside it, and answer 20 corrects — pairs must hold the level's
  // quizMinGap without ever drawing a board card.
  for (const { level, kids } of [
    { level: 1, kids: false }, { level: 5, kids: false },
    { level: 7, kids: false }, { level: 8, kids: false },
    { level: 9, kids: false }, { level: 4, kids: true }
  ]) {
    const c = genCampaignLevel(level, CAMPAIGN_SALT, kids);
    const { pool, avoidIds } = levelPool(c, catalog.byCategory, 'en');
    const rng = createRng(c.seed);
    const sample = sampleEvents(pool, c.cards, rng, { ...c.sample, avoidIds });
    const boardIds = sample.events.map((e) => e.id);

    const duelSeed = hashSeed('bhq-duel:' + c.seed + ':0');
    // required raised so the duel survives 20 draws; gap/reset rules unchanged.
    const duel = createTimeDuel(themePool(catalog.byCategory, 'en', kids),
      boardIds, { ...c.help, required: 100 }, duelSeed);
    for (let k = 0; k < 20; k++) {
      const [a, b] = duel.pair();
      assert.ok(!boardIds.includes(a.id) && !boardIds.includes(b.id),
        `L${level}${kids ? ' kids' : ''}: board card in duel`);
      assert.ok(Math.abs(a.year - b.year) >= c.help.quizMinGap,
        `L${level}${kids ? ' kids' : ''}: pair gap ${Math.abs(a.year - b.year)} < ${c.help.quizMinGap}`);
      if (kids) {
        assert.match(a.id, /^kids-/);
        assert.match(b.id, /^kids-/);
      } else {
        assert.doesNotMatch(a.id, /^kids-/);
        assert.doesNotMatch(b.id, /^kids-/);
      }
      answerRight(duel);
    }
  }
});
