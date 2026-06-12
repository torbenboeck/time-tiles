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

// Evaluate the engine region (node-side, DOM-free by construction) and hand back
// its API. Extend the return list as T-004..T-007 grow the engine.
export function extractEngine() {
  return new Function(engineSource() + '\nreturn { GRID_SIZES, solvedBoard, hashSeed, createRng, rngInt, seededShuffle, PROXIMITY_TIERS, tierConstraints, sampleEvents, gridSizeOf, blankIndex, isSolved, canSlide, slideTap, slideDir, blankNeighbors, countInversions, isSolvable, solveEstimate, SHUFFLE_CONFIG, shuffleBoard, CAMPAIGN_SALT, CAMPAIGN_CONFIG, genCampaignLevel, STANDARD_CATEGORIES, resolvePool, themePool, levelPool, createTimeDuel, STAR_CONFIG, starsFor, emptyProgress, normalizeProgress, applyWin, chapterStats, DAILY_CONFIG, genDailyLevel, dateStrToDays, dailyStreak, YEAR_L10N, formatYear, FREE_DIFFICULTIES, freeCategories, freeGrids, genFreeLevel, encodeFreeCode, decodeFreeCode };')();
}
