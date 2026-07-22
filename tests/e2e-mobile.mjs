// T-026 mobile performance/polish e2e: drives the BUILT artifact (run
// `node build.mjs` first) on the hardest board — a 6×6 (level 9, via the
// ?level dev affordance, DEC-023) — at a 360px phone viewport, and verifies the
// two T-026 deliverables that the static anatomy test (e2e-tiles.mjs) does not:
//
//   1. Lazy image loading + async decode: every board tile-art <img> carries
//      `loading="lazy"` and `decoding="async"` so a level's 35 cards stay off
//      the move-render critical path (the board fully rebuilds on every move).
//      Exercised with the art PRESENT (real PNGs, or a 1×1 fixture for any not
//      yet on disk), the worst case for render churn.
//   2. Placeholder fallback under play: with the art HIDDEN, every missing
//      file degrades to the parchment tile face (DEC-024) with the title band
//      intact and no broken-image — and stays that way across a burst of moves,
//      with no page/console errors beyond the tolerated art 404s.
//
// It also plays a burst of legal moves on the 6×6 and asserts the board tracks
// the engine exactly (the render path keeps up and stays correct), and confirms
// the board fits 360px with no horizontal document overflow. Wall-clock for the
// burst is logged (informational — no hard timing assert, to stay CI-stable).
// Screenshot for the human visual check: logs/t026-6x6-mobile.png. Exit 0 = green.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { BUILT_URL, cardFile, EVENTS_DIR, REPO, extractEngine, hideCardArt, restoreHeldArt, unlockFullBuild } from './helpers.mjs';
import { loadCatalog } from '../scripts/lib/catalog.mjs';

const eng = extractEngine();

// Node-side regeneration of the level the page must show (same frozen pipeline
// as the page: seed -> sampleEvents -> shuffleBoard, DEC-020; locale en). The
// campaign deals WITHOUT REPLACEMENT (T-072/DEC-097): replicate the running deal
// (excludeIds) so the expected EVENTS match the page's finale board.
const MOBILE_CATALOG = loadCatalog(EVENTS_DIR);
function campaignExcludes(levelNo) {
  const used = new Set();
  for (let n = 1; n < levelNo; n++) {
    const c = eng.genCampaignLevel(n, eng.CAMPAIGN_SALT);
    const res = eng.levelPool(c, MOBILE_CATALOG.byCategory, 'en');
    const ev = eng.sampleEvents(res.pool, c.cards, eng.createRng(c.seed),
      { ...c.sample, avoidIds: res.avoidIds, excludeIds: [...used] }).events;
    for (const e of ev) used.add(e.id);
  }
  return [...used];
}
function expectedLevel(levelNo) {
  const config = eng.genCampaignLevel(levelNo, eng.CAMPAIGN_SALT);
  const resolved = eng.levelPool(config, MOBILE_CATALOG.byCategory, 'en');
  const rng = eng.createRng(config.seed);
  const opts = { ...config.sample, avoidIds: resolved.avoidIds, excludeIds: campaignExcludes(levelNo) };
  const sample = eng.sampleEvents(resolved.pool, config.cards, rng, opts);
  const board = eng.shuffleBoard(config.grid, config.shuffle.steps, rng);
  return { config, events: sample.events, cells: board.cells };
}

// Settled = tile id equals its cell index (the blank is a div, never a card).
function fixedPoints(cells) {
  const out = [];
  for (let i = 0; i < cells.length; i++) {
    if (cells[i] === i && cells[i] !== cells.length - 1) out.push(i);
  }
  return out;
}

const exp9 = expectedLevel(9);
assert.equal(exp9.config.grid, 6, 'level 9 is the 6×6 band');
assert.equal(exp9.config.cards, 35, 'a 6×6 board carries 35 cards');

// Self-heal from any prior crashed run before we touch the tree (T-064).
restoreHeldArt();

// Section 1 needs art PRESENT for EVERY event on the board. Real card art now
// exists for all events, but on a bare checkout it may not, so stand in a 1×1
// transparent PNG for any absent file — we only ever create files that are
// absent and delete exactly those again at the end, never a real asset.
const PNG_1PX = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64');
const fixturePaths = exp9.events.map((e) => cardFile(e.id)); // per-pool locations (T-051)
const madeFixtures = fixturePaths.filter((p) => !fs.existsSync(p));
const madeDirs = [...new Set(madeFixtures.map((p) => path.dirname(p)))].filter((d) => !fs.existsSync(d));
for (const d of madeDirs) fs.mkdirSync(d, { recursive: true });
for (const p of madeFixtures) fs.writeFileSync(p, PNG_1PX);
// Restore fn for the section-3 art hide (assigned there so an early throw leaves
// it a harmless no-op).
let restoreArt = () => {};

const SHOTS_DIR = path.join(REPO, 'logs');
fs.mkdirSync(SHOTS_DIR, { recursive: true });

const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage({
    locale: 'en-US',
    viewport: { width: 360, height: 740 }, // mobile-first acceptance viewport
    hasTouch: true // T-059: exercise real touch/swipe gestures on the board
  });
  await unlockFullBuild(page); // T-095: direct-boots ?level=9 (chapter 6, demo-locked) — run full
  const pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(String(e)));
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    const url = (m.location() && m.location().url) || '';
    if (/assets\/(cards|bunny)\/[^?]+\.(png|webp)$/.test(url)) return; // hidden-card 404s (per-pool path, section 3 fallback) + bunny sheet fallback are expected
    pageErrors.push('console.error: ' + m.text());
  });

  const state = () => page.evaluate(() => window.bhqTest.state());
  const moves = () => page.evaluate(() => window.bhqTest.moves());
  const KEY_OF = { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight' };

  // --- 1. Art-present 6×6 at 360px: lazy + async-decode attributes -----------
  await page.goto(BUILT_URL + '?level=9');
  await page.waitForFunction(() => window.bhqTest && window.bhqTest.state().length === 36);
  const config9 = await page.evaluate(() => window.bhqTest.config());
  assert.equal(config9.level, 9);
  assert.equal(config9.grid, 6);
  assert.deepEqual(await state(), exp9.cells, '?level=9 board equals seeded Node regeneration');

  // Board fits the 360px viewport AND the document never scrolls horizontally
  // (the mobile-first hard requirement, spec/05).
  const boardBox = await page.locator('#board').boundingBox();
  assert.ok(boardBox.width <= 360, `6×6 board fits 360px (got ${boardBox.width})`);
  const overflowX = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth);
  assert.ok(overflowX <= 1, `no horizontal document overflow at 360px (got ${overflowX}px)`);

  // Every card's art is fixtured here, so all 35 <img> layers load and survive.
  await page.waitForFunction(() => {
    const imgs = document.querySelectorAll('#board img.tile-art');
    return imgs.length === 35 && Array.from(imgs).every((i) => i.complete && i.naturalWidth > 0);
  });
  const imgAttrs = await page.$$eval('#board img.tile-art', (imgs) => imgs.map((i) => ({
    loading: i.loading, decoding: i.decoding
  })));
  assert.equal(imgAttrs.length, 35, 'all 35 card-art layers present on the full-art board');
  for (const a of imgAttrs) {
    assert.equal(a.loading, 'lazy', 'tile art loads lazily (loading="lazy")');
    assert.equal(a.decoding, 'async', 'tile art decodes off the critical path (decoding="async")');
  }
  await page.screenshot({ path: path.join(SHOTS_DIR, 't026-6x6-mobile.png') });
  console.log('ok 1 - 6×6 at 360px: fits viewport, no h-overflow, 35 art layers lazy + async-decode');

  // --- 2. Performance/play: a burst of legal moves tracks the engine exactly --
  // The board fully rebuilds on every move; this drives 40 single-step slides
  // through the real UI and checks the page state never drifts from the engine
  // and the settled markers stay correct — i.e. the render path keeps up.
  let expected = (await state()).slice();
  let prevDir = null;
  const opposite = { up: 'down', down: 'up', left: 'right', right: 'left' };
  const t0 = Date.now();
  const BURST = 40;
  for (let i = 0; i < BURST; i++) {
    // Pick a legal direction that does not simply undo the previous move, so the
    // board keeps moving (and stays far from solved — no accidental win mid-burst).
    const dir = ['up', 'down', 'left', 'right'].find(
      (d) => d !== (prevDir && opposite[prevDir]) && eng.slideDir(expected, d))
      || ['up', 'down', 'left', 'right'].find((d) => eng.slideDir(expected, d));
    const step = eng.slideDir(expected, dir);
    await page.keyboard.press(KEY_OF[dir]);
    expected = step.cells;
    prevDir = dir;
  }
  const elapsed = Date.now() - t0;
  assert.equal(await page.evaluate(() => window.bhqTest.solved()), false,
    'burst stays away from the solved state (no win overlay mid-test)');
  assert.deepEqual(await state(), expected, 'page board tracks the engine across the move burst');
  assert.equal(await moves(), BURST, 'every single-step slide counted exactly once');
  // Settled markers re-derived correctly after the burst (shape, not just tint).
  const wantSettled = new Set(fixedPoints(expected));
  const settledFacts = await page.$$eval('button.tile', (els) => els.map((b) => ({
    cell: Number(b.dataset.cell),
    settled: b.classList.contains('settled'),
    laurels: b.querySelectorAll('.tile-laurel svg').length
  })));
  for (const f of settledFacts) {
    const want = wantSettled.has(f.cell);
    assert.equal(f.settled, want, `settled class correct after burst (cell ${f.cell})`);
    assert.equal(f.laurels, want ? 1 : 0, `laurel only on settled tiles (cell ${f.cell})`);
  }
  console.log(`ok 2 - 40-move burst on 6×6 tracks the engine, settled markers correct (${elapsed}ms)`);

  // --- 3. Placeholder fallback under play: art hidden --> parchment faces -----
  // The art-filled era means we must ACTIVELY hide the art to exercise this path
  // (T-064): relocate every level-9 card PNG (real files + any fixtures this run
  // created) out of assets/cards so each tile 404s and must drop its <img>, leaving
  // the parchment tile face with the full title band — and keep doing so across a
  // move, with no error escaping. Restored in the finally.
  restoreArt = hideCardArt(exp9.events.map((e) => e.id));
  await page.goto(BUILT_URL + '?level=9');
  await page.waitForFunction(() => window.bhqTest && window.bhqTest.state().length === 36);
  // Every missing-art layer errors out and is removed (DEC-024); the cache then
  // keeps them gone across re-renders, so none survive.
  await page.waitForFunction(() =>
    document.querySelectorAll('#board img.tile-art').length === 0);
  const faceFacts = await page.$$eval('button.tile', (els) => els.map((b) => ({
    cell: Number(b.dataset.cell),
    imgs: b.querySelectorAll('img.tile-art').length,
    title: (b.querySelector('.tile-title') || {}).textContent || '',
    band: b.querySelectorAll('.tile-band').length
  })));
  assert.equal(faceFacts.length, 35, 'all 35 cards still rendered as parchment faces');
  for (const f of faceFacts) {
    assert.equal(f.imgs, 0, 'no <img> on a missing-art tile (fallback to the parchment face)');
    assert.equal(f.band, 1, 'every tile still carries the title band');
    assert.ok(f.title.length > 0, 'every tile still shows the full title');
  }
  // A move re-renders the board without ever re-requesting the known-absent
  // files (missingArt cache): the img count stays 0, no new errors.
  const fbState = await state();
  const fbDir = ['up', 'down', 'left', 'right'].find((d) => eng.slideDir(fbState, d));
  await page.keyboard.press(KEY_OF[fbDir]);
  assert.deepEqual(await state(), eng.slideDir(fbState, fbDir).cells, 'missing-art board still plays');
  assert.equal(await page.evaluate(() => document.querySelectorAll('#board img.tile-art').length),
    0, 'no <img> re-created on re-render of a known-missing-art board');
  console.log('ok 3 - placeholder fallback: parchment faces with title bands, plays across a move');

  // --- 4. Swipe-to-move (T-059): a board swipe slides the adjacent tile into
  // the blank, same direction convention as the arrow keys (slideDir); the
  // board claims the gesture (touch-action:none + touchmove preventDefault) so
  // the page cannot scroll under the swipe; a sub-threshold drag is a tap, not a
  // swipe, and does not move the board. Drives the still-loaded 6×6 board via
  // real TouchEvents (hasTouch page), the actual mobile input path.
  const swipe = (dir, dist) => page.evaluate(({ dir, dist }) => {
    const board = document.getElementById('board');
    const r = board.getBoundingClientRect();
    const cx = Math.round(r.left + r.width / 2), cy = Math.round(r.top + r.height / 2);
    const end = { up: [cx, cy - dist], down: [cx, cy + dist],
      left: [cx - dist, cy], right: [cx + dist, cy] }[dir];
    const mk = (type, x, y) => {
      const t = new Touch({ identifier: 1, target: board, clientX: x, clientY: y });
      const isEnd = type === 'touchend';
      return new TouchEvent(type, {
        cancelable: true, bubbles: true,
        touches: isEnd ? [] : [t], targetTouches: isEnd ? [] : [t], changedTouches: [t]
      });
    };
    board.dispatchEvent(mk('touchstart', cx, cy));
    // dispatchEvent returns false iff a listener called preventDefault: proof the
    // page scroll is suppressed for the duration of the board gesture.
    const scrollBlocked = board.dispatchEvent(mk('touchmove', end[0], end[1])) === false;
    board.dispatchEvent(mk('touchend', end[0], end[1]));
    return { scrollBlocked };
  }, { dir, dist });

  const preSwipe = (await state()).slice();
  const preMoves = await moves();
  const swDir = ['up', 'down', 'left', 'right'].find((d) => eng.slideDir(preSwipe, d));
  const wantSwipe = eng.slideDir(preSwipe, swDir);
  const { scrollBlocked } = await swipe(swDir, 60);
  assert.ok(scrollBlocked, 'a board swipe cancels touchmove so the page cannot scroll');
  assert.deepEqual(await state(), wantSwipe.cells, `swipe ${swDir} slides the tile like slideDir`);
  assert.equal(await moves(), preMoves + wantSwipe.moves, 'the swipe counts exactly its move(s)');

  // A tiny drag (< SWIPE_MIN) is a tap, not a swipe: the board must not move.
  const preTap = (await state()).slice();
  const preTapMoves = await moves();
  await swipe(swDir, 6);
  assert.deepEqual(await state(), preTap, 'a sub-threshold drag does not move the board (it is a tap)');
  assert.equal(await moves(), preTapMoves, 'a sub-threshold drag counts no move');
  console.log(`ok 4 - swipe-to-move (${swDir}) slides like the arrow keys; no page scroll; sub-threshold drag is a tap`);

  // --- 4b. Drag lift on TOUCH (T-092): a live board swipe raises the floating
  // card ghost that follows the finger — the touch counterpart of e2e-play §5c
  // (which covers the mouse/pointer path). Dispatched on the grabbed TILE (not
  // the board) so `e.target.closest('button.tile')` resolves the start cell the
  // lift keys off, exactly like a real finger-down on a card. The ghost is read
  // synchronously mid-gesture (beginGhost/moveGhost are sync), so the check is
  // deterministic. The gesture may also slide the board — irrelevant to the lift,
  // and §5 reloads a fresh board next.
  const touchLift = await page.evaluate((dist) => {
    const board = document.getElementById('board');
    const r = board.getBoundingClientRect();
    const cx = Math.round(r.left + r.width / 2), cy = Math.round(r.top + r.height / 2);
    const tile = (document.elementFromPoint(cx, cy) || {}).closest
      ? document.elementFromPoint(cx, cy).closest('button.tile') : null;
    const target = tile || board.querySelector('button.tile');
    const b = target.getBoundingClientRect();
    const sx = Math.round(b.left + b.width / 2), sy = Math.round(b.top + b.height / 2);
    const mk = (type, x, y) => {
      const t = new Touch({ identifier: 1, target: target, clientX: x, clientY: y });
      const isEnd = type === 'touchend';
      return new TouchEvent(type, { cancelable: true, bubbles: true,
        touches: isEnd ? [] : [t], targetTouches: isEnd ? [] : [t], changedTouches: [t] });
    };
    target.dispatchEvent(mk('touchstart', sx, sy));
    const before = window.bhqTest.ghost();               // grab-only: no ghost yet
    target.dispatchEvent(mk('touchmove', sx + dist, sy));
    const g1 = window.bhqTest.ghost();
    target.dispatchEvent(mk('touchmove', sx + dist * 2, sy));
    const g2 = window.bhqTest.ghost();
    target.dispatchEvent(mk('touchend', sx + dist * 2, sy));
    const after = window.bhqTest.ghost();
    return { before, g1, g2, after };
  }, 40);
  assert.equal(touchLift.before, null, 'touch: no lift ghost before the finger moves');
  assert.ok(touchLift.g1 && touchLift.g2, 'touch: a live swipe raises the floating card ghost');
  const tShift = Math.abs(touchLift.g2.x - touchLift.g1.x) + Math.abs(touchLift.g2.y - touchLift.g1.y);
  assert.ok(tShift > 20, `touch: the lift follows the finger (ghost moved ${tShift.toFixed(0)}px)`);
  assert.equal(touchLift.after, null, 'touch: the ghost is gone once the swipe ends');
  console.log('ok 4b - touch drag lift ghost follows the finger (T-092)');

  // --- 5. Tap opens the card detail view (T-066, DEC-090): on mobile a
  // stationary tap opens the enlarged card and NEVER moves the board. A tap
  // surfaces as the tile's synthetic click (the swipe handler above proved a
  // sub-threshold touch is a tap, not a swipe — swipeHandled stays clear, so the
  // click reaches the detail-open handler). Driven here by the tile's own click
  // — exactly the event a tap yields — on the still-loaded 6×6 (art hidden, so
  // the enlarged card shows the parchment face). Verifies the detail path holds
  // moves nothing. Reload for a clean board first: the section-4 swipes were
  // *dispatched* TouchEvents, which (unlike a real gesture) never fire the
  // synthetic click that clears the swipe latch — a reload resets it so this
  // tap is a plain tap, exactly the real-mobile case. Section 3's hideCardArt is
  // still in force (restored only in the finally), so every level-9 PNG stays
  // physically held out across this reload — the parchment-face assertion below
  // is deterministic, not "green-by-accident".
  await page.goto(BUILT_URL + '?level=9');
  await page.waitForFunction(() => window.bhqTest && window.bhqTest.state().length === 36);
  // Wait for every board art layer to 404 and drop out first (the files are held
  // out): this populates the `missingArt` cache so openDetail takes the no-art
  // branch deterministically — no async 404 race on the detail img count below.
  await page.waitForFunction(() => document.querySelectorAll('#board img.tile-art').length === 0);
  const preTapState = (await state()).slice();
  const preTapMv = await moves();
  const tapCell = preTapState.findIndex((_, i) => i !== preTapState.indexOf(35));
  await page.evaluate((cell) => document.querySelector(`button[data-cell="${cell}"]`).click(), tapCell);
  await page.waitForSelector('#detail', { state: 'visible' });
  assert.deepEqual(await state(), preTapState, 'a tap opens the detail view without moving the board');
  assert.equal(await moves(), preTapMv, 'a tap counts no move');
  assert.equal(await page.locator('#detailArt img').count(), 0, 'art hidden → detail shows the parchment face');
  await page.click('#detailClose');
  assert.equal(await page.locator('#detail').isVisible(), false, 'the ✕ closes the detail view');
  console.log('ok 5 - tap opens the card detail view (no move, parchment face); ✕ closes it');

  assert.deepEqual(pageErrors, [], 'no unexpected page/console errors');
  console.log('e2e-mobile: all green (screenshot: logs/t026-6x6-mobile.png)');
} finally {
  await browser.close();
  // Put any hidden real art back first (section 3), then remove only what this
  // run created — never a real generated asset.
  restoreArt();
  for (const p of madeFixtures) if (fs.existsSync(p)) fs.unlinkSync(p);
  for (const d of madeDirs) {
    if (fs.existsSync(d) && fs.readdirSync(d).length === 0) fs.rmdirSync(d);
  }
}
