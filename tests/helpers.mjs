import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { loadCatalog, cardImgPath } from '../scripts/lib/catalog.mjs';

// Paths derive from this file's location so tests run from any checkout.
export const REPO = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
// Unit tests read the readable source; e2e (T-008 onwards) drives the built artifact.
export const SRC_PATH = path.join(REPO, 'src', 'index.src.html');
export const BUILT_PATH = path.join(REPO, 'index.html');
// Named BUILT_URL, not URL, to avoid shadowing the global URL class (B-002).
export const BUILT_URL = pathToFileURL(BUILT_PATH).href;
export const EVENTS_DIR = path.join(REPO, 'data', 'events');
export const DICT_FILES = {
  'da-DK': path.join(REPO, 'dict-da-dk.md'),
  'en-US': path.join(REPO, 'dict-en-us.md'),
  'de-DE': path.join(REPO, 'dict-de-de.md')
};

// Raw engine region between the anchors — also used by the DOM-free purity test.
export function engineSource() {
  const html = fs.readFileSync(SRC_PATH, 'utf8');
  const s = html.indexOf('// @@ENGINE_START@@');
  const e = html.indexOf('// @@ENGINE_END@@');
  if (s < 0 || e < 0) throw new Error('engineSource: engine anchors not found in src/index.src.html');
  return html.slice(s, e);
}

// --- Demo gate (T-095) ------------------------------------------------------
// The built artifact is the public web DEMO by default (a plain browser gets no
// TWA referrer). Suites that exercise the FULL game — campaign chapters 2+, free
// play — pre-seed the persistent unlock flag so they test the unlocked build,
// exactly as the paid Android app would run it. Call BEFORE the first goto; it
// runs on every navigation, so the unlock survives in-suite reloads. The demo
// gate's own behaviour (locked-by-default) is covered by e2e-demo.mjs.
export function unlockFullBuild(page) {
  return page.addInitScript(() => {
    try { localStorage.setItem('bhq-unlocked', '1'); } catch (e) { /* denied: the suite will surface it */ }
  });
}

// --- Art-hiding for the art-filled era (T-064) ------------------------------
// All card PNGs now exist, so e2e that must exercise the missing-art parchment
// fallback (DEC-024) can no longer rely on "no real art yet". These helpers
// temporarily relocate specific card PNGs into a gitignored hold dir (tmp/) and
// put them back, so the fallback path stays genuinely tested without ever
// deleting a real, git-tracked asset. The e2e run sequentially in CI, so a
// single shared hold dir is safe.
export const CARDS_DIR = path.join(REPO, 'assets', 'cards');
const ART_HOLD_DIR = path.join(REPO, 'tmp', 'e2e-art-hold');

// Card images live in per-pool folders (T-051): assets/cards/standard/<id>.webp or
// assets/cards/kids/<theme>/<id>.webp (512px WebP since T-094). Resolve an event id to
// its real on-disk file via the SAME shared cardImgPath() the manifest + runtime use, so
// the tests can never disagree with the game about where a card lives. The hold dir stays
// flat (keyed by <id>.webp) since ids are globally unique.
const _byId = loadCatalog().byId;
export function cardFile(id) {
  const ev = _byId[id];
  const rel = ev ? cardImgPath(ev) : 'assets/cards/standard/' + id + '.webp';
  return path.join(REPO, rel);
}

// Move any card art displaced by a previously-crashed run back into place. Call
// at the top of each art-aware e2e so a killed run cannot leave the tree missing
// real PNGs.
export function restoreHeldArt() {
  if (!fs.existsSync(ART_HOLD_DIR)) return;
  for (const f of fs.readdirSync(ART_HOLD_DIR)) {
    const held = path.join(ART_HOLD_DIR, f);
    const dest = cardFile(path.basename(f, '.webp')); // back to its per-pool folder (T-051)
    if (fs.existsSync(dest)) fs.unlinkSync(held); // real file already back; drop the stale hold copy
    else { fs.mkdirSync(path.dirname(dest), { recursive: true }); fs.renameSync(held, dest); }
  }
  if (fs.existsSync(ART_HOLD_DIR) && fs.readdirSync(ART_HOLD_DIR).length === 0) fs.rmdirSync(ART_HOLD_DIR);
}

// Temporarily relocate the given event ids' card PNGs out of assets/cards so those
// tiles exercise the missing-art fallback. Returns a restore() that moves every
// displaced file back — ALWAYS call it in a finally. Ids without a file on disk
// are skipped (already "missing").
export function hideCardArt(ids) {
  fs.mkdirSync(ART_HOLD_DIR, { recursive: true });
  const moved = [];
  for (const id of ids) {
    const src = cardFile(id); // per-pool location (T-051)
    if (fs.existsSync(src)) {
      fs.renameSync(src, path.join(ART_HOLD_DIR, id + '.webp'));
      moved.push(id);
    }
  }
  return function restore() {
    for (const id of moved) {
      const held = path.join(ART_HOLD_DIR, id + '.webp');
      const dest = cardFile(id);
      if (fs.existsSync(held)) { fs.mkdirSync(path.dirname(dest), { recursive: true }); fs.renameSync(held, dest); }
    }
    if (fs.existsSync(ART_HOLD_DIR) && fs.readdirSync(ART_HOLD_DIR).length === 0) fs.rmdirSync(ART_HOLD_DIR);
  };
}

// --- Keyboard move driver (T-066) -------------------------------------------
// After DEC-090 a tap/click opens the card detail view and NO LONGER moves a
// tile — the slide puzzle moves by swipe/drag/keys only. So e2e that used to
// drive the board by clicking a cell now press the equivalent arrow key. A
// single-step slide (neighbour cell c entering the blank b) maps to the arrow
// the player would press: the blank moves to c, tiles the opposite way
// (spec/01 controls). This is the same mapping proven in e2e-a11y.
export const ARROW = { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight' };
export function stepToDir(eng, cells, c) {
  const n = eng.gridSizeOf(cells);
  const b = eng.blankIndex(cells);
  if (c === b - 1) return 'right';
  if (c === b + 1) return 'left';
  if (c === b - n) return 'down';
  if (c === b + n) return 'up';
  throw new Error(`stepToDir: cell ${c} is not a neighbour of blank ${b}`);
}

// Reproduce slideTap(cells, c) — the tap-move transition — through the real
// KEYBOARD path. `c` may be any cell sharing the blank's row/column (what
// eng.canSlide accepts), including a distance-k MULTI-slide: since a multi-slide
// is k single-step slides in the same direction (see slideTap), it decomposes
// into k arrow presses. Reads the live page state once, then tracks locally.
export async function tapMove(page, eng, c) {
  let cells = await page.evaluate(() => window.bhqTest.state());
  const n = eng.gridSizeOf(cells);
  const b0 = eng.blankIndex(cells);
  const sameRow = Math.floor(c / n) === Math.floor(b0 / n);
  const sameCol = c % n === b0 % n;
  if (c === b0 || (!sameRow && !sameCol)) {
    throw new Error(`tapMove: cell ${c} is not in the blank's row/column`);
  }
  const dist = sameRow
    ? Math.abs((c % n) - (b0 % n))
    : Math.abs(Math.floor(c / n) - Math.floor(b0 / n));
  for (let i = 0; i < dist; i++) {
    const b = eng.blankIndex(cells);
    // the neighbour one step from the current blank toward c
    const step = sameRow
      ? (c % n > b % n ? b + 1 : b - 1)
      : (Math.floor(c / n) > Math.floor(b / n) ? b + n : b - n);
    await page.keyboard.press(ARROW[stepToDir(eng, cells, step)]);
    cells = eng.slideTap(cells, step).cells;
  }
  // Let the T-084 move animation settle so a follow-up geometry read (a raw
  // boundingBox that bypasses Playwright's actionability wait) sees the card at
  // its resting cell, not mid-flight. No-op under reduced motion (never animates).
  await page.waitForFunction(() => !window.bhqTest || !window.bhqTest.animating());
}

// Evaluate the engine region (node-side, DOM-free by construction) and hand back
// its API. Extend the return list as T-004..T-007 grow the engine.
export function extractEngine() {
  return new Function(engineSource() + '\nreturn { GRID_SIZES, solvedBoard, hashSeed, createRng, rngInt, seededShuffle, PROXIMITY_TIERS, tierConstraints, sampleEvents, gridSizeOf, blankIndex, isSolved, canSlide, slideTap, slideDir, blankNeighbors, countInversions, isSolvable, solveEstimate, SHUFFLE_CONFIG, shuffleBoard, swapCells, minSwapsToSort, linearShuffle, CAMPAIGN_SALT, CAMPAIGN_CONFIG, campaignChapters, campaignLevelCount, campaignLevelInfo, genCampaignLevel, STANDARD_CATEGORIES, resolvePool, themePool, levelPool, createTimeDuel, STAR_CONFIG, starsFor, emptyProgress, normalizeProgress, applyWin, chapterStats, DAILY_CONFIG, genDailyLevel, dateStrToDays, dailyStreak, YEAR_L10N, formatYear, FREE_DIFFICULTIES, freeCategories, freeGrids, genFreeLevel, encodeFreeCode, decodeFreeCode, TWA_REFERRER_PREFIX, unlockFromReferrer };')();
}
