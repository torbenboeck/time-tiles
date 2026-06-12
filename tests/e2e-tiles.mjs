// T-009 tile-renderer e2e: drives the BUILT artifact (run `node build.mjs`
// first) at a 360px phone viewport and verifies the spec/05 tile anatomy on a
// 3×3 (campaign level 1, tutorial) and a 6×6 (level 71, via the ?level dev
// affordance, DEC-023) board:
//   - illustration layer: <img> from art/cards/<id>.png; missing file =>
//     graceful parchment-face fallback (DEC-024) — exercised both ways with a
//     temporary fixture PNG, since no real card art exists until T-019+;
//   - translucent title band: full title text always present (no ellipsis),
//     auto-shrunk font ≥ the 10px floor, >2 lines only at the floor (DEC-022),
//     band never taller than the tile;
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
import { BUILT_URL, EVENTS_DIR, REPO, extractEngine } from './helpers.mjs';
import { loadCatalog } from '../scripts/lib/catalog.mjs';

const eng = extractEngine();

// Node-side regeneration of the level the page must show (same frozen pipeline
// as the page: seed -> sampleEvents -> shuffleBoard, DEC-020; locale en).
function expectedLevel(levelNo) {
  const catalog = loadCatalog(EVENTS_DIR);
  const config = eng.genCampaignLevel(levelNo, eng.CAMPAIGN_SALT);
  const resolved = eng.levelPool(config, catalog.byCategory, 'en');
  const rng = eng.createRng(config.seed);
  const opts = { ...config.sample, avoidIds: resolved.avoidIds };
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
      const fs = parseFloat(getComputedStyle(span).fontSize);
      const spanH = span.getBoundingClientRect().height;
      const rect = b.getBoundingClientRect();
      return {
        cell: Number(b.dataset.cell),
        w: rect.width,
        h: rect.height,
        title: span.textContent,
        fontSize: fs,
        lines: Math.round(spanH / (fs * 1.15)),
        bandH: band.getBoundingClientRect().height,
        bandClipped: band.scrollHeight > band.clientHeight + 1,
        settled: b.classList.contains('settled'),
        laurels: b.querySelectorAll('.tile-laurel svg').length,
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
  for (const f of facts) {
    const ev = expected.events[expected.cells[f.cell]];
    assert.ok(f.w >= 44 && f.h >= 44, `tap target >= 44px (got ${f.w}x${f.h})`);
    assert.equal(f.title, ev.title.en, 'band carries the FULL localised title');
    assert.ok(f.fontSize >= 10, `band font >= 10px floor (got ${f.fontSize})`);
    assert.ok(f.fontSize <= 15, `band font <= start size (got ${f.fontSize})`);
    if (f.lines > 2) {
      assert.equal(f.fontSize, 10,
        `>2 lines only after shrinking to the floor (DEC-022): "${f.title}"`);
    }
    assert.ok(f.bandH <= f.h + 0.5, 'band never taller than the tile');
    if (requireNoClip) {
      assert.equal(f.bandClipped, false, `band must not clip: "${f.title}"`);
    }
    assert.equal(f.years, tutorial ? 1 : 0,
      tutorial ? 'tutorial level shows a year cartouche' : 'years hidden outside tutorial');
    const want = settledCells.has(f.cell);
    assert.equal(f.settled, want, `settled class on cell ${f.cell}`);
    assert.equal(f.laurels, want ? 1 : 0, `laurel only on settled tiles (cell ${f.cell})`);
    assert.equal(f.ariaLabel, want ? ev.title.en + ' — In place' : ev.title.en,
      'aria-label carries the settled state');
  }
  return byTile;
}

const exp1 = expectedLevel(1);
const exp71 = expectedLevel(71);
assert.equal(exp1.config.grid, 3, 'level 1 is the 3x3 band');
assert.equal(exp71.config.grid, 6, 'level 71 is the 6x6 band');
assert.equal(exp71.config.yearsVisible, false, 'level 71 is past the tutorial');

// Fixture art for ONE level-1 event so both renderer paths run (real art does
// not exist until T-019+). 1x1 transparent PNG; never overwrite a real file.
const CARDS_DIR = path.join(REPO, 'art', 'cards');
const fixtureId = exp1.events[0].id;
const fixturePath = path.join(CARDS_DIR, fixtureId + '.png');
const PNG_1PX = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64');
const madeDir = !fs.existsSync(CARDS_DIR);
if (madeDir) fs.mkdirSync(CARDS_DIR, { recursive: true });
const madeFixture = !fs.existsSync(fixturePath);
if (madeFixture) fs.writeFileSync(fixturePath, PNG_1PX);

const SHOTS_DIR = path.join(REPO, 'logs');
fs.mkdirSync(SHOTS_DIR, { recursive: true });

const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage({
    locale: 'en-US',
    viewport: { width: 360, height: 740 } // mobile-first acceptance viewport
  });
  const pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(String(e)));
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    const url = (m.location() && m.location().url) || '';
    if (/art\/(cards|bunny)\/[^/]+\.png$/.test(url)) return; // expected until T-019+/T-024 (DEC-024, T-018)
    pageErrors.push('console.error: ' + m.text());
  });

  // --- 3x3, tutorial (level 1, via ?level: a plain load lands on the T-030
  //     menu — the direct boot keeps this an anatomy-only test) ---------------
  await page.goto(BUILT_URL + '?level=1');
  await page.waitForFunction(() => window.bhqTest && window.bhqTest.state().length > 0);
  // Level 1 opens under its tutorial popup (T-010) — dismiss it so the anatomy
  // pass sees the bare board and the ok-2 tile click isn't intercepted.
  await page.click('#tutorialNext');
  const state0 = await page.evaluate(() => window.bhqTest.state());
  assert.deepEqual(state0, exp1.cells, 'page board equals seeded Node regeneration');

  // The fixture image loads; the 7 missing ones error out and are removed.
  await page.waitForFunction(() => {
    // #board-scoped: the timeline strip (T-016, visible on tutorial levels)
    // renders its own art layers — this test is about the TILES.
    const imgs = document.querySelectorAll('#board img.tile-art');
    return imgs.length === 1 && imgs[0].complete && imgs[0].naturalWidth > 0;
  });
  const facts3 = await tileFacts(page);
  assertAnatomy(facts3, exp1, { tutorial: true, requireNoClip: true });
  const artTile = facts3.find((f) => f.artIds.length > 0);
  assert.equal(exp1.events[state0[artTile.cell]].id, fixtureId,
    'the surviving art layer sits on the fixture event\'s tile');
  assert.match(artTile.artIds[0], new RegExp('art/cards/' + fixtureId + '\\.png$'),
    'art src follows the catalog id naming (spec/03)');
  const yearFs = await page.evaluate(() =>
    Math.min(...Array.from(document.querySelectorAll('#board .tile-year'))
      .map((y) => parseFloat(getComputedStyle(y).fontSize))));
  assert.ok(yearFs >= 10, `year cartouche font >= 10px (got ${yearFs})`);
  console.log('ok 1 - 3x3 anatomy: art + fallback faces, full titles, no clipping, cartouches');

  // Settled marker re-derives after a real move through the UI.
  const legal = state0.findIndex((_, i) => eng.canSlide(state0, i));
  const after = eng.slideTap(state0, legal);
  await page.click(`button[data-cell="${legal}"]`);
  const factsMoved = await tileFacts(page);
  const wantSettled = new Set(fixedPoints(after.cells));
  for (const f of factsMoved) {
    assert.equal(f.settled, wantSettled.has(f.cell), `settled re-derived (cell ${f.cell})`);
  }
  console.log('ok 2 - settled marker tracks the board state across a move');

  await page.screenshot({ path: path.join(SHOTS_DIR, 't009-3x3.png') });

  // --- 6x6, post-tutorial (level 71 via ?level, DEC-023) ----------------------
  await page.goto(BUILT_URL + '?level=71');
  await page.waitForFunction(() => window.bhqTest && window.bhqTest.state().length === 36);
  const config71 = await page.evaluate(() => window.bhqTest.config());
  assert.equal(config71.level, 71);
  assert.equal(config71.grid, 6);
  const state71 = await page.evaluate(() => window.bhqTest.state());
  assert.deepEqual(state71, exp71.cells, '?level=71 board equals seeded Node regeneration');
  // Board must fit the 360px viewport (mobile-first hard requirement).
  const boardBox = await page.locator('#board').boundingBox();
  assert.ok(boardBox.width <= 360, `6x6 board fits 360px (got ${boardBox.width})`);
  // Wait until every missing-art <img> has errored out and been removed; only
  // the fixture event may legitimately keep its art layer if sampled here too.
  const fixtureOn71 = exp71.events.filter((e) => e.id === fixtureId).length;
  await page.waitForFunction((want) =>
    document.querySelectorAll('#board img.tile-art').length === want, fixtureOn71);
  // Portrait tiles (DEC-025) give the band enough height that NO catalog title
  // clips, even at 6×6 — the strongest form of "ellipsis forbidden".
  const facts6 = await tileFacts(page);
  assertAnatomy(facts6, exp71, { tutorial: false, requireNoClip: true });
  console.log('ok 3 - 6x6 anatomy at 360px: 35 cards >= 44px, full unclipped titles, 10px floor, no cartouches');

  await page.screenshot({ path: path.join(SHOTS_DIR, 't009-6x6.png') });

  assert.deepEqual(pageErrors, [], 'no unexpected page/console errors');
  console.log('e2e-tiles: all green (screenshots: logs/t009-3x3.png, logs/t009-6x6.png)');
} finally {
  await browser.close();
  // Remove only what this run created — never a real generated asset.
  if (madeFixture && fs.existsSync(fixturePath)) fs.unlinkSync(fixturePath);
  if (madeDir && fs.existsSync(CARDS_DIR) && fs.readdirSync(CARDS_DIR).length === 0) {
    fs.rmdirSync(CARDS_DIR);
  }
}
