// T-068 linear puzzle e2e: proves the new game type is menu-selectable, builds
// the deterministic linear board the engine predicts, sorts by SWAPS (keyboard
// pick-up/put-down), shows laurels on correctly-placed cards, records the win to
// a SEPARATE per-(theme × type) progress store, and leaves the slide campaign's
// progress untouched. Drives the real UI (menu clicks + keyboard), never bhqTest
// writes (read-only hooks). Runs at the 360px mobile-first viewport.
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { REPO, BUILT_URL, EVENTS_DIR, extractEngine } from './helpers.mjs';
import { loadCatalog } from '../scripts/lib/catalog.mjs';
import { loadDicts } from '../scripts/lib/dicts.mjs';

const DICTS = loadDicts(REPO);
const EN = DICTS['en-US'];
const eng = extractEngine();
const CATALOG = loadCatalog(EVENTS_DIR);

// Node-side regeneration of a linear campaign board: the same frozen pipeline
// buildGame uses for the linear type (seed → sampleEvents → linearShuffle), so
// the page's board must match tile-for-tile (determinism, CLAUDE.md).
function expectedLinear(levelNo) {
  const config = eng.genCampaignLevel(levelNo, eng.CAMPAIGN_SALT, false, 'linear');
  const resolved = eng.levelPool(config, CATALOG.byCategory, 'en');
  const rng = eng.createRng(config.seed);
  eng.sampleEvents(resolved.pool, config.cards, rng,
    { ...config.sample, avoidIds: resolved.avoidIds });
  const cells = eng.linearShuffle(config.cards, rng);
  return { config, cells };
}

// Focus the board card at `target` by pressing ArrowLeft/Right (±1 in reading
// order) from wherever focus currently sits — the keyboard nav the game exposes.
async function navTo(page, target) {
  let cur = await page.evaluate(() => {
    const a = document.activeElement;
    return a && a.dataset && a.dataset.cell != null ? Number(a.dataset.cell) : -1;
  });
  if (cur < 0) {
    await page.evaluate(() => document.querySelector('#board button.tile').focus());
    cur = 0;
  }
  while (cur !== target) {
    await page.keyboard.press(target > cur ? 'ArrowRight' : 'ArrowLeft');
    cur += target > cur ? 1 : -1;
  }
}

const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage({ locale: 'en-US', viewport: { width: 360, height: 740 } });
  page.on('pageerror', (e) => { throw e; });
  await page.addInitScript(() => { window.BHQ_SKIP_SPLASH = true; });
  await page.goto(BUILT_URL);
  await page.waitForSelector('#menu:not([hidden])');

  // 1. The puzzle-type choice is on the menu; slide is the default, labels are
  //    localised, and picking Linear flips the pressed state + the live gameType.
  assert.equal(await page.locator('#chooseSlideLabel').textContent(), EN['menu.slide']);
  assert.equal(await page.locator('#chooseLinearLabel').textContent(), EN['menu.linear']);
  assert.equal(await page.locator('#menuType').getAttribute('aria-label'), EN['menu.type']);
  assert.equal(await page.locator('#chooseSlide').getAttribute('aria-pressed'), 'true', 'slide is default');
  assert.equal(await page.locator('#chooseLinear').getAttribute('aria-pressed'), 'false');
  assert.equal(await page.evaluate(() => window.bhqTest.gameType()), 'slide');
  await page.click('#chooseLinear');
  assert.equal(await page.evaluate(() => window.bhqTest.gameType()), 'linear', 'menu selects the linear type');
  assert.equal(await page.locator('#chooseLinear').getAttribute('aria-pressed'), 'true');
  assert.equal(await page.locator('#chooseSlide').getAttribute('aria-pressed'), 'false');
  console.log('ok 1 - puzzle type is menu-selectable; Linear flips the choice');

  // 2. Campaign → chapter 1 → level 1 now boots a LINEAR board (no blank cell,
  //    n²−1 cards) that byte-matches the engine's deterministic prediction.
  await page.click('#menuCampaign');
  await page.waitForSelector('#chapters:not([hidden])');
  await page.click('.chapter-card[data-chapter="1"]');
  await page.waitForSelector('#levels:not([hidden])');
  await page.click('.level-node[data-level="1"]');
  await page.waitForSelector('#tutorial:not([hidden])'); // level 1 is a tutorial level
  await page.click('#tutorialNext');
  await page.waitForFunction(() => window.bhqTest && window.bhqTest.state().length > 0);

  const cfg = await page.evaluate(() => window.bhqTest.config());
  assert.equal(cfg.type, 'linear', 'campaign level built as linear');
  assert.equal(cfg.level, 1);
  const exp = expectedLinear(1);
  assert.equal(cfg.cards, exp.config.cards, 'same card count as the engine');
  assert.deepEqual(await page.evaluate(() => window.bhqTest.state()), exp.cells,
    'page linear board matches the deterministic engine board');
  assert.equal(await page.locator('#board .tile.empty').count(), 0, 'linear board has NO empty cell');
  assert.equal(await page.locator('#board button.tile').count(), exp.config.cards,
    'every cell holds a card');
  console.log('ok 2 - Campaign builds the deterministic linear board, no blank cell');

  // 3. Sort by keyboard swaps (selection sort): pick the card that belongs at
  //    cell i, swap it home. Assert a laurel appears the moment a card settles.
  let cells = await page.evaluate(() => window.bhqTest.state());
  const n = cells.length;
  let laurelChecked = false;
  for (let i = 0; i < n; i++) {
    if (cells[i] === i) continue;
    const j = cells.indexOf(i); // where the card that belongs at i currently sits
    await navTo(page, i);
    await page.keyboard.press('Enter'); // pick up cell i
    assert.equal(await page.locator(`#board button.tile[data-cell="${i}"].tile-picked`).count(), 1,
      'picked-up card is marked');
    await navTo(page, j);
    await page.keyboard.press('Enter'); // swap → card i lands at cell i
    const tmp = cells[i]; cells[i] = cells[j]; cells[j] = tmp;
    assert.deepEqual(await page.evaluate(() => window.bhqTest.state()), cells,
      'page state tracks the swap');
    if (!laurelChecked) {
      const laurel = page.locator(`#board button.tile[data-cell="${i}"].settled .tile-laurel`);
      assert.equal(await laurel.count(), 1, 'a settled card shows a laurel');
      assert.equal(await laurel.isVisible(), true, 'the laurel is actually visible');
      laurelChecked = true;
    }
  }
  assert.ok(laurelChecked, 'the solve made at least one swap');
  console.log('ok 3 - swap-to-sort works; settled cards show a visible laurel');

  // 4. Solving wins: every card settled, the win overlay shows, stars recorded.
  await page.waitForFunction(() => window.bhqTest.solved());
  assert.equal(await page.locator('#board .tile.settled').count(), n, 'all cards settled');
  await page.waitForSelector('#win:not([hidden])');
  assert.ok(await page.evaluate(() => window.bhqTest.stars()) >= 1, 'a star rating was recorded');
  console.log('ok 4 - completing the sort wins the level');

  // 5. The win advanced the LINEAR campaign's own progress store, and left the
  //    slide campaign's progress untouched (separate per game type, T-068).
  const linearProg = await page.evaluate(() => localStorage.getItem('bhq-progress-standard-linear'));
  const slideProg = await page.evaluate(() => localStorage.getItem('bhq-progress-standard'));
  assert.ok(linearProg, 'linear progress persisted');
  assert.ok(JSON.parse(linearProg).unlocked >= 2, 'linear level 1 win unlocked level 2');
  assert.equal(slideProg, null, 'the slide campaign progress is untouched');
  console.log('ok 5 - progress is separate per game type; slide store untouched');

  console.log('e2e-linear: all green');
} finally {
  await browser.close();
}
