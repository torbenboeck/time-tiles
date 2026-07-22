// T-009 tile-renderer e2e: drives the BUILT artifact (run `node build.mjs`
// first) at a 360px phone viewport and verifies the spec/05 tile anatomy on a
// 3×3 (campaign level 1, tutorial) and a 6×6 (level 9, via the ?level dev
// affordance, DEC-023) board:
//   - illustration layer: <img> from assets/cards/<id>.webp; missing file =>
//     graceful parchment-face fallback (DEC-024) — exercised BOTH ways on the
//     3×3 by hermetically hiding every level-1 card image except one (T-064), so
//     one art layer loads and the other seven fall back, whatever art is on disk;
//   - translucent title band (T-061/DEC-087): the span always holds the FULL
//     title (no ellipsis); ONE uniform font across the board (≥ 11px floor, ≤
//     15px cap); a fixed whole-line band box that never spills outside the tile.
//     At 3×3 the title renders in full; at 6×6 a long title is a clean
//     whole-line preview (full text via the T-066 detail view);
//   - year cartouche on tutorial levels only, font ≥ 10px;
//   - settled marker: laurel + .settled exactly on tiles sitting at their
//     solved cell, aria-label suffix, re-derived after a move;
//   - tap targets ≥ 44px on both grids.
// Screenshots for the human visual check land in logs/ (gitignored):
// logs/t009-3x3.png and logs/t009-6x6.png. Exit 0 = green.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { BUILT_URL, cardFile, EVENTS_DIR, REPO, extractEngine, hideCardArt, restoreHeldArt, tapMove, unlockFullBuild } from './helpers.mjs';
import { loadCatalog } from '../scripts/lib/catalog.mjs';

const eng = extractEngine();

// Node-side regeneration of the level the page must show (same frozen pipeline
// as the page: seed -> sampleEvents -> shuffleBoard, DEC-020; locale en). The
// campaign deals WITHOUT REPLACEMENT (T-072/DEC-097), so a level excludes every
// card its run's earlier levels used — replicate that running deal so the
// expected EVENTS match the page (cells are unaffected: excludeIds is applied
// after the seeded shuffle, so the rng entering shuffleBoard is unchanged).
const TILES_CATALOG = loadCatalog(EVENTS_DIR);
function campaignExcludes(levelNo) {
  const used = new Set();
  for (let n = 1; n < levelNo; n++) {
    const c = eng.genCampaignLevel(n, eng.CAMPAIGN_SALT);
    const res = eng.levelPool(c, TILES_CATALOG.byCategory, 'en');
    const ev = eng.sampleEvents(res.pool, c.cards, eng.createRng(c.seed),
      { ...c.sample, avoidIds: res.avoidIds, excludeIds: [...used] }).events;
    for (const e of ev) used.add(e.id);
  }
  return [...used];
}
function expectedLevel(levelNo) {
  const config = eng.genCampaignLevel(levelNo, eng.CAMPAIGN_SALT);
  const resolved = eng.levelPool(config, TILES_CATALOG.byCategory, 'en');
  const rng = eng.createRng(config.seed);
  const opts = { ...config.sample, avoidIds: resolved.avoidIds, excludeIds: campaignExcludes(levelNo) };
  const sample = eng.sampleEvents(resolved.pool, config.cards, rng, opts);
  const board = eng.shuffleBoard(config.grid, config.shuffle.steps, rng);
  return { config, events: sample.events, cells: board.cells };
}

// Settled = tile id equals its cell index (ascending year = reading order);
// the blank is a div, not a card, so it never counts.
function fixedPoints(cells) {
  const out = [];
  for (let i = 0; i < cells.length; i++) {
    if (cells[i] === i && cells[i] !== cells.length - 1) out.push(i);
  }
  return out;
}

// Per-tile anatomy snapshot, evaluated in the page.
function tileFacts(page) {
  return page.evaluate(() => {
    return Array.from(document.querySelectorAll('button.tile')).map((b) => {
      const band = b.querySelector('.tile-band');
      const span = b.querySelector('.tile-title');
      const cs = getComputedStyle(span);
      const fs = parseFloat(cs.fontSize);
      const fontWeight = parseInt(cs.fontWeight, 10);
      const spanH = span.getBoundingClientRect().height;
      const rect = b.getBoundingClientRect();
      // Laurel VISIBILITY, not mere DOM presence (T-070): a settled laurel that
      // is rendered zero-size, or fully painted over by the year cartouche, is
      // the regression the count check missed. Capture the laurel's rendered box
      // and the intersection AREA of its bounding box with the year cartouche's,
      // so the assertions below can prove it is on screen and not occluded.
      const laurelEl = b.querySelector('.tile-laurel');
      const yearEl2 = b.querySelector('.tile-year');
      const lr = laurelEl ? laurelEl.getBoundingClientRect() : null;
      const yr = yearEl2 ? yearEl2.getBoundingClientRect() : null;
      const laurelYearOverlap = (lr && yr)
        ? Math.max(0, Math.min(lr.right, yr.right) - Math.max(lr.left, yr.left)) *
          Math.max(0, Math.min(lr.bottom, yr.bottom) - Math.max(lr.top, yr.top))
        : 0;
      // T-090: the laurel now lives INSIDE the title band (over the opaque
      // parchment strip), beside the title text — not over the illustration.
      // Prove it by checking the laurel box sits within the band box (±1px).
      const bandRect = band.getBoundingClientRect();
      const laurelInBand = lr
        ? (lr.top >= bandRect.top - 1 && lr.bottom <= bandRect.bottom + 1 &&
           lr.left >= bandRect.left - 1 && lr.right <= bandRect.right + 1)
        : false;
      return {
        cell: Number(b.dataset.cell),
        w: rect.width,
        h: rect.height,
        title: span.textContent,
        fontSize: fs,
        fontWeight,
        lines: Math.round(spanH / (fs * 1.15)),
        bandH: band.getBoundingClientRect().height,
        bandClipped: band.scrollHeight > band.clientHeight + 1,
        settled: b.classList.contains('settled'),
        laurels: b.querySelectorAll('.tile-laurel svg').length,
        laurelBox: lr ? { w: lr.width, h: lr.height } : null,
        laurelColor: laurelEl ? getComputedStyle(laurelEl).color : null,
        laurelYearOverlap,
        laurelInBand,
        years: b.querySelectorAll('.tile-year').length,
        ariaLabel: b.getAttribute('aria-label'),
        artIds: Array.from(b.querySelectorAll('img.tile-art'))
          .map((i) => i.getAttribute('src'))
      };
    });
  });
}

function assertAnatomy(facts, expected, { tutorial, requireNoClip }) {
  const byTile = new Map();
  for (const f of facts) byTile.set(f.cell, f);
  assert.equal(facts.length, expected.cells.length - 1, 'one card per non-blank cell');
  const settledCells = new Set(fixedPoints(expected.cells));
  // T-061/DEC-087: ONE uniform font size for every tile of a board (no per-tile
  // jitter), scaling with the grid but at the 11px readability floor at 6×6.
  const fontSizes = new Set(facts.map((f) => f.fontSize));
  assert.equal(fontSizes.size, 1, `uniform font across the board (got ${[...fontSizes].join(',')})`);
  for (const f of facts) {
    const ev = expected.events[expected.cells[f.cell]];
    assert.ok(f.w >= 44 && f.h >= 44, `tap target >= 44px (got ${f.w}x${f.h})`);
    // The DOM always carries the FULL title (aria-label + the span text); the
    // band may PREVIEW it (clean whole-line clip) on a small 6×6 tile — full
    // text is one tap away (T-066). The text content is never abbreviated.
    assert.equal(f.title, ev.title.en, 'band span carries the FULL localised title');
    assert.ok(f.fontSize >= 11, `band font >= 11px floor (got ${f.fontSize})`);
    assert.ok(f.fontSize <= 15, `band font <= 15px cap (got ${f.fontSize})`);
    // T-083: the board title must be NON-bold (crowds the art less; contrast now
    // comes from the recipe-C art + opaque band, not a heavy weight).
    assert.ok(f.fontWeight < 600, `board title is non-bold (got font-weight ${f.fontWeight})`);
    // T-083: the band takes LESS of the tile — it may never exceed the slimmed
    // BAND_MAX_FRAC (0.55) of the tile height, so a strip of the illustration shows.
    assert.ok(f.bandH <= f.h * 0.55 + 1, `band <= 55% of the tile (got ${Math.round(f.bandH)}/${Math.round(f.h)})`);
    // The band is a fixed box that never spills OUTSIDE the tile (overflow is
    // clipped within), so a title can never overlap neighbours or the grid.
    assert.ok(f.bandH <= f.h + 0.5, 'band never taller than the tile (no outward overflow)');
    if (requireNoClip) {
      // Where the tile is large enough (3×3), the whole title renders unclipped.
      assert.equal(f.bandClipped, false, `band must not clip on a large tile: "${f.title}"`);
    }
    assert.equal(f.years, tutorial ? 1 : 0,
      tutorial ? 'tutorial level shows a year cartouche' : 'years hidden outside tutorial');
    const want = settledCells.has(f.cell);
    assert.equal(f.settled, want, `settled class on cell ${f.cell}`);
    assert.equal(f.laurels, want ? 1 : 0, `laurel only on settled tiles (cell ${f.cell})`);
    if (want) {
      // T-070: the settled laurel must be VISIBLE, not just present in the DOM.
      // It must have a real rendered box and must NOT be painted over by the year
      // cartouche (on tutorial deep-time cards the long year string used to span
      // the whole tile top and cover the top-left laurel — the shipped regression).
      assert.ok(f.laurelBox && f.laurelBox.w > 0 && f.laurelBox.h > 0,
        `settled laurel has a non-zero rendered box (cell ${f.cell})`);
      // T-090: the laurel must render INSIDE the title band (over the opaque
      // parchment, beside the title text) — never over the illustration, where a
      // busy sketch swallowed it at 6×6 on a phone.
      assert.ok(f.laurelInBand,
        `settled laurel sits inside the title band, beside the title (cell ${f.cell})`);
      // Zero bounding-box intersection area ⇒ the cartouche cannot cover the laurel.
      assert.equal(f.laurelYearOverlap, 0,
        `year cartouche must not cover the settled laurel (cell ${f.cell})`);
      // T-082: the laurel is now GREEN (not the old low-contrast sepia that read
      // brown-on-brown over the art). Assert the rendered colour is dominantly
      // green so a regression back to a brown/sepia tint fails the gate.
      const rgb = (f.laurelColor || '').match(/\d+/g)?.map(Number);
      assert.ok(rgb && rgb.length >= 3, `laurel has a computed colour (cell ${f.cell})`);
      assert.ok(rgb[1] > rgb[0] + 20 && rgb[1] > rgb[2] + 20,
        `settled laurel is green (got ${f.laurelColor}, cell ${f.cell})`);
    }
    assert.equal(f.ariaLabel, want ? ev.title.en + ' — In place' : ev.title.en,
      'aria-label carries the settled state');
  }
  return byTile;
}

// T-091: the merged HUD is ONE compact row — a two-line status block
// (chapter/level on line 1, the move counter on line 2) sits LEFT of the four
// 44px icon buttons, which sit RIGHT. Assert the single-row contract with no
// wrap and no overlap at 360px, across both the 3×3 and 6×6 campaign grids.
async function assertHud(page, gridLabel) {
  const h = await page.evaluate(() => {
    const r = (el) => el.getBoundingClientRect();
    const info = document.querySelector('.hud-info');
    const bar = document.querySelector('.icon-bar');
    const hud = document.querySelector('.hud');
    const lvl = document.getElementById('levelLabel');
    const mv = document.getElementById('moveCounter');
    const lines = (el) => Math.round(r(el).height / parseFloat(getComputedStyle(el).lineHeight));
    const btns = Array.from(bar.querySelectorAll('.icon-btn'));
    return {
      infoRight: r(info).right, barLeft: r(bar).left, hudH: r(hud).height,
      lvlTop: r(lvl).top, mvTop: r(mv).top,
      lvlLines: lines(lvl), mvLines: lines(mv),
      lvlText: lvl.textContent, lvlClipped: lvl.scrollWidth > lvl.clientWidth + 1,
      btnCount: btns.length,
      minBtn: Math.min(...btns.map((b) => Math.min(r(b).width, r(b).height)))
    };
  });
  // The status block sits LEFT of the icons with no horizontal overlap (icons
  // stay flush RIGHT) — the core "text left / icons right, one row" contract.
  assert.ok(h.infoRight <= h.barLeft + 0.5,
    `${gridLabel}: status block does not overlap the icons (info.right ${Math.round(h.infoRight)} <= bar.left ${Math.round(h.barLeft)})`);
  // ONE row: the whole HUD is about as tall as the icon row, not two stacked
  // rows (the pre-T-091 layout was ~80px; a single row is < 64px).
  assert.ok(h.hudH <= 64, `${gridLabel}: HUD is a single row (got ${Math.round(h.hudH)}px tall)`);
  assert.equal(h.btnCount, 4, `${gridLabel}: exactly four HUD icons`);
  assert.ok(h.minBtn >= 44, `${gridLabel}: HUD icons keep the 44px touch floor (got ${Math.round(h.minBtn)})`);
  // Two-line status block: chapter+level ABOVE the move counter, each on ONE
  // line (no wrap) — the play-test-#4 compaction decision.
  assert.equal(h.lvlLines, 1, `${gridLabel}: chapter+level stays on one line (no wrap)`);
  assert.equal(h.mvLines, 1, `${gridLabel}: move counter stays on one line (no wrap)`);
  assert.ok(h.mvTop > h.lvlTop + 1, `${gridLabel}: the move counter is the SECOND line, below the level label`);
  // The standard campaign chapter+level label fits un-clipped at 360px (the
  // kids skin / long daily label may ellipsize on their busier rows — a
  // documented, HUD-only, spec-permitted degradation, T-091/DEC-121).
  assert.equal(h.lvlClipped, false, `${gridLabel}: campaign chapter+level renders un-clipped ("${h.lvlText}")`);
  return h;
}

const exp1 = expectedLevel(1);
const exp9 = expectedLevel(9);
assert.equal(exp1.config.grid, 3, 'level 1 is the 3x3 band');
assert.equal(exp9.config.grid, 6, 'level 9 is the 6x6 band');
assert.equal(exp9.config.yearsVisible, false, 'level 9 is past the tutorial');

// Self-heal from any prior crashed run before we touch the tree (T-064).
restoreHeldArt();

// One level-1 event keeps its art (the fixture) while the rest are hidden below,
// so exactly one art layer loads and the other seven fall back — exercising both
// renderer paths on one board regardless of what art is on disk. If the fixture
// event has no real PNG yet (bare checkout), stand in a 1×1; never overwrite a
// real file.
const fixtureId = exp1.events[0].id;
const fixturePath = cardFile(fixtureId); // per-pool location (T-051)
const fixtureDir = path.dirname(fixturePath);
const PNG_1PX = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64');
const madeDir = !fs.existsSync(fixtureDir);
if (madeDir) fs.mkdirSync(fixtureDir, { recursive: true });
const madeFixture = !fs.existsSync(fixturePath);
if (madeFixture) fs.writeFileSync(fixturePath, PNG_1PX);
// Restore fn for the level-1 art hidden inside the try (assigned there so a
// throw before the hide leaves it a harmless no-op).
let restoreArt = () => {};

const SHOTS_DIR = path.join(REPO, 'logs');
fs.mkdirSync(SHOTS_DIR, { recursive: true });

const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage({
    locale: 'en-US',
    viewport: { width: 360, height: 740 } // mobile-first acceptance viewport
  });
  await unlockFullBuild(page); // T-095: direct-boots ?level=9 (chapter 6, demo-locked) — run full
  const pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(String(e)));
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    const url = (m.location() && m.location().url) || '';
    if (/assets\/(cards|bunny)\/[^?]+\.(png|webp)$/.test(url)) return; // hidden-card 404s (per-pool path, fallback) + bunny sheet fallback are expected (DEC-024, T-018)
    pageErrors.push('console.error: ' + m.text());
  });

  // --- 3x3, tutorial (level 1, via ?level: a plain load lands on the T-030
  //     menu — the direct boot keeps this an anatomy-only test) ---------------
  // Hide every level-1 card PNG except the fixture event's, so exactly one art
  // layer loads and the other seven exercise the parchment fallback (DEC-024),
  // whatever real art is on disk (T-064). Restored before the 6×6 section.
  restoreArt = hideCardArt(exp1.events.map((e) => e.id).filter((id) => id !== fixtureId));
  await page.goto(BUILT_URL + '?level=1');
  await page.waitForFunction(() => window.bhqTest && window.bhqTest.state().length > 0);
  // Level 1 opens under its tutorial popup (T-010) — dismiss it so the anatomy
  // pass sees the bare board and the ok-2 tile click isn't intercepted.
  await page.click('#tutorialNext');
  const state0 = await page.evaluate(() => window.bhqTest.state());
  assert.deepEqual(state0, exp1.cells, 'page board equals seeded Node regeneration');

  // The fixture image loads; the 7 missing ones error out and are removed.
  await page.waitForFunction(() => {
    // #board-scoped so this is unambiguously about the TILES' own art layers.
    const imgs = document.querySelectorAll('#board img.tile-art');
    return imgs.length === 1 && imgs[0].complete && imgs[0].naturalWidth > 0;
  });
  const facts3 = await tileFacts(page);
  assertAnatomy(facts3, exp1, { tutorial: true, requireNoClip: true });
  const artTile = facts3.find((f) => f.artIds.length > 0);
  assert.equal(exp1.events[state0[artTile.cell]].id, fixtureId,
    'the surviving art layer sits on the fixture event\'s tile');
  assert.match(artTile.artIds[0], new RegExp('assets/cards/.+/' + fixtureId + '\\.webp$'),
    'art src follows the per-pool card path (T-051/T-094: assets/cards/<pool>/<id>.webp)');
  const yearFs = await page.evaluate(() =>
    Math.min(...Array.from(document.querySelectorAll('#board .tile-year'))
      .map((y) => parseFloat(getComputedStyle(y).fontSize))));
  assert.ok(yearFs >= 10, `year cartouche font >= 10px (got ${yearFs})`);
  console.log('ok 1 - 3x3 anatomy: art + fallback faces, full titles, no clipping, cartouches');

  // T-091: the merged HUD row on the 3×3 board (single row, text left / icons right).
  await assertHud(page, '3x3');
  console.log('ok 1a - 3x3 HUD: single compact row, two-line status left of the 44px icons, no wrap/overlap');

  // Card detail view (T-066): a tap opens the fixture card enlarged for
  // full-length reading. Level 1 is a tutorial level, so the year IS shown here
  // (it is already visible on the board); the fixture card keeps its art layer.
  const fixtureCell = state0.indexOf(exp1.events.findIndex((e) => e.id === fixtureId));
  await page.click(`button[data-cell="${fixtureCell}"]`);
  assert.equal(await page.locator('#detail').isVisible(), true, 'tap opens the detail view');
  assert.equal(await page.locator('#detailArt img').count(), 1, 'detail view enlarges the card art (fixture has a PNG)');
  assert.equal(await page.locator('#detailYear').isVisible(), true, 'tutorial level shows the year in the detail view');
  const beforeDetailMoves = await page.evaluate(() => window.bhqTest.moves());
  await page.click('#detailClose');
  assert.equal(await page.locator('#detail').isVisible(), false, 'the ✕ closes the detail view');
  assert.equal(await page.evaluate(() => window.bhqTest.moves()), beforeDetailMoves,
    'opening/closing the detail view moves nothing');
  console.log('ok 1b - card detail view: enlarged art, year shown on a tutorial level, no move');

  // Settled marker re-derives after a real move through the UI (keyboard now —
  // tap opens the detail view, DEC-090). Prefer a distance-≥2 (row/column
  // MULTI-slide) cell so tapMove's multi-slide decomposition is genuinely
  // exercised; fall back to any slideable cell when the blank sits dead-centre.
  const nT = eng.gridSizeOf(state0);
  const bT = eng.blankIndex(state0);
  const distOf = (i) => Math.floor(i / nT) === Math.floor(bT / nT)
    ? Math.abs((i % nT) - (bT % nT)) : Math.abs(Math.floor(i / nT) - Math.floor(bT / nT));
  const farLegal = state0.findIndex((_, i) => eng.canSlide(state0, i) && distOf(i) >= 2);
  const legal = farLegal >= 0 ? farLegal : state0.findIndex((_, i) => eng.canSlide(state0, i));
  const after = eng.slideTap(state0, legal);
  // T-069: a move must REPOSITION the existing tile nodes, not tear the board
  // down and re-create every <img> (which re-requested/re-decoded the art and made
  // the board flash). Tag the live art + tile nodes, slide, then prove the SAME
  // nodes are still on the board — a full rebuild would drop these markers.
  const markedImgs = await page.evaluate(() => {
    const imgs = document.querySelectorAll('#board img.tile-art');
    imgs.forEach((img) => { img.dataset.reuse = 't069'; });
    document.querySelectorAll('#board button.tile').forEach((b) => { b.dataset.reuse = 't069'; });
    return imgs.length;
  });
  assert.ok(markedImgs > 0, 'a live art layer exists to test node reuse against');
  await tapMove(page, eng, legal);
  const reuse = await page.evaluate(() => {
    const imgs = Array.from(document.querySelectorAll('#board img.tile-art'));
    const btns = Array.from(document.querySelectorAll('#board button.tile'));
    return {
      imgCount: imgs.length,
      imgsKept: imgs.every((img) => img.dataset.reuse === 't069'),
      btnsKept: btns.every((b) => b.dataset.reuse === 't069')
    };
  });
  assert.equal(reuse.imgCount, markedImgs, 'no art layer added or dropped by a move');
  assert.ok(reuse.imgsKept, 'T-069: tile-art <img> nodes survive a move (no reload/flash)');
  assert.ok(reuse.btnsKept, 'T-069: tile buttons are repositioned, not rebuilt, on a move');
  const factsMoved = await tileFacts(page);
  const wantSettled = new Set(fixedPoints(after.cells));
  for (const f of factsMoved) {
    assert.equal(f.settled, wantSettled.has(f.cell), `settled re-derived (cell ${f.cell})`);
  }
  console.log('ok 2 - settled marker tracks the board state across a move; tile nodes reused (T-069)');

  await page.screenshot({ path: path.join(SHOTS_DIR, 't009-3x3.png') });

  // Put the level-1 art back: the 6×6 section runs against the real, fully-arted
  // board (the shipped state), so no hiding there.
  restoreArt();
  restoreArt = () => {};

  // --- 6x6, post-tutorial (level 9 via ?level, DEC-023) ----------------------
  await page.goto(BUILT_URL + '?level=9');
  await page.waitForFunction(() => window.bhqTest && window.bhqTest.state().length === 36);
  const config9 = await page.evaluate(() => window.bhqTest.config());
  assert.equal(config9.level, 9);
  assert.equal(config9.grid, 6);
  const state9 = await page.evaluate(() => window.bhqTest.state());
  assert.deepEqual(state9, exp9.cells, '?level=9 board equals seeded Node regeneration');
  // Board must fit the 360px viewport (mobile-first hard requirement).
  const boardBox = await page.locator('#board').boundingBox();
  assert.ok(boardBox.width <= 360, `6x6 board fits 360px (got ${boardBox.width})`);
  // Every level-9 card has art now; wait until each art layer has loaded (none
  // pending or errored) before measuring the anatomy. Derive the expected count
  // from disk so a partial checkout still passes (only the present PNGs load).
  const artOn9 = exp9.events.filter(
    (e) => fs.existsSync(cardFile(e.id))).length;
  await page.waitForFunction((want) => {
    const imgs = document.querySelectorAll('#board img.tile-art');
    return imgs.length === want && Array.from(imgs).every((i) => i.complete && i.naturalWidth > 0);
  }, artOn9);
  // At 6×6 on a 360px phone the tile is only ~44–50px wide, so a long title
  // cannot render at the 11px floor (DEC-087): the band shows a clean whole-line
  // PREVIEW (no ellipsis, no outward spill), full text via T-066. So we assert
  // the uniform-font + no-outward-overflow contract, not full-title-visible.
  const facts6 = await tileFacts(page);
  assertAnatomy(facts6, exp9, { tutorial: false, requireNoClip: false });
  const fs6 = new Set(facts6.map((f) => f.fontSize));
  assert.deepEqual([...fs6], [11], `6×6 uniform font sits at the 11px floor (got ${[...fs6].join(',')})`);
  console.log('ok 3 - 6x6 anatomy at 360px: 35 cards >= 44px, uniform 11px band, whole-line preview, no cartouches');

  // T-091: same single-row HUD contract holds on the densest 6×6 grid at 360px.
  await assertHud(page, '6x6');
  console.log('ok 3a - 6x6 HUD: single compact row, two-line status left of the 44px icons, no wrap/overlap');

  // Card detail view on a NON-tutorial board (T-066): the enlarged view must
  // NOT reveal the year — the year is exactly the puzzle's answer and is hidden
  // on the board here, so leaking it in the detail view would be a cheat. The
  // full title still shows (that is the point of the enlarge).
  const card9 = state9.findIndex((_, i) => i !== state9.indexOf(35));
  await page.click(`button[data-cell="${card9}"]`);
  assert.equal(await page.locator('#detail').isVisible(), true, 'tap opens the detail view on the 6×6');
  assert.equal(await page.locator('#detailTitle').textContent(), exp9.events[state9[card9]].title.en,
    'detail view shows the tapped card\'s full title');
  assert.equal(await page.locator('#detailYear').isVisible(), false,
    'NON-tutorial board: the detail view must NOT reveal the hidden year (anti-cheat)');
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('#detail').isVisible(), false, 'Escape closes the detail view');
  console.log('ok 3b - detail view hides the year on a non-tutorial board (no answer leak)');

  await page.screenshot({ path: path.join(SHOTS_DIR, 't009-6x6.png') });

  assert.deepEqual(pageErrors, [], 'no unexpected page/console errors');
  console.log('e2e-tiles: all green (screenshots: logs/t009-3x3.png, logs/t009-6x6.png)');
} finally {
  await browser.close();
  // Put any hidden real art back first, then remove only what this run created —
  // never a real generated asset.
  restoreArt();
  if (madeFixture && fs.existsSync(fixturePath)) fs.unlinkSync(fixturePath);
  if (madeDir && fs.existsSync(fixtureDir) && fs.readdirSync(fixtureDir).length === 0) {
    fs.rmdirSync(fixtureDir);
  }
}
