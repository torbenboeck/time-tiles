// T-025 accessibility e2e (spec/05 §Accessibility): drives the BUILT artifact
// (index.html — run `node build.mjs` first) in headless Chromium and proves the
// keyboard/screen-reader contract:
//   - the board is fully keyboard-playable: an arrow-key-only IDA* solve wins a
//     level end to end (no taps);
//   - every slide is announced through the polite live region ("<title> moved
//     <dir>"), localised, re-read on repeats (aria-atomic toggle);
//   - the live region is in the a11y tree but visually hidden (never
//     display:none, which would mute it), with role=status / aria-live=polite;
//   - the board exposes role=group + a localised aria-label;
//   - focus lands on the board when a level boots (keyboard play needs no
//     manual focus hunt) and stays on a tile;
//   - reduced motion is respected BOTH ways: the explicit setting toggles the
//     reduce-motion body class, and the OS `prefers-reduced-motion` keeps the
//     splash static (no fade animation).
// Exit 0 = green; any assert throws and exits non-zero.
//
// Browser provisioning (DEC-018): playwright-core ships no browser; install the
// revision it pins with `node node_modules/playwright-core/cli.js install chromium`.
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { REPO, BUILT_URL, EVENTS_DIR, extractEngine } from './helpers.mjs';
import { loadCatalog } from '../scripts/lib/catalog.mjs';
import { loadDicts } from '../scripts/lib/dicts.mjs';

const eng = extractEngine();
const DICTS = loadDicts(REPO);
const EN = DICTS['en-US'];

// Node-side regeneration of the level the page must show — same frozen pipeline
// as the page (seed → sampleEvents → shuffleBoard, DEC-020), locale en.
function expectedLevel(levelNo) {
  const catalog = loadCatalog(EVENTS_DIR);
  const config = eng.genCampaignLevel(levelNo, eng.CAMPAIGN_SALT);
  const resolved = eng.levelPool(config, catalog.byCategory, 'en');
  const rng = eng.createRng(config.seed);
  const sample = eng.sampleEvents(resolved.pool, config.cards, rng,
    { ...config.sample, avoidIds: resolved.avoidIds });
  const board = eng.shuffleBoard(config.grid, config.shuffle.steps, rng);
  return { config, events: sample.events, cells: board.cells };
}

// IDA* over the engine's move model (admissible: linear-conflict Manhattan).
// Returns the list of neighbour cells to enter the blank, one single step each.
function solve(cells) {
  function dfs(state, g, bound, prevBlank, path) {
    const f = g + eng.solveEstimate(state);
    if (f > bound) return f;
    if (eng.isSolved(state)) return path.slice();
    let min = Infinity;
    for (const c of eng.blankNeighbors(state)) {
      if (c === prevBlank) continue; // undoing the previous move never helps
      const blank = eng.blankIndex(state);
      path.push(c);
      const t = dfs(eng.slideTap(state, c).cells, g + 1, bound, blank, path);
      path.pop();
      if (Array.isArray(t)) return t;
      if (t < min) min = t;
    }
    return min;
  }
  let bound = eng.solveEstimate(cells);
  for (;;) {
    const r = dfs(cells, 0, bound, -1, []);
    if (Array.isArray(r)) return r;
    if (!Number.isFinite(r)) throw new Error('solve: search space exhausted');
    bound = r;
  }
}

// A single-step tap (cell c adjacent to the blank b) expressed as the arrow key
// the player would press and the direction word the announcer must speak. The
// blank moves to c; tiles move the opposite way (spec/01 controls).
const ARROW = { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight' };
function stepToDir(cells, c) {
  const n = eng.gridSizeOf(cells);
  const b = eng.blankIndex(cells);
  if (c === b - 1) return 'right';
  if (c === b + 1) return 'left';
  if (c === b - n) return 'down';
  if (c === b + n) return 'up';
  throw new Error(`stepToDir: cell ${c} is not a neighbour of blank ${b}`);
}

// Level 1 keeps the IDA* solve cheap (3×3, shallowest scramble). Since the
// interim campaign's only 3×3 boards are the tutorial levels (T-072/DEC-097),
// its onboarding popup is dismissed once at boot before the keyboard solve.
const LEVEL = 1;
const expected = expectedLevel(LEVEL);
assert.equal(expected.config.grid, 3, 'level 1 must be the 3×3 band');
assert.equal(expected.config.tutorial, true, 'level 1 opens under the tutorial popup');

const browser = await chromium.launch({ headless: true });
try {
  // Mobile-first invariant: a11y run at a 360px phone viewport.
  const page = await browser.newPage({ locale: 'en-US', viewport: { width: 360, height: 740 } });
  const pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(String(e)));
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    const url = (m.location() && m.location().url) || '';
    if (/assets\/(cards|bunny)\/[^?]+\.(png|webp)$/.test(url)) return; // per-pool card path (T-051); art lands in T-019+
    pageErrors.push('console.error: ' + m.text());
  });

  await page.goto(BUILT_URL + '?level=' + LEVEL, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.bhqTest && window.bhqTest.state().length > 0);
  // The 3×3 board is a tutorial level: dismiss its onboarding popup so keyboard
  // play begins from the board (the modal correctly holds focus until dismissed).
  await page.waitForSelector('#tutorial', { state: 'visible' });
  await page.click('#tutorialNext');

  // 1. Live region: in the a11y tree, polite, atomic, but visually hidden.
  const live = page.locator('#liveRegion');
  assert.equal(await live.count(), 1, 'the move-announcer live region exists');
  assert.equal(await live.getAttribute('role'), 'status', 'live region is a status region');
  assert.equal(await live.getAttribute('aria-live'), 'polite', 'live region is polite');
  assert.equal(await live.getAttribute('aria-atomic'), 'true', 'live region re-reads atomically');
  const liveStyle = await live.evaluate((node) => {
    const s = getComputedStyle(node);
    return { display: s.display, visibility: s.visibility, position: s.position };
  });
  assert.notEqual(liveStyle.display, 'none', 'live region must not be display:none (would mute it)');
  assert.notEqual(liveStyle.visibility, 'hidden', 'live region must not be visibility:hidden (would mute it)');
  const box = await live.boundingBox();
  assert.ok(box && box.width <= 2 && box.height <= 2, 'live region is clipped to ~1px (visually hidden)');
  console.log('ok 1 - polite live region present, atomic, visually hidden but not muted');

  // 2. Board exposes a labelled group.
  const board = page.locator('#board');
  assert.equal(await board.getAttribute('role'), 'group', 'board is a group');
  assert.equal(await board.getAttribute('aria-label'), EN['a11y.board'], 'board carries the localised label');
  console.log('ok 2 - board is a labelled group');

  // 3. Focus lands on the board once onboarding is dismissed — keyboard play
  //    needs no manual focus (the tutorial modal returns focus to the board).
  const focusedTag = await page.evaluate(() => {
    const a = document.activeElement;
    return { tag: a && a.tagName, cls: a && a.className };
  });
  assert.equal(focusedTag.tag, 'BUTTON', 'a board button is focused after the popup closes');
  assert.ok(/\btile\b/.test(focusedTag.cls || ''), 'the focused element is a tile');
  console.log('ok 3 - focus lands on the board (keyboard play needs no manual focus)');

  // 4. Keyboard-only solve with a per-move announcement assertion. The arrow
  //    keys never touch a specific element — the document-level handler drives
  //    the board, the core of "full keyboard play".
  const start = await page.evaluate(() => window.bhqTest.state());
  assert.deepEqual(start, expected.cells, 'page board == seeded Node regeneration');
  const titleOf = (tileId) => expected.events[tileId].title.en;
  const path = solve(start);
  assert.ok(path.length > 0, 'a shuffled board needs at least one move to solve');

  let state = start.slice();
  let prevText = '';   // trimmed announcement of the previous move
  let prevRaw = '';    // raw node text of the previous move (incl. toggle space)
  for (const c of path) {
    const dir = stepToDir(state, c);
    const leadTile = state[c]; // the tile that will slide into the blank
    const wantText = `${titleOf(leadTile)} moved ${EN['a11y.dir.' + dir]}`;
    await page.keyboard.press(ARROW[dir]);
    state = eng.slideTap(state, c).cells;
    const got = await page.evaluate(() => window.bhqTest.state());
    assert.deepEqual(got, state, `state after Arrow ${dir} matches the engine`);
    const raw = await live.textContent();
    assert.equal(raw.trim(), wantText, `move announced as "${wantText}"`);
    // aria-atomic re-reads only on a text change: a repeated identical move must
    // still flip the node text (trailing-space toggle) so it is re-spoken.
    if (wantText === prevText) {
      assert.notEqual(raw, prevRaw, 'a repeated move still changes the node so it re-announces');
    }
    prevText = wantText;
    prevRaw = raw;
  }
  assert.equal(await page.evaluate(() => window.bhqTest.solved()), true, 'keyboard-only play solved the level');
  console.log(`ok 4 - keyboard-only solve in ${path.length} moves, each announced`);

  // 5. Reduced motion — explicit setting: toggling it flips the body class that
  //    gates slide/celebration animations (spec/05). BHQ_SKIP_SPLASH boots
  //    straight to the menu, past the splash AND the auto-opening startup rules
  //    (DEC-052) that would otherwise overlay the settings icon.
  await page.addInitScript(() => { window.BHQ_SKIP_SPLASH = true; });
  await page.goto(BUILT_URL, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#menu', { state: 'visible' });
  await page.click('#menuSettings');
  await page.waitForSelector('#settings', { state: 'visible' });
  assert.equal(await page.evaluate(() => document.body.classList.contains('reduce-motion')), false,
    'reduce-motion off by default');
  await page.click('#motionToggle');
  assert.equal(await page.evaluate(() => document.body.classList.contains('reduce-motion')), true,
    'the reduced-motion setting adds the body class');
  assert.equal(await page.locator('#motionToggle').getAttribute('aria-pressed'), 'true',
    'the toggle reflects pressed state for screen readers');
  console.log('ok 5 - explicit reduced-motion setting toggles the body class');

  // 6. Reduced motion — OS preference: with prefers-reduced-motion:reduce the
  //    splash stays static (no fade animation) per spec/05 screen 1.
  const reduced = await browser.newContext({
    locale: 'en-US', viewport: { width: 360, height: 740 }, reducedMotion: 'reduce'
  });
  const rPage = await reduced.newPage();
  await rPage.goto(BUILT_URL, { waitUntil: 'domcontentloaded' });
  assert.equal(await rPage.locator('#splash').isVisible(), true, 'cold load starts on the splash');
  assert.equal(await rPage.evaluate(() => document.getElementById('splash').classList.contains('animate')), false,
    'reduced motion keeps the splash static (no fade animation)');
  await reduced.close();
  console.log('ok 6 - OS reduced-motion preference keeps the splash static');

  assert.equal(pageErrors.length, 0, 'no page/console errors: ' + pageErrors.join(' | '));
  console.log('\n# all accessibility checks passed');
} finally {
  await browser.close();
}
