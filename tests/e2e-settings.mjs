// T-078 settings-laurel e2e: the settings overlay carries two independent
// "show the settled-card laurel" toggles — one for the SLIDE puzzle, one for the
// LINEAR (sort) puzzle — that default on, persist across reloads, and gate the
// laurel PER GAME TYPE (turning slide off never touches linear, and vice versa).
// Drives the real UI (menu → settings clicks + the ?level dev boot) at the
// 360px mobile-first viewport. Exit 0 = green.
// Also covers T-088: the tutorial-popup "don't show again" checkbox (a global
// suppress that survives reloads) and the settings "show tips again" action that
// clears every dismissed intro popup/tip.
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { BUILT_URL, EVENTS_DIR, extractEngine, unlockFullBuild } from './helpers.mjs';
import { loadCatalog } from '../scripts/lib/catalog.mjs';

const eng = extractEngine();
const CATALOG = loadCatalog(EVENTS_DIR);

// Node-side regeneration of a campaign board, same frozen pipeline buildGame
// uses (seed → sampleEvents → shuffle), so the page board matches tile-for-tile
// and we can predict where the settled (fixed-point) tiles land.
function boardOf(levelNo, type) {
  const config = eng.genCampaignLevel(levelNo, eng.CAMPAIGN_SALT, false, type);
  const resolved = eng.levelPool(config, CATALOG.byCategory, 'en');
  const rng = eng.createRng(config.seed);
  eng.sampleEvents(resolved.pool, config.cards, rng,
    { ...config.sample, avoidIds: resolved.avoidIds });
  const cells = type === 'linear'
    ? eng.linearShuffle(config.cards, rng)
    : eng.shuffleBoard(config.grid, config.shuffle.steps, rng).cells;
  return { config, cells };
}

// Settled = a card sitting at its solved cell (id === index); the slide blank
// (id cells−1) never counts, the linear board has no blank.
function fixedPoints(cells, type) {
  const blank = type === 'linear' ? -1 : cells.length - 1;
  const out = [];
  for (let i = 0; i < cells.length; i++) {
    if (cells[i] === i && cells[i] !== blank) out.push(i);
  }
  return out;
}

// A NON-tutorial level (>3, no popup to dismiss) whose scramble leaves at least
// one card already settled — so the laurel-ON case has a laurel to show and the
// laurel-OFF case has a settled tile that must NOT show one.
function firstSettledLevel(type) {
  for (let L = 4; L <= eng.campaignLevelCount(false); L++) {
    const b = boardOf(L, type);
    if (fixedPoints(b.cells, type).length > 0) return { level: L, board: b };
  }
  throw new Error(`no ${type} level in 4..N has a settled tile — pipeline changed?`);
}

const slide = firstSettledLevel('slide');
const linear = firstSettledLevel('linear');
const slideSettled = fixedPoints(slide.board.cells, 'slide').length;
const linearSettled = fixedPoints(linear.board.cells, 'linear').length;

// Board facts: how many tiles are settled, and how many of those carry a laurel.
async function laurelFacts(page) {
  return page.evaluate(() => ({
    settled: document.querySelectorAll('#board button.tile.settled').length,
    laurels: document.querySelectorAll('#board button.tile.settled .tile-laurel').length,
    strayLaurels: document.querySelectorAll('#board .tile-laurel').length
  }));
}

async function openSettings(page) {
  await page.goto(BUILT_URL);
  await page.waitForSelector('#menu:not([hidden])');
  await page.click('#menuSettings');
  await page.waitForSelector('#settings:not([hidden])');
}

async function bootBoard(page, level, type) {
  const q = type === 'linear' ? `?level=${level}&type=linear` : `?level=${level}`;
  await page.goto(BUILT_URL + q);
  await page.waitForFunction(() => window.bhqTest && window.bhqTest.state().length > 0);
}

const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage({ locale: 'en-US', viewport: { width: 360, height: 740 } });
  await unlockFullBuild(page); // T-095: bootBoard direct-boots level 2 (chapter 2, demo-locked) — run full
  await page.addInitScript(() => { window.BHQ_SKIP_SPLASH = true; });
  const pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(String(e)));

  // 1. Both toggles are present in settings and default to ON (aria-pressed).
  await openSettings(page);
  for (const id of ['#laurelSlideToggle', '#laurelLinearToggle']) {
    assert.equal(await page.locator(id).count(), 1, `${id} present in settings`);
    assert.ok(await page.locator(id).getAttribute('aria-label'), `${id} has an aria-label`);
    assert.equal(await page.locator(id).getAttribute('aria-pressed'), 'true', `${id} defaults on`);
  }
  console.log('ok 1 - both laurel toggles present and default on');

  // 2. Toggling slide off flips its pressed state, persists to localStorage, and
  //    leaves the linear toggle untouched.
  await page.click('#laurelSlideToggle');
  assert.equal(await page.locator('#laurelSlideToggle').getAttribute('aria-pressed'), 'false');
  assert.equal(await page.locator('#laurelLinearToggle').getAttribute('aria-pressed'), 'true',
    'flipping slide does not touch the linear toggle');
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('bhq-settings') || '{}'));
  assert.equal(stored.laurelSlide, false, 'slide-off persisted to localStorage');
  console.log('ok 2 - toggling slide persists and is independent of linear');

  // 3. The setting survives a reload (persistence, not just in-memory state).
  await openSettings(page);
  assert.equal(await page.locator('#laurelSlideToggle').getAttribute('aria-pressed'), 'false',
    'slide toggle stayed off across a reload');
  assert.equal(await page.locator('#laurelLinearToggle').getAttribute('aria-pressed'), 'true');
  console.log('ok 3 - the toggle state survives a reload');

  // 4. Slide OFF hides the laurel on a slide board — the settled class stays
  //    (placement feedback is never colour-only) but no laurel mark renders.
  await bootBoard(page, slide.level, 'slide');
  assert.deepEqual(await page.evaluate(() => window.bhqTest.state()), slide.board.cells,
    'slide board matches the deterministic engine board');
  let f = await laurelFacts(page);
  assert.equal(f.settled, slideSettled, 'page settled-tile count matches Node');
  assert.ok(f.settled >= 1, 'the chosen slide level has a settled tile to gate');
  assert.equal(f.strayLaurels, 0, 'slide laurel OFF: no laurel renders despite settled tiles');
  console.log('ok 4 - slide laurel OFF hides the mark; settled class untouched');

  // 5. The SAME setting leaves the LINEAR board's laurels intact (per-type gate):
  //    linear still defaults on, so every settled card shows its laurel.
  await bootBoard(page, linear.level, 'linear');
  assert.deepEqual(await page.evaluate(() => window.bhqTest.state()), linear.board.cells,
    'linear board matches the deterministic engine board');
  f = await laurelFacts(page);
  assert.equal(f.settled, linearSettled, 'page settled-tile count matches Node (linear)');
  assert.ok(f.settled >= 1, 'the chosen linear level has a settled tile');
  assert.equal(f.laurels, f.settled, 'linear laurel ON: every settled card shows a laurel');
  console.log('ok 5 - slide-off does not touch the linear laurel (per-type gate)');

  // 6. Inverse: slide back ON, linear OFF — the gate must flip cleanly the other
  //    way (slide shows laurels, linear hides them).
  await openSettings(page);
  await page.click('#laurelSlideToggle');   // back on
  await page.click('#laurelLinearToggle');  // off
  assert.equal(await page.locator('#laurelSlideToggle').getAttribute('aria-pressed'), 'true');
  assert.equal(await page.locator('#laurelLinearToggle').getAttribute('aria-pressed'), 'false');

  await bootBoard(page, slide.level, 'slide');
  f = await laurelFacts(page);
  assert.equal(f.laurels, f.settled, 'slide laurel back ON: settled cards show a laurel again');

  await bootBoard(page, linear.level, 'linear');
  f = await laurelFacts(page);
  assert.equal(f.strayLaurels, 0, 'linear laurel OFF: no laurel on the linear board');
  console.log('ok 6 - the per-type gate flips cleanly the other way');

  // 7. Tutorial "don't show again" checkbox (T-088): a tutorial level (L1) opens
  //    under its popup, which carries a localised opt-out checkbox; checking it
  //    persists a global suppress.
  await bootBoard(page, 1, 'slide');
  await page.waitForSelector('#tutorial:not([hidden])');
  assert.equal(await page.locator('#tutorialOptOutBox').count(), 1,
    'the tutorial popup carries a "don\'t show again" checkbox');
  assert.equal(await page.locator('#tutorialOptOutBox').isChecked(), false, 'the opt-out starts unchecked');
  assert.ok((await page.locator('#tutorialOptOutLabel').textContent()).trim().length > 0,
    'the checkbox is labelled (localised)');
  await page.click('#tutorialOptOutBox');
  assert.equal(
    (await page.evaluate(() => JSON.parse(localStorage.getItem('bhq-settings')))).hideTutorials,
    true, 'checking the box persists hideTutorials=true');
  await page.click('#tutorialNext'); // dismiss L1
  console.log('ok 7 - tutorial opt-out checkbox present, labelled, persists the global suppress');

  // 8. The suppress holds across reloads AND across levels: a never-seen tutorial
  //    level (L2) now opens with no popup at all.
  await bootBoard(page, 2, 'slide');
  await page.waitForSelector('#board button.tile');
  assert.equal(await page.locator('#tutorial').isVisible(), false,
    'hideTutorials suppresses the popup on an unseen tutorial level across a reload');
  console.log('ok 8 - the opt-out suppresses tutorial popups across levels and reloads');

  // 9. "Show tips again" (settings) clears EVERY dismissed-popup flag: the per-tip
  //    seen set (T-071), the tutorial opt-out, and the startup-rules opt-out.
  //    Seed all three true, reload so they load into memory, then reset.
  await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('bhq-settings') || '{}');
    s.hideStartupRules = true;
    s.hideTutorials = true;
    s.tutorialSeen = { 'standard-slide-L1': true, 'standard-slide-L2': true };
    localStorage.setItem('bhq-settings', JSON.stringify(s));
  });
  await openSettings(page); // reload picks the seeded flags into the live settings
  await page.click('#resetTips');
  const afterReset = await page.evaluate(() => JSON.parse(localStorage.getItem('bhq-settings')));
  assert.deepEqual(afterReset.tutorialSeen, {}, 'reset clears every dismissed tip');
  assert.equal(afterReset.hideTutorials, false, 'reset clears the tutorial opt-out');
  assert.equal(afterReset.hideStartupRules, false, 'reset clears the startup-rules opt-out');
  console.log('ok 9 - "show tips again" restores every dismissed popup/tip');

  // 10. After the reset the L1 popup returns, with its checkbox back to unchecked.
  await bootBoard(page, 1, 'slide');
  await page.waitForSelector('#tutorial:not([hidden])');
  assert.equal(await page.locator('#tutorialOptOutBox').isChecked(), false,
    'after the reset the popup returns and its opt-out is unchecked');
  console.log('ok 10 - tutorial popups return after "show tips again"');

  assert.deepEqual(pageErrors, [], 'no page errors');
  console.log('e2e-settings: all green');
} finally {
  await browser.close();
}
