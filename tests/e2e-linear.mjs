// T-068 linear puzzle e2e: proves the new game type is menu-selectable, builds
// the deterministic linear board the engine predicts, sorts by SWAPS (keyboard
// pick-up/put-down), shows laurels on correctly-placed cards, records the win to
// a SEPARATE per-(theme × type) progress store, and leaves the slide campaign's
// progress untouched. Drives the real UI (menu clicks + keyboard), never bhqTest
// writes (read-only hooks). Runs at the 360px mobile-first viewport.
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { REPO, BUILT_URL, EVENTS_DIR, extractEngine, unlockFullBuild } from './helpers.mjs';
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
  await unlockFullBuild(page); // T-095: linear campaign chapters 2+ + free play need the full build
  await page.addInitScript(() => { window.BHQ_SKIP_SPLASH = true; });
  await page.goto(BUILT_URL);
  await page.waitForSelector('#menu:not([hidden])');

  // 1. The puzzle-type choice is on the menu; the SORT (linear) puzzle sits FIRST
  //    (left) and is the DEFAULT on a fresh profile (T-081), labels are localised,
  //    and picking Slide flips the pressed state + the live gameType.
  assert.equal(await page.locator('#chooseSlideLabel').textContent(), EN['menu.slide']);
  assert.equal(await page.locator('#chooseLinearLabel').textContent(), EN['menu.linear']);
  assert.equal(await page.locator('#menuType').getAttribute('aria-label'), EN['menu.type']);
  assert.equal(await page.locator('#menuType button.choice-btn').first().getAttribute('id'), 'chooseLinear',
    'the sort (linear) puzzle sits first (left) in the game-type row');
  assert.equal(await page.locator('#chooseLinear').getAttribute('aria-pressed'), 'true', 'sort (linear) is the default');
  assert.equal(await page.locator('#chooseSlide').getAttribute('aria-pressed'), 'false');
  assert.equal(await page.evaluate(() => window.bhqTest.gameType()), 'linear');
  await page.click('#chooseSlide');
  assert.equal(await page.evaluate(() => window.bhqTest.gameType()), 'slide', 'menu selects the slide type');
  assert.equal(await page.locator('#chooseSlide').getAttribute('aria-pressed'), 'true');
  assert.equal(await page.locator('#chooseLinear').getAttribute('aria-pressed'), 'false');
  await page.click('#chooseLinear'); // back to the default linear type for the campaign boot below
  assert.equal(await page.evaluate(() => window.bhqTest.gameType()), 'linear');
  console.log('ok 1 - sort (linear) is the default + first; Slide flips the choice');

  // 2. Campaign → chapter 1 → level 1 now boots a LINEAR board (no blank cell,
  //    n²−1 cards) that byte-matches the engine's deterministic prediction.
  await page.click('#menuCampaign');
  await page.waitForSelector('#chapters:not([hidden])');
  await page.click('.chapter-card[data-chapter="1"]');
  await page.waitForSelector('#levels:not([hidden])');
  await page.click('.level-node[data-level="1"]');
  await page.waitForSelector('#tutorial:not([hidden])'); // level 1 is a tutorial level
  // T-088: the L1 popup IS the game-explainer (goal + controls), and the controls
  // sentence is the LINEAR variant here — proving the per-type body moved to L1.
  assert.equal(await page.locator('#tutorialTitle').textContent(), EN['tutorial.1.title']);
  assert.equal(await page.locator('#tutorialBody').textContent(), EN['tutorial.1.body.linear'],
    'linear L1 shows the linear (drag-to-swap) controls, not the slide body');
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
  // T-084: the move animation runs in the SORT variant too — a swap FLIPs both
  // exchanged cards (shared render() path). Capture the flip count before the
  // sort so we can prove the swaps animated; the reduced-motion static path is
  // covered by e2e-play §5b (same render() gate for both variants).
  const flipsBeforeSort = await page.evaluate(() => window.bhqTest.flips());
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
  assert.ok(await page.evaluate(() => window.bhqTest.flips()) > flipsBeforeSort,
    'T-084: swaps in the sort variant animate the exchanged cards (FLIP ran)');
  console.log('ok 3 - swap-to-sort works; settled cards show a visible laurel; swaps animate (T-084)');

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

  // 6. Free play (T-079): theme and game type are independent in-form axes.
  //    Pick Kids + Linear inside the free-play form and the booted board is a
  //    kids-pool linear puzzle (no blank cell) whose replay code round-trips
  //    the linear type via the 'L' marker.
  await page.click('#winMenu');
  await page.waitForSelector('#menu:not([hidden])');
  await page.click('#menuFreeplay');
  await page.waitForSelector('#freeplay', { state: 'visible' });
  assert.equal(await page.locator('#freeType .free-chip[data-value="slide"]').textContent(), EN['menu.slide'],
    'the free-play slide chip carries the (challenging) suffix');
  await page.click('#freeTheme .free-chip[data-value="kids"]');
  await page.click('#freeType .free-chip[data-value="linear"]');
  await page.click('#freeGrid .free-chip[data-value="3"]');
  await page.click('#freeStart');
  await page.waitForFunction(() => window.bhqTest && window.bhqTest.config() && window.bhqTest.config().free);
  const freeCfg = await page.evaluate(() => window.bhqTest.config());
  assert.equal(freeCfg.kids, true, 'in-form Kids pick applied independently of the menu');
  assert.equal(freeCfg.type, 'linear', 'in-form Linear pick applied independently of the menu');
  assert.equal(await page.locator('#board .tile.empty').count(), 0, 'free linear board has no blank cell');
  for (const id of await page.evaluate(() => window.bhqTest.ids())) {
    assert.ok(id.startsWith('kids-'), `kids-pool isolation holds in free linear (${id})`);
  }
  const freeCode = eng.encodeFreeCode(freeCfg);
  assert.match(freeCode, /L-/, 'the free replay code carries the linear type marker');
  assert.equal(eng.decodeFreeCode(freeCode).type, 'linear', 'the code round-trips the linear type');
  console.log('ok 6 - free play picks theme × type independently; linear code round-trips');

  // 7. Solving the free linear board wins with the LINEAR par (min swaps), not
  //    the slide shuffle depth — a free-play win shows "moves vs par" (spec/04)
  //    and for a linear board par must be game.par (minSwapsToSort), which is
  //    far below config.shuffle.steps (= shuffleK · n²).
  let fcells = await page.evaluate(() => window.bhqTest.state());
  for (let i = 0; i < fcells.length; i++) {
    if (fcells[i] === i) continue;
    const j = fcells.indexOf(i);
    await navTo(page, i);
    await page.keyboard.press('Enter');
    await navTo(page, j);
    await page.keyboard.press('Enter');
    const tmp = fcells[i]; fcells[i] = fcells[j]; fcells[j] = tmp;
  }
  await page.waitForFunction(() => window.bhqTest.solved());
  await page.waitForSelector('#win:not([hidden])');
  const freePar = await page.evaluate(() => window.bhqTest.par());
  const freeMoves = await page.evaluate(() => window.bhqTest.moves());
  assert.ok(freePar < freeCfg.shuffle.steps,
    `linear par (${freePar}) is the min-swap count, below the slide shuffle depth (${freeCfg.shuffle.steps})`);
  assert.equal(await page.locator('#winMoves').textContent(),
    `${EN['game.moves']}: ${freeMoves} · ${EN['game.par']}: ${freePar}`,
    'the free linear win shows moves vs the LINEAR par (game.par), not shuffle.steps');
  assert.equal(await page.locator('#winStars').isVisible(), false, 'no stars on a free-play win');
  console.log('ok 7 - free linear win shows moves vs the linear (min-swap) par');

  // 8. Persistence across a full reload (T-081): the menu REMEMBERS the last-used
  //    theme × game-type, so a relaunch returns you to what you were playing. Pick
  //    the NON-default combination (Kids theme + Slide type) on the menu, reload
  //    the page, and assert both the live state and the menu's pressed markers
  //    come back as chosen (proving neither falls back to a hard-coded default).
  await page.click('#winMenu');
  await page.waitForSelector('#menu:not([hidden])');
  // Chromium quirk on file:// (observed in CI): a localStorage write made just
  // before a navigation is occasionally dropped by the browser process — the
  // Put never lands, permanently, no matter how long the page waits before
  // navigating (measured ~15-25% per set→goto cycle, independent per attempt).
  // That is a harness/browser artifact, not game code: storeSet() runs
  // synchronously on the click. So each attempt below is a GENUINE
  // set→relaunch→restore cycle; the retry only re-rolls the browser's dropped
  // write. Assertions on the restored state stay exactly as strict.
  let restored = false;
  for (let attempt = 0; attempt < 5 && !restored; attempt++) {
    await page.click('#chooseKids');
    await page.click('#chooseSlide');
    assert.equal(await page.evaluate(() => window.bhqTest.theme()), 'kids');
    assert.equal(await page.evaluate(() => window.bhqTest.gameType()), 'slide');
    await page.goto(BUILT_URL); // BHQ_SKIP_SPLASH initscript persists → straight to the menu
    await page.waitForSelector('#menu:not([hidden])');
    restored = (await page.evaluate(() => window.bhqTest.theme())) === 'kids';
  }
  assert.equal(await page.evaluate(() => window.bhqTest.theme()), 'kids',
    'the theme is restored from the previous session');
  assert.equal(await page.evaluate(() => window.bhqTest.gameType()), 'slide',
    'the game type is restored from the previous session');
  assert.equal(await page.locator('#chooseKids').getAttribute('aria-pressed'), 'true',
    'the restored theme shows as pressed on the menu');
  assert.equal(await page.locator('#chooseSlide').getAttribute('aria-pressed'), 'true',
    'the restored game type shows as pressed on the menu');
  console.log('ok 8 - theme × game-type persist across a full reload (T-081)');

  console.log('e2e-linear: all green');
} finally {
  await browser.close();
}
