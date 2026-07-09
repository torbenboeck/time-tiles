import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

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

// --- Art-hiding for the art-filled era (T-064) ------------------------------
// All card PNGs now exist, so e2e that must exercise the missing-art parchment
// fallback (DEC-024) can no longer rely on "no real art yet". These helpers
// temporarily relocate specific card PNGs into a gitignored hold dir (tmp/) and
// put them back, so the fallback path stays genuinely tested without ever
// deleting a real, git-tracked asset. The e2e run sequentially in CI, so a
// single shared hold dir is safe.
export const CARDS_DIR = path.join(REPO, 'art', 'cards');
const ART_HOLD_DIR = path.join(REPO, 'tmp', 'e2e-art-hold');

// Move any card art displaced by a previously-crashed run back into place. Call
// at the top of each art-aware e2e so a killed run cannot leave the tree missing
// real PNGs.
export function restoreHeldArt() {
  if (!fs.existsSync(ART_HOLD_DIR)) return;
  for (const f of fs.readdirSync(ART_HOLD_DIR)) {
    const held = path.join(ART_HOLD_DIR, f);
    const dest = path.join(CARDS_DIR, f);
    if (fs.existsSync(dest)) fs.unlinkSync(held); // real file already back; drop the stale hold copy
    else { fs.mkdirSync(CARDS_DIR, { recursive: true }); fs.renameSync(held, dest); }
  }
  if (fs.existsSync(ART_HOLD_DIR) && fs.readdirSync(ART_HOLD_DIR).length === 0) fs.rmdirSync(ART_HOLD_DIR);
}

// Temporarily relocate the given event ids' card PNGs out of art/cards so those
// tiles exercise the missing-art fallback. Returns a restore() that moves every
// displaced file back — ALWAYS call it in a finally. Ids without a file on disk
// are skipped (already "missing").
export function hideCardArt(ids) {
  fs.mkdirSync(ART_HOLD_DIR, { recursive: true });
  const moved = [];
  for (const id of ids) {
    const src = path.join(CARDS_DIR, id + '.png');
    if (fs.existsSync(src)) {
      fs.renameSync(src, path.join(ART_HOLD_DIR, id + '.png'));
      moved.push(id);
    }
  }
  return function restore() {
    for (const id of moved) {
      const held = path.join(ART_HOLD_DIR, id + '.png');
      if (fs.existsSync(held)) fs.renameSync(held, path.join(CARDS_DIR, id + '.png'));
    }
    if (fs.existsSync(ART_HOLD_DIR) && fs.readdirSync(ART_HOLD_DIR).length === 0) fs.rmdirSync(ART_HOLD_DIR);
  };
}

// Evaluate the engine region (node-side, DOM-free by construction) and hand back
// its API. Extend the return list as T-004..T-007 grow the engine.
export function extractEngine() {
  return new Function(engineSource() + '\nreturn { GRID_SIZES, solvedBoard, hashSeed, createRng, rngInt, seededShuffle, PROXIMITY_TIERS, tierConstraints, sampleEvents, gridSizeOf, blankIndex, isSolved, canSlide, slideTap, slideDir, blankNeighbors, countInversions, isSolvable, solveEstimate, SHUFFLE_CONFIG, shuffleBoard, CAMPAIGN_SALT, CAMPAIGN_CONFIG, genCampaignLevel, STANDARD_CATEGORIES, resolvePool, themePool, levelPool, createTimeDuel, STAR_CONFIG, starsFor, emptyProgress, normalizeProgress, applyWin, chapterStats, DAILY_CONFIG, genDailyLevel, dateStrToDays, dailyStreak, YEAR_L10N, formatYear, FREE_DIFFICULTIES, freeCategories, freeGrids, genFreeLevel, encodeFreeCode, decodeFreeCode };')();
}
