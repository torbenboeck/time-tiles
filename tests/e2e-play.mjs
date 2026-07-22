// T-008 e2e smoke: drives the BUILT artifact (index.html — run `node build.mjs`
// first) in headless Chromium through a full scripted solve of campaign level 1.
// Covers: (T-030) splash → menu boot flow, menu anatomy, locale/theme/settings
// wiring; (T-013) chapter select (progress rings, star totals, linear chapter
// lock) and level select (10 nodes, linear unlock, per-node stars), the
// menu → chapter → level → game path and per-theme select-screen isolation;
// deterministic board (page state == Node-side regeneration), tutorial
// year cartouches, (T-066) tap-opens-the-card-detail-view (no accidental move),
// keyboard moves, an arrow-key IDA* solve, (T-012) the win sequence — year
// reveal, timeline recap, stars, next-level/menu CTAs — per-theme campaign
// progress persistence and progress-aware campaign entry, input lock after
// win, reload determinism, and (T-010) the tutorial popup sequence on levels
// 1–3 plus the year-visibility flip at level 4. Exit 0 = green; any assert
// throws and exits non-zero. Menu screenshot for the human visual check lands
// in logs/t030-menu.png (gitignored).
//
// Browser provisioning (DEC-018): playwright-core ships no browser; install the
// revision it pins with `node node_modules/playwright-core/cli.js install chromium`.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { join } from 'node:path'; // not `path`: section 6 names its solve route `path`
import { chromium } from 'playwright-core';
import { REPO, BUILT_URL, EVENTS_DIR, extractEngine, ARROW, stepToDir, unlockFullBuild } from './helpers.mjs';
import { loadCatalog } from '../scripts/lib/catalog.mjs';
import { loadDicts } from '../scripts/lib/dicts.mjs';

// The page runs locale en-US (launch option below): popup strings must match
// the en dict — read through the same loader the build inlines with, so the
// assertions track the dict files instead of hardcoding copies. DE/DA cover
// the menu's live locale cycling (T-030).
const DICTS = loadDicts(REPO);
const EN = DICTS['en-US'];
const DE = DICTS['de-DE'];
const DA = DICTS['da-DK'];

const SHOTS_DIR = join(REPO, 'logs');
fs.mkdirSync(SHOTS_DIR, { recursive: true });

const eng = extractEngine();
const CATALOG = loadCatalog(EVENTS_DIR);
// id → year for the whole catalog: the duel steps read the pair's data-ids off
// the DOM and decide "which came first" from the normative data, so they work
// for any seeded pair stream.
const YEAR_OF = new Map(CATALOG.events.map((e) => [e.id, e.year]));

// Node-side regeneration of the level the page must show: same catalog, same
// frozen pipeline (seed → sampleEvents → shuffleBoard, DEC-020), locale en
// (the page is launched with locale en-US below).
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

// Node-side regeneration of a daily board (T-014): the page's must match —
// daily = pure function of (date, locale[, theme pool]), spec/04.
function expectedDaily(date, kids) {
  const config = eng.genDailyLevel(date, 'en', kids);
  const resolved = eng.levelPool(config, CATALOG.byCategory, 'en');
  const rng = eng.createRng(config.seed);
  const sample = eng.sampleEvents(resolved.pool, config.cards, rng,
    { ...config.sample, avoidIds: resolved.avoidIds });
  const board = eng.shuffleBoard(config.grid, config.shuffle.steps, rng);
  return { config, events: sample.events, cells: board.cells };
}

// IDA* over the engine's own move model (admissible heuristic: linear-conflict
// Manhattan). Returns the list of cell indices to tap, single steps only —
// trivial work for a 3×3 some ~27 walk-steps from solved.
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

const expected = expectedLevel(1);
assert.equal(expected.config.grid, 3, 'level 1 must be the 3×3 band');

const browser = await chromium.launch({ headless: true });
try {
  // Mobile-first invariant: smoke runs at a 360px phone viewport.
  const page = await browser.newPage({
    locale: 'en-US',
    viewport: { width: 360, height: 740 }
  });
  await unlockFullBuild(page); // T-095: this suite drives the FULL game (chapters 2+, free play)
  const pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(String(e)));
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    // Missing card art is an EXPECTED state until T-019+ generates the PNGs:
    // the renderer falls back to the parchment face (DEC-024); the bunny
    // sheet is the same until T-024 (SVG fallback, T-018). Only failed loads
    // under assets/cards/ + assets/bunny/ are tolerated; everything else still fails.
    const url = (m.location() && m.location().url) || '';
    if (/assets\/(cards|bunny)\/[^?]+\.(png|webp)$/.test(url)) return; // per-pool card path (T-051)
    pageErrors.push('console.error: ' + m.text());
  });

  const ready = () => page.waitForFunction(() => window.bhqTest && window.bhqTest.state().length > 0);

  const t = {
    state: () => page.evaluate(() => window.bhqTest.state()),
    moves: () => page.evaluate(() => window.bhqTest.moves()),
    solved: () => page.evaluate(() => window.bhqTest.solved()),
  };

  // 0a. Boot flow (T-030, DEC-033): a plain load shows the Bluestar splash
  //     (cold load, skippable), then the menu — the game starts from the
  //     Campaign card. Menu anatomy per spec/05 screen 2: title header,
  //     icon-led mode cards (Continue hidden — nothing in progress; Daily
  //     live since T-014, Free play since T-015), settings/theme/locale
  //     icon row, Bluestar footer logo, version small print.
  // domcontentloaded: the default 'load' waits for the brand PNGs, by which
  // time the ~2.2s splash may already have auto-dismissed (it did, flakily).
  await page.goto(BUILT_URL, { waitUntil: 'domcontentloaded' });
  assert.equal(await page.locator('#splash').isVisible(), true, 'cold load starts on the splash');
  assert.ok((await page.locator('#splash img').getAttribute('src')).includes('assets/brand/bluestar-logo-on-dark-splash.png'),
    'splash shows the Bluestar splash asset');
  assert.equal(await page.locator('#splashTitle').textContent(), EN['app.title'], 'splash carries the app title');
  assert.equal(await page.title(), EN['app.title'], 'browser tab carries the app title (T-052)');
  assert.equal(await page.locator('link[rel="manifest"]').count(), 1, 'PWA manifest is linked (T-052)');
  // Skip via a synthetic click: race-free against the auto-dismiss timer.
  await page.evaluate(() => document.getElementById('splash').click());
  await page.waitForSelector('#menu', { state: 'visible' });
  assert.equal(await page.locator('#splash').isVisible(), false, 'tap skips the splash');
  assert.equal(await page.locator('#menu').isVisible(), true, 'menu follows the splash');
  // Startup rules (T-032, spec/05 screen 1b) auto-open over the menu on every
  // start until opted out — the full flow has its own e2e (e2e-startup.mjs);
  // here they just get closed so the menu checks below see a clean screen.
  assert.equal(await page.locator('#rules').isVisible(), true, 'startup rules follow the splash (T-032)');
  assert.equal(await page.locator('#rulesOptOut').isVisible(), true, 'startup open carries the opt-out row');
  await page.click('#rulesClose');
  assert.equal(await page.locator('#rules').isVisible(), false, 'startup rules closed');
  assert.equal(await page.locator('#menuTitle').textContent(), EN['app.title']);
  assert.equal(await page.locator('#menuContinue').isVisible(), false, 'no Continue card without a game in progress');
  assert.equal(await page.locator('#menuCampaign .card-title').textContent(), EN['menu.campaign']);
  assert.equal(await page.locator('#menuCampaign .card-desc').textContent(), EN['menu.campaign.desc']);
  assert.equal(await page.locator('#menuDaily').isDisabled(), false, 'Daily is live (T-014)');
  assert.equal(await page.locator('#menuFreeplay').isDisabled(), false, 'Free play is live (T-015)');
  assert.equal(await page.locator('#menuDaily .card-desc').textContent(), EN['menu.daily.desc'],
    'unsolved today: the standing invitation (spec/04 mode select)');
  assert.equal(await page.locator('#menuFreeplay .card-desc').textContent(), EN['menu.freeplay.desc']);
  for (const card of ['menuContinue', 'menuCampaign', 'menuDaily', 'menuFreeplay']) {
    assert.equal(await page.locator(`#${card} .card-icon svg`).count(), 1, `${card} is icon-led (inline SVG)`);
  }
  assert.equal(await page.locator('#menuSettings').getAttribute('aria-label'), EN['menu.settings']);
  // Voksen/Barn game choice (T-049): Adult is the default selection; the labels
  // are localised and the active game carries aria-pressed=true.
  assert.equal(await page.locator('#chooseAdultLabel').textContent(), EN['menu.adult']);
  assert.equal(await page.locator('#chooseKidsLabel').textContent(), EN['menu.child']);
  assert.equal(await page.locator('#chooseAdult').getAttribute('aria-pressed'), 'true',
    'Adult is the default game choice');
  assert.equal(await page.locator('#chooseKids').getAttribute('aria-pressed'), 'false');
  assert.equal(await page.locator('#menuLocale').getAttribute('aria-label'), EN['settings.language']);
  assert.ok((await page.locator('.menu-footer img').getAttribute('src')).includes('assets/brand/bluestar-logo-on-dark-menu.png'),
    'menu footer carries the Bluestar menu asset');
  assert.match(await page.locator('#version').textContent(), /^v\d+\.\d+\.\d+$/, 'version small print in the footer');
  // Menu bunny idle (T-018, spec/05 screen 2): present directly above the
  // Bluestar footer logo (T-093), decorative (aria-hidden), SVG fallback until
  // T-024's sheet. (The above-footer geometry is asserted in e2e-startup §2b.)
  assert.equal(await page.locator('#menuBunny').isVisible(), true, 'menu shows the bunny idle (T-018)');
  assert.equal(await page.locator('#menuBunny').getAttribute('aria-hidden'), 'true', 'menu bunny is decorative');
  assert.equal(await page.locator('#menuBunny .bunny-fallback svg').count(), 1, 'fallback bunny mounted');
  // T-085 regression: the holder box must carry the sprite FRAME's native aspect
  // ratio so `background-size:600% 100%` paints one frame undistorted. The pre-fix
  // bug drew a 256:1024 frame (aspect 0.25) into a near-square ~0.86 box → the
  // bunny squashed flat. Assert the rendered box aspect tracks the real sheet
  // frame (width/6 : height) within 3%, and is nowhere near the old squashed box.
  const sheetHeader = fs.readFileSync(join(REPO, 'assets', 'bunny', 'bunny-spritesheet.png'));
  const sheetW = sheetHeader.readUInt32BE(16), sheetH = sheetHeader.readUInt32BE(20);
  const frameAspect = (sheetW / 6) / sheetH;
  const bunnyBox = await page.locator('#menuBunny').boundingBox();
  const boxAspect = bunnyBox.width / bunnyBox.height;
  assert.ok(Math.abs(boxAspect - frameAspect) / frameAspect < 0.03,
    `menu bunny box aspect ${boxAspect.toFixed(3)} must track sheet frame aspect ${frameAspect.toFixed(3)} (T-085, no squash)`);
  assert.ok(boxAspect < 0.7,
    `menu bunny must be portrait, not the pre-T-085 squashed near-square (got ${boxAspect.toFixed(3)})`);
  // T-085 covers EVERY slot, not just this one: the fix removes the explicit width
  // from all bunny holders (menu incl. kids, tutorial speaker, win, kids board
  // bunny) and locks `aspect-ratio` on `.bunny` — `aspect-ratio` is ignored the
  // moment a width is re-added, which would re-squash that holder. Rather than
  // navigate to each context, assert the invariant structurally over the stylesheet:
  // `.bunny` declares an aspect-ratio, and NO holder selector sets a width. This
  // guards holders that live in overlays/other themes (tutorial, win, kids) too.
  const cssGuard = await page.evaluate(() => {
    const HOLDER = /(^|[\s,])(\.bunny-(menu|speaker|win)|#boardBunny)$/; // holder, not descendant .bunny-pose
    let baseHasAspect = false;
    const widthOffenders = [];
    for (const sheet of Array.from(document.styleSheets)) {
      let rules;
      try { rules = sheet.cssRules; } catch { continue; }
      for (const rule of Array.from(rules || [])) {
        const sel = rule.selectorText;
        if (!sel || !rule.style) continue;
        for (const part of sel.split(',').map((s) => s.trim())) {
          if (/(^|\s)\.bunny$/.test(part) && rule.style.aspectRatio) baseHasAspect = true;
          if (HOLDER.test(' ' + part) && rule.style.width) widthOffenders.push(part + ' { width:' + rule.style.width + ' }');
        }
      }
    }
    return { baseHasAspect, widthOffenders };
  });
  assert.ok(cssGuard.baseHasAspect, '.bunny must lock an aspect-ratio so every frame renders undistorted (T-085)');
  assert.deepEqual(cssGuard.widthOffenders, [],
    `no bunny holder may set an explicit width — it overrides aspect-ratio and re-squashes that slot (T-085): ${cssGuard.widthOffenders.join('; ')}`);
  await page.screenshot({ path: join(SHOTS_DIR, 't030-menu.png') });
  console.log('ok 0a - splash → menu boot flow, menu anatomy per spec/05');

  // 0b. The locale globe cycles en → de → da → en, re-rendering strings live
  //     and tracking document.lang; the Voksen/Barn choice flips the active
  //     game Standard ↔ Kids (T-049).
  await page.click('#menuLocale');
  assert.equal(await page.evaluate(() => document.documentElement.lang), 'de-DE');
  assert.equal(await page.locator('#menuSettings').getAttribute('aria-label'), DE['menu.settings']);
  assert.equal(await page.locator('#menuCampaign .card-title').textContent(), DE['menu.campaign']);
  await page.click('#menuLocale');
  assert.equal(await page.locator('#menuSettings').getAttribute('aria-label'), DA['menu.settings']);
  await page.click('#menuLocale');
  assert.equal(await page.locator('#menuSettings').getAttribute('aria-label'), EN['menu.settings']);
  assert.equal(await page.evaluate(() => document.documentElement.lang), 'en-US');
  await page.click('#chooseKids');
  assert.equal(await page.evaluate(() => window.bhqTest.theme()), 'kids');
  assert.equal(await page.locator('#chooseKids').getAttribute('aria-pressed'), 'true',
    'Barn becomes the active game');
  assert.equal(await page.locator('#chooseAdult').getAttribute('aria-pressed'), 'false');
  await page.click('#chooseAdult');
  assert.equal(await page.evaluate(() => window.bhqTest.theme()), 'standard');
  assert.equal(await page.locator('#chooseAdult').getAttribute('aria-pressed'), 'true');
  console.log('ok 0b - locale cycle (en→de→da→en) and Voksen/Barn choice');

  // 0c. Settings overlay (spec/05 screen 8): the gear opens it; the
  //     reduced-motion toggle flips aria-pressed + the body class live;
  //     Escape closes the overlay.
  await page.click('#menuSettings');
  assert.equal(await page.locator('#settings').isVisible(), true, 'gear opens the settings overlay');
  assert.equal(await page.locator('#settingsTitle').textContent(), EN['menu.settings']);
  assert.equal(await page.locator('#soundToggle').getAttribute('aria-pressed'), 'true', 'sound defaults on');
  assert.equal(await page.locator('#motionToggle').getAttribute('aria-pressed'), 'false');
  await page.click('#motionToggle');
  assert.equal(await page.locator('#motionToggle').getAttribute('aria-pressed'), 'true');
  assert.equal(await page.evaluate(() => document.body.classList.contains('reduce-motion')), true,
    'reduced motion applies immediately');
  await page.click('#motionToggle');
  assert.equal(await page.evaluate(() => document.body.classList.contains('reduce-motion')), false);
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('#settings').isVisible(), false, 'Escape closes settings');
  console.log('ok 0c - settings overlay: sound/reduced-motion toggles, Escape');

  // 0d. Chapter select (T-013, spec/05 screen 3): the Campaign card opens it —
  //     10 chapter cards with a progress ring + star total; only chapter 1 is
  //     reachable on fresh progress (linear unlock, spec/02); the rest are
  //     inert with a padlock. Back arrow and Escape both return to the menu.
  // Interim no-repeat campaign (T-072/DEC-097): 6 chapters, keyed by pool id,
  // with sizes [1,2,3,1,1,1] over 9 levels. Only chapter 1 (Dawn of Time, 1
  // level) is reachable on fresh progress.
  const CH_IDS = ['dawn', 'world', 'science', 'art', 'national', 'finale'];
  const CH_SIZES = [1, 2, 3, 1, 1, 1];
  // The sort (linear) puzzle is now the fresh-profile default (T-081); this suite
  // exercises the SLIDE campaign, so select it explicitly before entering.
  await page.click('#chooseSlide');
  await page.click('#menuCampaign');
  await page.waitForSelector('#chapters', { state: 'visible' });
  assert.equal(await page.locator('#menu').isVisible(), false, 'campaign leaves the menu');
  assert.equal(await page.locator('#chaptersTitle').textContent(), EN['chapters.title']);
  assert.equal(await page.locator('#chaptersBack').getAttribute('aria-label'), EN['ui.back']);
  assert.equal(await page.locator('.chapter-card').count(), 6, '6 chapter cards (one per pool)');
  assert.equal(await page.locator('.chapter-card .ring-arc').count(), 6, 'every card carries a progress ring');
  for (let ch = 1; ch <= 6; ch++) {
    const card = page.locator(`.chapter-card[data-chapter="${ch}"]`);
    assert.equal(await card.locator('.card-title').textContent(), EN[`chapter.${CH_IDS[ch - 1]}`],
      `chapter ${ch} card carries its dict name`);
    assert.equal(await card.locator('.ring-text').textContent(), `0/${CH_SIZES[ch - 1]}`, 'fresh ring is empty');
    assert.equal(await card.isDisabled(), ch !== 1, `fresh progress: only chapter 1 is reachable (ch ${ch})`);
  }
  assert.equal(await page.locator('.chapter-card[data-chapter="1"] .chapter-stars').textContent(),
    '★ 0', 'star total on the reachable card');
  assert.equal(await page.locator('.chapter-card[data-chapter="2"] .chapter-lock').count(), 1,
    'locked chapters show the padlock');
  assert.ok((await page.locator('.chapter-card[data-chapter="2"]').getAttribute('aria-label')).includes(EN['ui.locked']),
    'locked chapter announces itself');
  await page.click('#chaptersBack');
  assert.equal(await page.locator('#menu').isVisible(), true, 'back arrow returns to the menu');

  // 0d2. Level-jump shortcut (T-080): three quick clicks on the small-print
  //      version label open the chapter select with EVERY chapter + level
  //      reachable — an unadvertised support/testing jump to any campaign level.
  //      A lone click is inert (a normal player never trips it). Fresh progress
  //      here → chapter 2 is normally locked, so the unlock is observable; and
  //      the override must NOT leak into a subsequent normal Campaign open.
  const ver = page.locator('#version');
  await ver.click(); // a single stray click does nothing
  assert.equal(await page.locator('#menu').isVisible(), true, 'one click on the version stays on the menu');
  assert.equal(await page.locator('#chapters').isVisible(), false, 'one click never opens the level select');
  await ver.click({ clickCount: 3, delay: 40 }); // three fast clicks fire the shortcut
  await page.waitForSelector('#chapters', { state: 'visible' });
  assert.equal(await page.locator('.chapter-card[data-chapter="2"]').isDisabled(), false,
    'the shortcut unlocks a normally-locked chapter');
  assert.equal(await page.locator('.chapter-card[data-chapter="2"] .chapter-lock').count(), 0,
    'no padlock on a shortcut-unlocked chapter');
  assert.ok(!(await page.locator('.chapter-card[data-chapter="2"]').getAttribute('aria-label')).includes(EN['ui.locked']),
    'a shortcut-unlocked chapter no longer announces itself locked');
  await page.click('.chapter-card[data-chapter="6"]'); // the 6×6 finale, deep in the locked zone
  await page.waitForSelector('#levels', { state: 'visible' });
  assert.equal(await page.locator('.level-node[disabled]').count(), 0,
    'every level node in the jumped-to chapter is reachable');
  await page.click('#levelsBack');
  await page.click('#chaptersBack');
  assert.equal(await page.locator('#menu').isVisible(), true, 'the shortcut browse returns to the menu');
  await page.click('#menuCampaign');
  await page.waitForSelector('#chapters', { state: 'visible' });
  assert.equal(await page.locator('.chapter-card[data-chapter="2"]').isDisabled(), true,
    'the unlock override does not leak into a normal Campaign open');
  assert.equal(await page.locator('.chapter-card[data-chapter="2"] .chapter-lock').count(), 1,
    'a normal open re-locks with the padlock');
  await page.click('#chaptersBack');
  assert.equal(await page.locator('#menu').isVisible(), true, 'back to the menu after the re-lock check');
  console.log('ok 0d2 - version triple-click opens an all-unlocked level select; single click inert; no leak');

  await page.click('#menuCampaign');
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('#menu').isVisible(), true, 'Escape returns to the menu too');
  await page.click('#menuCampaign');
  console.log('ok 0d - chapter select: 6 ringed cards, linear lock, back/Escape');

  // 0e. Level select (T-013, spec/05 screen 4): chapter 1 (Dawn of Time) opens
  //     its single level node — level 1 unlocked on fresh progress; Escape
  //     returns to the chapter select; tapping the node starts the game.
  await page.click('.chapter-card[data-chapter="1"]');
  await page.waitForSelector('#levels', { state: 'visible' });
  assert.equal(await page.locator('#chapters').isVisible(), false, 'level select replaces the chapter select');
  assert.equal(await page.locator('#levelsTitle').textContent(), EN['chapter.dawn'],
    'level select is headed by the chapter name');
  assert.equal(await page.locator('.level-node').count(), 1, 'chapter 1 has a single level node');
  assert.equal(await page.locator('.level-node[data-level="1"] .level-no').textContent(), '1');
  assert.equal(await page.locator('.level-node[data-level="1"]').isDisabled(), false, 'level 1 is playable');
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('#chapters').isVisible(), true, 'Escape returns to the chapter select');
  await page.click('.chapter-card[data-chapter="1"]');
  await page.click('.level-node[data-level="1"]');
  await ready();
  assert.equal(await page.locator('#levels').isVisible(), false, 'starting a level leaves the select screens');
  assert.equal((await page.evaluate(() => window.bhqTest.config())).level, 1, 'node 1 starts level 1');
  console.log('ok 0e - level select: single node in chapter 1, node starts the game');

  // 0. Tutorial popup before L1 (T-010, spec/02 §Tutorial): popup 1 visible
  //    with the dict strings, board input blocked while open, icon-button
  //    dismissal (aria-label per icon-first UI, spec/05).
  assert.equal(await page.locator('#tutorial').isVisible(), true, 'L1 starts under tutorial popup 1');
  assert.equal(await page.locator('#tutorialTitle').textContent(), EN['tutorial.1.title']);
  assert.equal(await page.locator('#tutorialBody').textContent(), EN['tutorial.1.body']);
  assert.equal(await page.locator('#tutorialNext').getAttribute('aria-label'), EN['tutorial.continue']);
  // Bunny speaker (T-018, spec/05: tutorial popups carry the bunny in BOTH themes).
  assert.equal(await page.locator('#tutorialBunny').isVisible(), true, 'tutorial popup shows the bunny speaker');
  assert.equal(await page.locator('#tutorialBunny').getAttribute('aria-hidden'), 'true', 'speaker bunny is decorative');
  // Standard play: the bunny is NEVER on or around the board (spec/05 §Standard).
  assert.equal(await page.locator('#boardBunny').isVisible(), false, 'no board bunny in Standard play');
  // Focus trap + aria-describedby (T-033, B-006): the aria-modal tutorial dialog
  // links its body text and Tab/Shift+Tab must cycle ONLY within it — keyboard
  // focus must never reach the board/HUD behind the overlay.
  assert.equal(await page.locator('#tutorial').getAttribute('aria-describedby'), 'tutorialBody',
    'tutorial dialog describes itself via its body text');
  assert.equal(await page.evaluate(() => document.activeElement && document.activeElement.id), 'tutorialNext',
    'tutorial popup lands focus on its continue button');
  await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(() => document.getElementById('tutorial').contains(document.activeElement)), true,
    'Tab keeps focus inside the open tutorial dialog');
  await page.keyboard.press('Shift+Tab');
  assert.equal(await page.evaluate(() => document.getElementById('tutorial').contains(document.activeElement)), true,
    'Shift+Tab keeps focus inside the open tutorial dialog');
  const stateAtPopup = await t.state();
  for (const key of ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']) {
    await page.keyboard.press(key);
  }
  assert.deepEqual(await t.state(), stateAtPopup, 'arrows must not move tiles behind the popup');
  assert.equal(await t.moves(), 0, 'no moves counted while the popup is open');
  await page.click('#tutorialNext');
  assert.equal(await page.locator('#tutorial').isVisible(), false, 'popup dismissed by its icon button');
  console.log('ok 0 - tutorial popup 1 before L1, input blocked until dismissed');

  // 1. Deterministic board: the page renders exactly the Node-side level.
  const config = await page.evaluate(() => window.bhqTest.config());
  assert.equal(config.level, 1);
  assert.equal(config.grid, 3);
  assert.equal(config.yearsVisible, true, 'level 1 is a tutorial level');
  const state0 = await t.state();
  assert.deepEqual(state0, expected.cells, 'page board must equal seeded Node regeneration');
  const titles = await page.evaluate(() => window.bhqTest.titles());
  assert.deepEqual(titles, expected.events.map((e) => e.title.en), 'tile titles from the catalog, ascending year');
  console.log('ok 1 - deterministic board (page == Node, seeded)');

  // 2. Placeholder faces: 8 title tiles, year cartouches visible (tutorial).
  assert.equal(await page.locator('button.tile').count(), 8);
  // Scoped to #board so the assert is unambiguously about the TILES' year cartouches.
  assert.equal(await page.locator('#board .tile-year').count(), 8, 'tutorial level shows a year on every card');
  const wantYear = eng.formatYear(expected.events[0].year, expected.events[0].precision, 'en');
  const cellOfTile0 = state0.indexOf(0);
  assert.equal(await page.locator(`button[data-cell="${cellOfTile0}"] .tile-year`).textContent(),
    wantYear, 'year cartouche uses the engine formatting');
  console.log('ok 2 - title-only card faces with tutorial year cartouches');

  // 3. Tap/click opens the card DETAIL view (T-066, DEC-090) — it NEVER moves a
  //    tile ("no accidental moves from a tap"). The view shows the tapped card's
  //    full title; the year appears only when it is already visible on the board
  //    — level 1 is a tutorial level, so the year shows here too.
  const n = config.grid;
  const blank0 = state0.indexOf(state0.length - 1);
  const cardCell = state0.findIndex((_, i) => i !== blank0);
  const cardTile = state0[cardCell];
  await page.click(`button[data-cell="${cardCell}"]`);
  assert.equal(await page.locator('#detail').isVisible(), true, 'a tap opens the card detail view');
  assert.equal(await page.locator('#detailTitle').textContent(), expected.events[cardTile].title.en,
    'detail view shows the tapped card\'s full title');
  assert.equal(await page.locator('#detailYear').isVisible(), true,
    'tutorial level: the detail view shows the already-visible year');
  assert.equal(await page.locator('#detailYear').textContent(),
    eng.formatYear(expected.events[cardTile].year, expected.events[cardTile].precision, 'en'),
    'detail year uses the engine formatting');
  assert.deepEqual(await t.state(), state0, 'opening the detail view must not move the board');
  assert.equal(await t.moves(), 0, 'a tap counts no move');
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('#detail').isVisible(), false, 'Escape closes the detail view');
  assert.deepEqual(await t.state(), state0, 'closing the detail view leaves the board untouched');
  console.log('ok 3 - tap opens the card detail view (no move); Escape closes it');

  // 4. (Tap-to-move — including the row/column multi-slide — was removed with
  //    click-to-move, DEC-090; slideTap's multi-slide stays covered in
  //    tests/engine.test.mjs. The board now moves by swipe/drag/keys only.)
  let movesSoFar = 0;

  // 4b. Pointer-drag to move (T-067): the desktop-pointer input. Grab a tile
  //     sharing the blank's row/column and drag it TOWARD the empty cell to
  //     slide it in — a real mouse gesture (pointerType 'mouse'), the actual
  //     desktop path. Verifies the drag moves like slideTap, that dragging the
  //     other way is a no-op, and that a plain click still opens the detail view
  //     (drag works ALONGSIDE the tap-to-read behaviour, DEC-090).
  const dirTowardBlank = (cells, cell) => {
    const gs = eng.gridSizeOf(cells), b = eng.blankIndex(cells);
    if (Math.floor(cell / gs) === Math.floor(b / gs)) return b < cell ? 'left' : 'right';
    return b < cell ? 'up' : 'down';
  };
  const dragTile = async (cell, dir, dist) => {
    // Wait out any in-flight T-084 move animation so the grab point is the
    // card's resting box, not a mid-flight transformed one.
    await page.waitForFunction(() => !window.bhqTest.animating());
    const box = await page.locator(`button[data-cell="${cell}"]`).boundingBox();
    const sx = box.x + box.width / 2, sy = box.y + box.height / 2;
    const off = { up: [0, -dist], down: [0, dist], left: [-dist, 0], right: [dist, 0] }[dir];
    await page.mouse.move(sx, sy);
    await page.mouse.down();
    await page.mouse.move(sx + off[0], sy + off[1], { steps: 5 });
    await page.mouse.up();
  };
  const dragState = await t.state();
  const db = eng.blankIndex(dragState);
  // A distance-1 neighbour of the blank (single-step slide, moves == 1): the
  // horizontal neighbour when the blank has one (every grid width > 1, so this
  // is the live path); the vertical fallback covers a hypothetical 1-wide grid.
  const dragCell = (db % config.grid) > 0 ? db - 1
    : (db % config.grid) < config.grid - 1 ? db + 1
      : (Math.floor(db / config.grid) > 0 ? db - config.grid : db + config.grid);
  const toBlank = dirTowardBlank(dragState, dragCell);
  const away = { up: 'down', down: 'up', left: 'right', right: 'left' }[toBlank];
  const preDragMoves = await t.moves();
  // Dragging AWAY from the blank must not move the board.
  await dragTile(dragCell, away, 44);
  assert.deepEqual(await t.state(), dragState, 'a drag away from the blank does not move the board');
  assert.equal(await t.moves(), preDragMoves, 'a no-op drag counts no move');
  assert.equal(await page.locator('#detail').isVisible(), false, 'a deliberate drag never opens the detail view');
  // Dragging TOWARD the blank slides the tile in, exactly like slideTap.
  const wantDrag = eng.slideTap(dragState, dragCell);
  await dragTile(dragCell, toBlank, 44);
  assert.deepEqual(await t.state(), wantDrag.cells, `drag ${toBlank} slides the tile like slideTap`);
  assert.equal(await t.moves(), preDragMoves + wantDrag.moves, 'the drag counts exactly its move(s)');
  movesSoFar += wantDrag.moves;
  // Tap-to-read still works after the drag handlers are live: a plain click
  // opens the detail view (no move), proving the two inputs coexist.
  const afterDrag = await t.state();
  const tapCell = afterDrag.findIndex((_, i) => i !== eng.blankIndex(afterDrag));
  await page.click(`button[data-cell="${tapCell}"]`);
  assert.equal(await page.locator('#detail').isVisible(), true, 'a plain click still opens the detail view');
  assert.deepEqual(await t.state(), afterDrag, 'the tap did not move the board');
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('#detail').isVisible(), false, 'Escape closes the detail view');
  console.log(`ok 4b - pointer drag (${toBlank}) slides like slideTap; away-drag is a no-op; tap still reads`);

  // 5. Keyboard: arrow key slides the tile that moves into the blank.
  const beforeKey = await t.state();
  const dir = ['up', 'down', 'left', 'right'].find((d) => eng.slideDir(beforeKey, d));
  const wantKey = eng.slideDir(beforeKey, dir);
  await page.keyboard.press({ up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight' }[dir]);
  assert.deepEqual(await t.state(), wantKey.cells, `ArrowKey ${dir} must match engine slideDir`);
  movesSoFar += wantKey.moves;
  console.log(`ok 5 - keyboard move (${dir})`);

  // 5b. Card move animation (T-084): a real slide LIFTS + TRAVELS the moved card
  //     (a FLIP on the SAME reused tile node — no teleport, and no re-created
  //     <img> so the T-069 flash never returns), while the reduced-motion path is
  //     static. `bhqTest.flips` counts moves that actually animated; `animating`
  //     is true while a card is still in flight.
  const flipsBefore = await page.evaluate(() => window.bhqTest.flips());
  const animState = await t.state();
  const arrowOf = { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight' };
  const animDir = ['up', 'down', 'left', 'right'].find((d) => eng.slideDir(animState, d));
  const wantAnim = eng.slideDir(animState, animDir);
  await page.keyboard.press(arrowOf[animDir]);
  assert.deepEqual(await t.state(), wantAnim.cells, 'the animated move still lands on the engine state');
  movesSoFar += wantAnim.moves;
  assert.ok(await page.evaluate(() => window.bhqTest.flips()) > flipsBefore,
    'motion on: a slide animates the moved card (FLIP ran)');
  await page.waitForFunction(() => !window.bhqTest.animating()); // the card lands
  // Reduced motion: the same kind of move must NOT animate — no FLIP, nothing
  // mid-flight; the card just appears at its new cell.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const flipsRM = await page.evaluate(() => window.bhqTest.flips());
  const rmState = await t.state();
  const rmDir = ['up', 'down', 'left', 'right'].find((d) => eng.slideDir(rmState, d));
  const wantRM = eng.slideDir(rmState, rmDir);
  await page.keyboard.press(arrowOf[rmDir]);
  assert.deepEqual(await t.state(), wantRM.cells, 'reduced-motion move still lands on the engine state');
  movesSoFar += wantRM.moves;
  assert.equal(await page.evaluate(() => window.bhqTest.flips()), flipsRM,
    'reduced motion: the move is static (no FLIP)');
  assert.equal(await page.evaluate(() => window.bhqTest.animating()), false,
    'reduced motion: no card is left mid-flight');
  await page.emulateMedia({ reducedMotion: null });
  console.log('ok 5b - card move animation lifts+travels with motion, static under reduced motion (T-084)');

  // 5c. Drag lift (T-092): grabbing a card and moving the pointer raises a
  //     floating "ghost" of the card that FOLLOWS the cursor — the play-test-#5
  //     pickup feedback the T-084 FLIP (landing only) lacked. Verified WITHOUT
  //     changing the board: the grabbed tile is dragged along the axis it cannot
  //     slide (perpendicular to its toward-blank direction), a guaranteed no-op,
  //     so the assertions isolate the lift itself. A grab alone (no pointer move)
  //     raises no ghost; reduced motion is static (no ghost at all).
  await page.waitForFunction(() => !window.bhqTest.animating()); // let §5b settle
  const liftState = await t.state();
  const lb = eng.blankIndex(liftState);
  let liftCell, liftDelta;
  if ((lb % config.grid) > 0) { liftCell = lb - 1; liftDelta = [0, 40]; }
  else if ((lb % config.grid) < config.grid - 1) { liftCell = lb + 1; liftDelta = [0, 40]; }
  else if (Math.floor(lb / config.grid) > 0) { liftCell = lb - config.grid; liftDelta = [40, 0]; }
  else { liftCell = lb + config.grid; liftDelta = [40, 0]; }
  const liftBox = await page.locator(`button[data-cell="${liftCell}"]`).boundingBox();
  const lcx = liftBox.x + liftBox.width / 2, lcy = liftBox.y + liftBox.height / 2;
  const liftMovesBefore = await t.moves();
  await page.mouse.move(lcx, lcy);
  await page.mouse.down();
  assert.equal(await page.evaluate(() => window.bhqTest.ghost()), null,
    'no lift ghost before the pointer moves (a grab alone is not a drag)');
  // Past the drag threshold: the ghost appears, offset toward the pointer.
  await page.mouse.move(lcx + liftDelta[0], lcy + liftDelta[1], { steps: 3 });
  const g1 = await page.evaluate(() => window.bhqTest.ghost());
  assert.ok(g1, 'a live drag raises the floating card ghost');
  // Drag further; the ghost tracks the cursor (its box shifts by ~the extra delta).
  await page.mouse.move(lcx + liftDelta[0] * 2, lcy + liftDelta[1] * 2, { steps: 3 });
  const g2 = await page.evaluate(() => window.bhqTest.ghost());
  assert.ok(g2, 'the ghost persists through the drag');
  const shifted = Math.abs(g2.x - g1.x) + Math.abs(g2.y - g1.y);
  assert.ok(shifted > 20, `the lift follows the pointer (ghost moved ${shifted.toFixed(0)}px)`);
  await page.mouse.up();
  assert.equal(await page.evaluate(() => window.bhqTest.ghost()), null,
    'the ghost is gone once the drag ends');
  assert.deepEqual(await t.state(), liftState, 'the non-move lift drag left the board unchanged');
  assert.equal(await t.moves(), liftMovesBefore, 'the lift drag counted no move');
  // Reduced motion: the lift IS motion, so it is suppressed entirely (static path).
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.mouse.move(lcx, lcy);
  await page.mouse.down();
  await page.mouse.move(lcx + liftDelta[0], lcy + liftDelta[1], { steps: 3 });
  assert.equal(await page.evaluate(() => window.bhqTest.ghost()), null,
    'reduced motion: the drag lift is suppressed (static path)');
  await page.mouse.up();
  await page.emulateMedia({ reducedMotion: null });
  assert.deepEqual(await t.state(), liftState, 'reduced-motion lift drag left the board unchanged');
  console.log('ok 5c - drag lift ghost follows the pointer; none on grab-only/reduced-motion (T-092)');

  // 6. Scripted solve: IDA* path from the current state, driven by ARROW KEYS
  //    (click no longer moves — DEC-090). Win sequence (T-012, spec/01): the
  //    recap overlay waits out the year-reveal beat, then shows the timeline
  //    recap (cards in chronological order WITH years), stars, move count, and
  //    the next-level + menu CTAs.
  assert.equal(await page.evaluate(() => window.bhqTest.stars()), null, 'no stars before the win');
  const path = solve(await t.state());
  let solveState = await t.state();
  for (const cell of path) {
    await page.keyboard.press(ARROW[stepToDir(eng, solveState, cell)]);
    solveState = eng.slideTap(solveState, cell).cells;
  }
  assert.equal(await t.solved(), true, 'board must report solved');
  assert.deepEqual(await t.state(), eng.solvedBoard(n), 'final state is the identity permutation');
  assert.equal(await t.moves(), movesSoFar + path.length, 'move counter == taps that shifted tiles');
  assert.equal(await page.locator('#win').isVisible(), false, 'recap waits out the year-reveal beat');
  await page.waitForSelector('#win', { state: 'visible' });
  assert.equal(await page.locator('#winTitle').textContent(), EN['win.title'], 'win title from the en dict');
  assert.deepEqual(await page.$$eval('#winTimeline .win-tcard .tile-title', (els) => els.map((e) => e.textContent)),
    expected.events.map((e) => e.title.en), 'timeline recap cards in chronological order');
  assert.deepEqual(await page.$$eval('#winTimeline .win-tcard .tile-year', (els) => els.map((e) => e.textContent)),
    expected.events.map((e) => eng.formatYear(e.year, e.precision, 'en')), 'every recap card shows its year');
  assert.equal(await page.locator('#winTimeline').getAttribute('aria-label'), EN['win.timeline']);
  // Star scoring (T-011, spec/01): par = the walk length S, 0 helps used here —
  // the page must agree with the engine's starsFor.
  const wantStars = eng.starsFor(movesSoFar + path.length, expected.config.shuffle.steps, 0);
  assert.equal(await page.evaluate(() => window.bhqTest.stars()), wantStars, 'stars match engine starsFor');
  assert.equal(await page.locator('#winStars').textContent(),
    '★★★'.slice(0, wantStars) + '☆☆☆'.slice(0, 3 - wantStars), 'win banner shows the star rating');
  // The star image carries a dedicated "{n} of {m} stars" aria-label (T-036),
  // not the reused duel-progress "{n} of {m}" phrasing.
  assert.equal(await page.locator('#winStars').getAttribute('aria-label'),
    EN['win.stars.aria'].replace('{n}', String(wantStars)).replace('{m}', '3'),
    'win stars expose the dedicated stars aria string');
  assert.equal(await page.locator('#winNext').isVisible(), true, 'next-level CTA on a non-final level');
  assert.equal(await page.locator('#winNext').getAttribute('aria-label'), EN['win.next']);
  assert.equal(await page.locator('#winMenu').isVisible(), true, 'menu CTA beside it');
  assert.equal(await page.locator('#winMenu').getAttribute('aria-label'), EN['hud.home']);
  // Win celebration bunny (T-018, spec/05: win screen celebration in BOTH themes).
  assert.equal(await page.locator('#winBunny').isVisible(), true, 'win card shows the celebration bunny');
  assert.equal(await page.locator('#winBunny').getAttribute('aria-hidden'), 'true', 'win bunny is decorative');
  await page.screenshot({ path: join(SHOTS_DIR, 't018-win.png') });
  console.log(`ok 6 - scripted solve in ${path.length} arrow moves, win recap (${wantStars} stars, timeline, CTAs)`);

  // 6b. Campaign progress persisted on the win (T-012, spec/01 §Persistence):
  //     per-theme key, level 2 unlocked (linear unlock), best stars recorded.
  assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('bhq-progress-standard'))),
    { unlocked: 2, stars: { 1: wantStars } }, 'standard progress saved on the win');
  console.log('ok 6b - progress persisted: level 2 unlocked, stars recorded');

  // 7. Input locks after the win (keyboard — the overlay already blocks taps).
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ArrowLeft');
  assert.deepEqual(await t.state(), eng.solvedBoard(n), 'no moves after win');
  assert.equal(await t.moves(), movesSoFar + path.length, 'move counter frozen after win');
  console.log('ok 7 - input locked after win');

  // 7b. The next-level CTA starts level 2 directly (T-012).
  await page.click('#winNext');
  assert.equal(await page.locator('#win').isVisible(), false, 'next CTA closes the recap');
  assert.equal((await page.evaluate(() => window.bhqTest.config())).level, 2, 'next CTA starts level 2');
  assert.deepEqual(await t.state(), expectedLevel(2).cells, 'level 2 board is the seeded one');
  assert.equal(await page.locator('#tutorial').isVisible(), true, 'level 2 opens under its tutorial popup');
  console.log('ok 7b - next-level CTA advances to level 2');

  // 8. Reload: a cold load again (T-030): splash → menu → campaign. The select
  //    screens render the persisted progress (T-013). Chapter 1 (Dawn of Time)
  //    has a single level; winning it fills its ring (1/1) AND unlocks level 2,
  //    which is the FIRST level of chapter 2 (World) — so chapter 2 becomes
  //    reachable (T-072/DEC-097: chapters are small, one pool each). Node 1 is
  //    replayable with its stars; chapter 2's node 2 is the frontier, node 3
  //    still locked. Picking node 2 regenerates the identical seeded board.
  await page.reload();
  await page.evaluate(() => document.getElementById('splash').click());
  await page.waitForSelector('#menu', { state: 'visible' });
  await page.click('#rulesClose'); // startup rules auto-open on every start (T-032)
  await page.click('#menuCampaign');
  await page.waitForSelector('#chapters', { state: 'visible' });
  assert.equal(await page.locator('.chapter-card[data-chapter="1"] .ring-text').textContent(),
    '1/1', 'chapter 1 ring is full after its single level is won');
  assert.equal(await page.locator('.chapter-card[data-chapter="1"] .chapter-stars').textContent(),
    '★ ' + wantStars, 'chapter star total reflects the recorded rating');
  assert.equal(await page.locator('.chapter-card[data-chapter="2"]').isDisabled(), false,
    'chapter 2 reachable — its first level (2) is unlocked');
  assert.equal(await page.locator('.chapter-card[data-chapter="3"]').isDisabled(), true,
    'chapter 3 stays locked at unlocked=2');
  await page.click('.chapter-card[data-chapter="1"]');
  await page.waitForSelector('#levels', { state: 'visible' });
  assert.equal(await page.locator('.level-node').count(), 1, 'chapter 1 holds a single node');
  assert.equal(await page.locator('.level-node[data-level="1"]').isDisabled(), false, 'completed level replayable');
  assert.equal(await page.locator('.level-node[data-level="1"] .level-stars').textContent(),
    '★★★'.slice(0, wantStars) + '☆☆☆'.slice(0, 3 - wantStars), 'node 1 shows its best stars');
  await page.click('#levelsBack');
  await page.click('.chapter-card[data-chapter="2"]'); // World: levels 2 (frontier) + 3 (locked)
  await page.waitForSelector('#levels', { state: 'visible' });
  assert.equal(await page.locator('.level-node[data-level="2"]').isDisabled(), false, 'frontier level unlocked');
  assert.equal(await page.locator('.level-node[data-level="2"] .level-stars').textContent(), '',
    'no stars on an unplayed node');
  assert.equal(await page.locator('.level-node[data-level="3"]').isDisabled(), true, 'level 3 still locked');
  await page.click('.level-node[data-level="2"]');
  await ready();
  assert.equal((await page.evaluate(() => window.bhqTest.config())).level, 2,
    'the frontier node starts level 2');
  assert.deepEqual(await t.state(), expectedLevel(2).cells, 'reload regenerates the identical board');
  console.log('ok 8 - reload: select screens render persisted progress, deterministic board');

  // 8b. Per-theme isolation (T-012, spec/01: progress per theme!): Kids runs
  //     its own campaign — fresh at level 1, kids-pool cards only — and the
  //     Standard progress is untouched by it.
  //     L2's popup was shown at ok7b but never dismissed (the reload happened
  //     with it open), so it re-appears here on the re-entered L2 — this is its
  //     FIRST dismissal (T-071 records it seen from now on; ok9 checks it stays
  //     gone). Assert its content here since ok9 no longer re-reads it.
  assert.equal(await page.locator('#tutorial').isVisible(), true, 'L2 popup still up (never dismissed pre-reload)');
  assert.equal(await page.locator('#tutorialTitle').textContent(), EN['tutorial.2.title']);
  assert.equal(await page.locator('#tutorialBody').textContent(), EN['tutorial.2.body']);
  await page.click('#tutorialNext'); // dismiss L2 for good (T-071)
  await page.click('#homeBtn');      // 0 moves: straight to the menu
  await page.click('#chooseKids');    // Standard → Kids
  await page.click('#menuCampaign');
  await page.waitForSelector('#chapters', { state: 'visible' });
  assert.equal(await page.locator('.chapter-card[data-chapter="1"] .ring-text').textContent(),
    '0/1', 'kids chapter select renders the KIDS progress — fresh ring');
  assert.equal(await page.locator('.chapter-card[data-chapter="2"]').isDisabled(), true,
    'kids chapter 2 locked on fresh kids progress — the Standard unlock does not leak across themes');
  await page.click('.chapter-card[data-chapter="1"]');
  await page.waitForSelector('#levels', { state: 'visible' });
  await page.click('.level-node[data-level="1"]');
  await ready();
  const kidsCfg = await page.evaluate(() => window.bhqTest.config());
  assert.equal(kidsCfg.kids, true, 'kids theme generates kids configs');
  assert.equal(kidsCfg.level, 1, 'kids campaign starts fresh — progress is per theme');
  for (const id of await page.evaluate(() => window.bhqTest.ids())) {
    assert.ok(id.startsWith('kids-'), `kids board draws only kids-pool cards (got ${id})`);
  }
  assert.equal(await page.evaluate(() => localStorage.getItem('bhq-progress-kids')), null,
    'no kids win yet, so no kids progress entry');
  assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('bhq-progress-standard'))),
    { unlocked: 2, stars: { 1: wantStars } }, 'standard progress untouched by kids play');
  // T-071 theme-keying: kids L1's own tutorial shows even though standard L1
  // was dismissed at ok0 — the seen-set is keyed per theme (standard-slide-L1 ≠
  // kids-slide-L1), so a Kids child still gets Kids tutorials on a device an
  // adult already used.
  assert.equal(await page.locator('#tutorial').isVisible(), true,
    'kids L1 shows its own tutorial despite standard L1 already dismissed (theme-keyed, T-071)');
  await page.click('#tutorialNext'); // dismiss kids L1 popup
  await page.click('#homeBtn');
  await page.click('#chooseAdult');    // back to Standard for the rest of the run
  assert.equal(await page.evaluate(() => window.bhqTest.theme()), 'standard');
  console.log('ok 8b - kids campaign progress independent, standard progress intact');

  // 9. Tutorial popup persistence (T-010 sequence + T-071 stay-dismissed):
  //    a full page load (?level=…, = the mobile-relaunch case) is where a
  //    dismissed tip used to return. L2 was dismissed at ok8b, so re-arriving
  //    shows NO popup — the dismissal survives a fresh load. L3 is reached for
  //    the FIRST time here, so its mandatory "years disappear from level 4"
  //    popup DOES show (dismiss via Enter to cover the keyboard path). Years
  //    stay visible on every tutorial level regardless of the popup.
  for (const lvl of [2, 3]) {
    await page.goto(BUILT_URL + '?level=' + lvl);
    await ready();
    const firstVisit = lvl === 3; // L2 already dismissed above; L3 is new
    assert.equal(await page.locator('#tutorial').isVisible(), firstVisit,
      firstVisit ? `L${lvl} first visit shows tutorial popup ${lvl}`
        : `L${lvl} tip stays dismissed across a fresh load (T-071)`);
    assert.equal(await page.locator('#board .tile-year').count(), 8, `years visible on tutorial level ${lvl}`);
    if (firstVisit) {
      assert.equal(await page.locator('#tutorialTitle').textContent(), EN[`tutorial.${lvl}.title`]);
      assert.equal(await page.locator('#tutorialBody').textContent(), EN[`tutorial.${lvl}.body`]);
      await page.keyboard.press('Enter'); // L3: keyboard dismiss path
      assert.equal(await page.locator('#tutorial').isVisible(), false, `popup ${lvl} dismissed`);
      // …and it too stays gone on the next load (T-071, the mandatory L3 popup
      // is delivered once, then never nags again).
      await page.goto(BUILT_URL + '?level=' + lvl);
      await ready();
      assert.equal(await page.locator('#tutorial').isVisible(), false,
        `L${lvl} mandatory popup does not return after its one dismissal (T-071)`);
    }
  }
  console.log('ok 9 - tutorial popups stay dismissed across reloads (T-010 sequence + T-071)');

  // 10. Year-visibility flip at L4: no popup, no year cartouches, and the
  //     board is playable immediately.
  await page.goto(BUILT_URL + '?level=4');
  await ready();
  const config4 = await page.evaluate(() => window.bhqTest.config());
  assert.equal(config4.yearsVisible, false, 'level 4 hides the years');
  assert.equal(await page.locator('#tutorial').isVisible(), false, 'no tutorial popup from level 4');
  assert.equal(await page.locator('.tile-year').count(), 0, 'no year cartouches from level 4');
  const state4 = await t.state();
  const dir4 = ['up', 'down', 'left', 'right'].find((d) => eng.slideDir(state4, d));
  await page.keyboard.press({ up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight' }[dir4]);
  assert.deepEqual(await t.state(), eng.slideDir(state4, dir4).cells, 'L4 playable immediately (no popup)');
  console.log('ok 10 - years hidden from L4, board immediately playable');

  // 11. Time Duel (T-011, spec/01 §Assists, spec/05 §Time Duel modal): the
  //     light-bulb opens the modal; pairs are theme-pool cards that are never
  //     on the board, years hidden, gap ≥ the level's quizMinGap. A wrong
  //     answer resets the dots (Standard) and keeps the same pair for a retry.
  const duelPairIds = () => page.$$eval('.duel-card', (els) => els.map((b) => b.dataset.id));
  const earlierOf = (ids) => (YEAR_OF.get(ids[0]) < YEAR_OF.get(ids[1]) ? ids[0] : ids[1]);
  const laterOf = (ids) => (YEAR_OF.get(ids[0]) < YEAR_OF.get(ids[1]) ? ids[1] : ids[0]);
  const clickDuelCard = (id) => page.click(`.duel-card[data-id="${id}"]`);
  // After a correct (non-winning) answer the next pair holds ~300ms before it
  // swaps in (T-036, skipped under reduced motion); wait the beat out so we
  // read/click the NEW pair, not the still-shown old one.
  const settleSwap = () => page.waitForFunction(() => !window.bhqTest.duelSwapping());
  const dotsOn = () => page.locator('#duelDots .dot.on').count();

  assert.equal(await page.locator('#helpBtn').getAttribute('aria-label'), EN['hud.help']);
  await page.click('#helpBtn');
  assert.equal(await page.locator('#duel').isVisible(), true, 'light-bulb opens the Time Duel');
  assert.equal(await page.locator('#duelTitle').textContent(), EN['duel.title']);
  assert.equal(await page.locator('#duelPrompt').textContent(), EN['duel.question']);
  assert.equal(await page.locator('#duelQuit').getAttribute('aria-label'), EN['duel.quit']);
  assert.equal(await page.locator('#duelDots .dot').count(), config4.help.required,
    'one progress dot per required correct answer');
  assert.equal(await dotsOn(), 0, 'no progress yet');
  assert.equal(await page.locator('#duel .tile-year').count(), 0, 'NEVER a year inside the modal');

  const boardIds = new Set(await page.evaluate(() => window.bhqTest.ids()));
  let pair = await duelPairIds();
  assert.equal(pair.length, 2, 'two duel cards');
  for (const id of pair) {
    assert.ok(YEAR_OF.has(id), `duel card ${id} comes from the catalog`);
    assert.ok(!boardIds.has(id), `duel card ${id} must not be on the board`);
    assert.ok(!id.startsWith('kids-'), 'Standard theme never shows kids-pool cards');
  }
  assert.ok(Math.abs(YEAR_OF.get(pair[0]) - YEAR_OF.get(pair[1])) >= config4.help.quizMinGap,
    'pair year gap honors the level quizMinGap');

  await clickDuelCard(earlierOf(pair));
  // The hold is set synchronously as the click handler fires (cleared 300ms
  // later), so it reads true here with motion on — positively proving the beat
  // engages, not just that it eventually settles (T-036).
  assert.equal(await page.evaluate(() => window.bhqTest.duelSwapping()), true,
    'correct answer holds the next pair before swapping (T-036)');
  assert.equal(await dotsOn(), 1, 'correct answer fills a dot');
  await settleSwap();
  pair = await duelPairIds();
  await clickDuelCard(laterOf(pair));
  assert.equal(await dotsOn(), 0, 'wrong answer resets the dots (Standard)');
  assert.equal(await page.locator('#duelMsg').textContent(), EN['duel.wrong']);
  assert.deepEqual(await duelPairIds(), pair, 'the same pair stays for the retry');
  console.log('ok 11 - Time Duel modal: pool rules, gap rule, wrong-answer reset');

  // 11b. Side balance (T-087): across ≥20 seeded duel questions the correct
  //      (earlier-year) card must appear on BOTH slots — the pre-fix scan-order
  //      return parked it on the right ~68% of the time, so you could win
  //      without reading. duelPairIds() is [left, right] in DOM order; the seed
  //      is pinned (level-4 config + the per-open duelsStarted counter), so the
  //      split is deterministic (10 left / 10 right here). We answer only
  //      `required-1` corrects per open (never winning, so no reveal beat),
  //      then quit and reopen for a fresh seeded pair stream.
  {
    await page.click('#duelQuit'); // leave the step-11 duel for a clean slate
    await page.waitForSelector('#duel', { state: 'hidden' });
    const perOpen = config4.help.required - 1;
    let left = 0, right = 0, samples = 0;
    while (samples < 20) {
      await page.click('#helpBtn');
      await page.waitForSelector('#duel', { state: 'visible' });
      for (let q = 0; q < perOpen && samples < 20; q++) {
        const ids = await duelPairIds();
        const earlier = earlierOf(ids);
        if (ids[0] === earlier) left++; else right++;
        samples++;
        await clickDuelCard(earlier);
        await settleSwap();
      }
      await page.click('#duelQuit');
      await page.waitForSelector('#duel', { state: 'hidden' });
    }
    assert.equal(left + right, 20);
    assert.ok(left >= 4 && right >= 4,
      `T-087: correct card must mix across sides, not a fixed slot (left ${left}, right ${right} of 20)`);
    assert.equal(await page.evaluate(() => window.bhqTest.helps()), 0,
      'quitting every duel earns no help — reward count untouched by the balance sweep');
    console.log(`ok 11b - Time Duel correct answer mixes across sides (left ${left}, right ${right})`);
    // Re-open a fresh duel (progress 0) so step 12 finds the modal open, as it
    // did before this balance sweep was inserted.
    await page.click('#helpBtn');
    await page.waitForSelector('#duel', { state: 'visible' });
  }

  // 12. Win the duel: 5 corrects in a row → the modal closes and the board's
  //     year cartouches show for 5 seconds, then disappear (spec/01 reward).
  for (let i = 0; i < config4.help.required; i++) {
    await clickDuelCard(earlierOf(await duelPairIds()));
    await settleSwap(); // resolves instantly on the winning tap (no swap hold)
  }
  assert.equal(await page.locator('#duelMsg').textContent(), EN['duel.reward']);
  await page.waitForSelector('#duel', { state: 'hidden' });
  assert.equal(await page.evaluate(() => window.bhqTest.helps()), 1, 'one help used');
  assert.equal(await page.locator('.tile-year').count(), config4.cards, 'reveal shows a year on every card');
  await page.waitForFunction(() => document.querySelectorAll('.tile-year').length === 0,
    null, { timeout: config4.help.revealMs + 4000 });
  console.log('ok 12 - duel won: 5-second year reveal granted and withdrawn');

  // 13. Quit any time: ✕ (and Escape) close the modal with no penalty and no
  //     reward — helps stay counted at 1, no new reveal.
  await page.click('#helpBtn');
  assert.equal(await page.locator('#duel').isVisible(), true);
  await clickDuelCard(earlierOf(await duelPairIds()));
  assert.equal(await dotsOn(), 1);
  await page.click('#duelQuit');
  assert.equal(await page.locator('#duel').isVisible(), false, 'quit closes the modal');
  assert.equal(await page.evaluate(() => window.bhqTest.helps()), 1, 'quitting earns nothing');
  assert.equal(await page.locator('.tile-year').count(), 0, 'quitting reveals nothing');
  await page.click('#helpBtn');
  assert.equal(await page.locator('#duel').isVisible(), true);
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('#duel').isVisible(), false, 'Escape quits too');
  const stateAfterDuels = await t.state();
  await page.keyboard.press({ up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight' }[
    ['up', 'down', 'left', 'right'].find((d) => eng.slideDir(stateAfterDuels, d))]);
  assert.notDeepEqual(await t.state(), stateAfterDuels, 'board playable again after quitting');
  console.log('ok 13 - duel quit paths (✕ and Escape): no penalty, no reward');

  // 14. Rules overlay (T-029, spec/05 game screen): the book icon opens the
  //     dict copy; ✕ and Escape close it; board input is blocked while open.
  const KEY_OF = { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight' };
  assert.equal(await page.locator('#rulesBtn').getAttribute('aria-label'), EN['hud.rules']);
  await page.click('#rulesBtn');
  assert.equal(await page.locator('#rules').isVisible(), true, 'book icon opens the rules overlay');
  assert.equal(await page.locator('#rulesTitle').textContent(), EN['rules.title']);
  assert.equal(await page.locator('#rulesBody').textContent(), EN['rules.body']);
  assert.equal(await page.locator('#rulesClose').getAttribute('aria-label'), EN['ui.close']);
  const stateAtRules = await t.state();
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ArrowLeft');
  assert.deepEqual(await t.state(), stateAtRules, 'no board moves behind the rules overlay');
  await page.click('#rulesClose');
  assert.equal(await page.locator('#rules').isVisible(), false, 'the ✕ closes the rules');
  await page.click('#rulesBtn');
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('#rules').isVisible(), false, 'Escape closes the rules');
  console.log('ok 14 - rules overlay: dict copy, ✕/Escape close, input blocked');

  // 15. Restart (T-029): the circular-arrow icon asks first (always — spec/05);
  //     cancel keeps everything; confirm rebuilds the same seeded board with
  //     moves and help usage back at 0.
  assert.equal(await page.locator('#restartBtn').getAttribute('aria-label'), EN['hud.restart']);
  const stateBeforeRestart = await t.state();
  const movesBeforeRestart = await t.moves();
  assert.ok(movesBeforeRestart > 0, 'mid-level before the restart checks');
  await page.click('#restartBtn');
  assert.equal(await page.locator('#confirm').isVisible(), true, 'restart always confirms');
  assert.equal(await page.locator('#confirmMsg').textContent(), EN['restart.confirm']);
  assert.equal(await page.locator('#confirmYes').getAttribute('aria-label'), EN['confirm.yes']);
  assert.equal(await page.locator('#confirmNo').getAttribute('aria-label'), EN['confirm.no']);
  await page.click('#confirmNo');
  assert.equal(await page.locator('#confirm').isVisible(), false, 'the ✕ cancels');
  assert.deepEqual(await t.state(), stateBeforeRestart, 'cancel keeps the board');
  assert.equal(await t.moves(), movesBeforeRestart, 'cancel keeps the move counter');
  await page.click('#restartBtn');
  await page.click('#confirmYes');
  assert.deepEqual(await t.state(), expectedLevel(4).cells, 'restart = same board, same seed');
  assert.equal(await t.moves(), 0, 'restart resets the move counter');
  assert.equal(await page.evaluate(() => window.bhqTest.helps()), 0, 'restart resets help usage');
  console.log('ok 15 - restart: confirm dialog, cancel path, same seeded board, counters reset');

  // 16. Home (T-029/T-030): with 0 moves it goes straight to the menu;
  //     mid-level it confirms first (spec/05 "if mid-level"); the Continue
  //     mode card shows only while a game is in progress and resumes the
  //     level untouched.
  assert.equal(await page.locator('#homeBtn').getAttribute('aria-label'), EN['hud.home']);
  await page.click('#homeBtn');
  assert.equal(await page.locator('#confirm').isVisible(), false, 'no confirm with no progress to lose');
  assert.equal(await page.locator('#menu').isVisible(), true, 'home goes to the menu');
  assert.equal(await page.locator('#menuContinue').isVisible(), true, 'Continue card shows with a game in progress');
  assert.equal(await page.locator('#menuContinue .card-title').textContent(), EN['menu.continue']);
  await page.click('#menuContinue');
  assert.equal(await page.locator('#menu').isVisible(), false, 'continue resumes the game');
  const stateBeforeHome = await t.state();
  const dirHome = ['up', 'down', 'left', 'right'].find((d) => eng.slideDir(stateBeforeHome, d));
  await page.keyboard.press(KEY_OF[dirHome]);
  const stateMidLevel = await t.state();
  await page.click('#homeBtn');
  assert.equal(await page.locator('#confirm').isVisible(), true, 'mid-level home asks first');
  assert.equal(await page.locator('#confirmMsg').textContent(), EN['home.confirm']);
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('#confirm').isVisible(), false, 'Escape cancels the confirm');
  assert.deepEqual(await t.state(), stateMidLevel, 'cancelled home changes nothing');
  await page.click('#homeBtn');
  await page.click('#confirmYes');
  assert.equal(await page.locator('#menu').isVisible(), true, 'confirmed home reaches the menu');
  const movesAtMenu = await t.moves();
  await page.click('#menuContinue');
  assert.deepEqual(await t.state(), stateMidLevel, 'continue keeps the board state');
  assert.equal(await t.moves(), movesAtMenu, 'continue keeps the move counter');
  console.log('ok 16 - home: no-confirm at 0 moves, mid-level confirm, menu stub round-trip');

  // 17. Win flow on a HIDDEN-year level (T-012, spec/01 §Win sequence): the
  //     win reveal flips every year cartouche visible the moment the last tile
  //     lands, the recap follows after the beat, stars honor par/helps, the
  //     progress store accumulates across levels, and the next-level CTA
  //     advances mid-campaign. (Level 4: helps were reset to 0 by section 15's
  //     restart; section 16 left one move on the counter.)
  // Scoped to #board: the (hidden) recap overlay keeps its own .tile-year
  // spans in the DOM from any earlier win.
  assert.equal(await page.locator('#board .tile-year').count(), 0, 'years hidden before the win (level 4)');
  const path4 = solve(await t.state());
  let solve4State = await t.state();
  for (const cell of path4) {
    await page.keyboard.press(ARROW[stepToDir(eng, solve4State, cell)]);
    solve4State = eng.slideTap(solve4State, cell).cells;
  }
  assert.equal(await t.solved(), true, 'level 4 solved');
  assert.equal(await page.locator('#board .tile-year').count(), config4.cards, 'win reveal: a year on every card');
  // During the reveal beat the HUD must already be inert — a pending showWin()
  // must never fire behind a menu or confirm dialog opened in the gap.
  await page.click('#homeBtn');
  assert.equal(await page.locator('#menu').isVisible(), false, 'Home is inert during the reveal beat');
  await page.click('#restartBtn');
  assert.equal(await page.locator('#confirm').isVisible(), false, 'Restart is inert during the reveal beat');
  await page.waitForSelector('#win', { state: 'visible' });
  const moves4 = await t.moves();
  const stars4 = eng.starsFor(moves4, expectedLevel(4).config.shuffle.steps, 0);
  assert.equal(await page.evaluate(() => window.bhqTest.stars()), stars4, 'level 4 stars match starsFor');
  assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('bhq-progress-standard'))),
    { unlocked: 5, stars: { 1: wantStars, 4: stars4 } }, 'progress accumulates: level 5 unlocked, both ratings kept');
  await page.click('#winNext');
  assert.equal((await page.evaluate(() => window.bhqTest.config())).level, 5, 'next CTA starts level 5');
  assert.equal(await page.locator('#win').isVisible(), false, 'recap closed on the new level');
  assert.equal(await page.locator('#board .tile-year').count(), 0, 'fresh level: years hidden again');
  console.log('ok 17 - hidden-year win: reveal, recap after the beat, progress accrual, next CTA');

  // 18. Daily puzzle (T-014, spec/04): the live menu card enters the
  //     date-seeded board — standard 4×4 mixed-pool, kids 3×3 kids-pool
  //     sharing the date seed; page state == Node regeneration both ways.
  //     Solving the (3×3, IDA*-friendly) kids daily logs the date record,
  //     shows streak + copy-share on the win overlay instead of a next-level
  //     CTA, never touches campaign progress, and flips the menu card to
  //     "solved today"; re-entry replays the identical board.
  await page.click('#homeBtn'); // level 5, 0 moves: straight to the menu
  assert.equal(await page.locator('#menu').isVisible(), true);
  assert.equal(await page.locator('#menuDaily').isDisabled(), false, 'Daily card is live');
  assert.equal(await page.locator('#menuDaily .card-desc').textContent(), EN['menu.daily.desc'],
    'nothing solved today yet');
  // The page's own local date — the daily key for everything below.
  const today = await page.evaluate(() => {
    const d = new Date();
    return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) +
      '-' + ('0' + d.getDate()).slice(-2);
  });
  await page.click('#menuDaily');
  const dailyCfg = await page.evaluate(() => window.bhqTest.config());
  assert.equal(dailyCfg.daily, true, 'daily config flagged');
  assert.equal(dailyCfg.date, today, 'daily uses the device-local date (spec/04)');
  assert.equal(dailyCfg.grid, 4, 'standard daily is 4×4');
  assert.equal(await page.locator('#levelLabel').textContent(),
    EN['menu.daily'] + ' · ' + today, 'HUD labels the daily by mode + date');
  assert.equal(await page.locator('#board .tile-year').count(), 0, 'daily years are hidden');
  const expDaily = expectedDaily(today, false);
  assert.deepEqual(await t.state(), expDaily.cells,
    'standard daily board == Node regeneration (date+locale seed)');
  await page.click('#homeBtn'); // 0 moves: no confirm
  await page.click('#chooseKids'); // → kids
  await page.click('#menuDaily');
  const kidsDailyCfg = await page.evaluate(() => window.bhqTest.config());
  assert.equal(kidsDailyCfg.grid, 3, 'kids daily is 3×3');
  assert.equal(kidsDailyCfg.kids, true);
  assert.equal(kidsDailyCfg.seed, dailyCfg.seed, 'kids daily shares the date seed (spec/04)');
  for (const id of await page.evaluate(() => window.bhqTest.ids())) {
    assert.ok(id.startsWith('kids-'), `kids daily card ${id} is from the kids pool`);
  }
  const expKidsDaily = expectedDaily(today, true);
  assert.deepEqual(await t.state(), expKidsDaily.cells, 'kids daily board is the seeded one');
  const kidsProgressBefore = await page.evaluate(() => localStorage.getItem('bhq-progress-kids'));
  const dailyPath = solve(await t.state());
  let dailyState = await t.state();
  for (const cell of dailyPath) {
    await page.keyboard.press(ARROW[stepToDir(eng, dailyState, cell)]);
    dailyState = eng.slideTap(dailyState, cell).cells;
  }
  assert.equal(await t.solved(), true, 'kids daily solved');
  await page.waitForSelector('#win', { state: 'visible' });
  assert.equal(await page.locator('#winNext').isVisible(), false, 'no next-level CTA on a daily');
  assert.equal(await page.locator('#winShare').isVisible(), true, 'copy-share CTA instead');
  assert.equal(await page.locator('#winShare').getAttribute('aria-label'), EN['daily.share']);
  assert.equal(await page.locator('#winStreak').textContent(),
    EN['daily.streak.one'].replace('{n}', '1'),
    'first daily win: streak of 1 uses the singular form (T-035)');
  const dailyMoves = await t.moves();
  const dailyStars = await page.evaluate(() => window.bhqTest.stars());
  assert.deepEqual(
    await page.evaluate((d) => JSON.parse(localStorage.getItem('bhq-daily-' + d)), today),
    { moves: dailyMoves, stars: dailyStars }, 'completion logged per date (spec/04)');
  assert.equal(await page.evaluate(() => localStorage.getItem('bhq-progress-kids')),
    kidsProgressBefore, 'a daily win never advances campaign progress (spec/04)');
  // Share: clipboard write lands "Copied!", a denied clipboard surfaces the
  // share string itself for a manual copy — both are green here because the
  // headless context's clipboard permission is environment-dependent.
  const shareText = EN['daily.share.text'].replace('{date}', today)
    .replace('{moves}', String(dailyMoves)).replace('{stars}', '★★★'.slice(0, dailyStars));
  await page.click('#winShare');
  await page.waitForFunction(() => document.getElementById('winShareMsg').textContent.length > 0);
  const shareMsg = await page.locator('#winShareMsg').textContent();
  assert.ok(shareMsg === EN['daily.copied'] || shareMsg === shareText,
    `share feedback is the copy confirmation or the string itself, got "${shareMsg}"`);
  await page.click('#winMenu');
  assert.equal(await page.locator('#menuDaily .card-desc').textContent(),
    EN['daily.solved'] + ' · ' + EN['daily.streak.one'].replace('{n}', '1'),
    'menu card shows today solved + streak (spec/04 mode select)');
  await page.click('#menuDaily'); // replay is allowed; the record just rewrites
  assert.deepEqual(await t.state(), expKidsDaily.cells, 're-entry replays the identical dated board');
  await page.click('#homeBtn');
  await page.click('#chooseAdult'); // back to standard for any later sections
  console.log('ok 18 - daily: dated seeds page==Node, kids 3×3 solve, streak, share, replay');

  // 19. Free play (T-015, spec/04 §Free play): the menu card opens the setup
  //     screen; chips pick grid/category/difficulty (theme-scoped lists);
  //     Start enters a seeded random board; the win overlay shows moves vs
  //     par and the replay code INSTEAD of stars; campaign progress is
  //     untouched; and entering the code — lowercase, decoding is forgiving —
  //     rebuilds the exact same board (the T-015 acceptance).
  assert.equal(await page.locator('#menu').isVisible(), true, 'back on the menu after section 18');
  assert.equal(await page.locator('#menuFreeplay').isDisabled(), false, 'Free play card is live (T-015)');
  assert.equal(await page.locator('#menuFreeplay .card-desc').textContent(), EN['menu.freeplay.desc']);
  await page.click('#menuFreeplay');
  await page.waitForSelector('#freeplay', { state: 'visible' });
  assert.equal(await page.locator('#freeplayTitle').textContent(), EN['menu.freeplay']);
  assert.deepEqual(await page.$$eval('#freeGrid .free-chip', (els) => els.map((e) => e.textContent)),
    ['3×3', '4×4', '5×5', '6×6'], 'standard grid chips');
  assert.deepEqual(await page.$$eval('#freeCategory .free-chip', (els) => els.map((e) => e.dataset.value)),
    ['mixed', 'world', 'science', 'art', 'national'], 'standard category chips: mixed + the four pools');
  assert.equal(await page.locator('#freeCategory .free-chip[data-value="world"]').textContent(),
    EN['category.world'], 'chips carry dict labels');
  assert.deepEqual(await page.$$eval('#freeDifficulty .free-chip', (els) => els.map((e) => e.dataset.value)),
    ['easy', 'medium', 'hard']);
  assert.equal(await page.locator('#freeGrid .free-chip[aria-pressed="true"]').getAttribute('data-value'),
    '4', 'defaults to 4×4');
  // Kids theme: exactly the kids pool, grids capped at 4×4 (spec/05).
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('#menu').isVisible(), true, 'Escape returns to the menu');
  await page.click('#chooseKids'); // → kids
  await page.click('#menuFreeplay');
  assert.deepEqual(await page.$$eval('#freeCategory .free-chip', (els) => els.map((e) => e.dataset.value)),
    ['kids'], 'kids theme has exactly its own pool (isolation invariant)');
  assert.deepEqual(await page.$$eval('#freeGrid .free-chip', (els) => els.map((e) => e.textContent)),
    ['3×3', '4×4'], 'kids grids cap at 4×4 (spec/05)');
  // T-079: free play exposes independent Theme + game-type pickers (defaulting
  // to the current menu selection — kids here), and every slide-puzzle label
  // carries the localised "(challenging)" suffix.
  assert.deepEqual(await page.$$eval('#freeTheme .free-chip', (els) => els.map((e) => e.dataset.value)),
    ['adult', 'kids'], 'free play has an independent Adult/Kids theme picker');
  assert.equal(await page.locator('#freeTheme .free-chip[aria-pressed="true"]').getAttribute('data-value'),
    'kids', 'the theme picker defaults to the current menu selection');
  assert.deepEqual(await page.$$eval('#freeType .free-chip', (els) => els.map((e) => e.dataset.value)),
    ['slide', 'linear'], 'free play has an independent slide/linear game-type picker');
  assert.equal(await page.locator('#freeType .free-chip[data-value="slide"]').textContent(),
    EN['menu.slide'], 'the free-play slide chip carries the (challenging)-suffixed label');
  assert.match(EN['menu.slide'], /\(/, 'menu.slide gained a parenthetical "(challenging)" suffix (T-079)');
  assert.equal(await page.locator('#freeType .free-chip[data-value="linear"]').textContent(), EN['menu.linear']);
  assert.equal(await page.locator('#chooseSlideLabel').textContent(), EN['menu.slide'],
    'the campaign-type menu slide label carries the same suffix');
  await page.click('#freeplayBack');
  await page.click('#chooseAdult'); // back to standard
  await page.click('#menuFreeplay');
  // Pick a 3×3 easy world board (IDA*-friendly) and start it.
  await page.click('#freeGrid .free-chip[data-value="3"]');
  assert.equal(await page.locator('#freeGrid .free-chip[data-value="3"]').getAttribute('aria-pressed'),
    'true', 'chip pick sticks');
  await page.click('#freeCategory .free-chip[data-value="world"]');
  await page.click('#freeDifficulty .free-chip[data-value="easy"]');
  const progressBeforeFree = await page.evaluate(() => localStorage.getItem('bhq-progress-standard'));
  await page.click('#freeStart');
  await ready();
  const freeCfg = await page.evaluate(() => window.bhqTest.config());
  assert.equal(freeCfg.free, true, 'free config flagged');
  assert.equal(freeCfg.grid, 3);
  assert.equal(freeCfg.category, 'world');
  assert.equal(freeCfg.difficulty, 'easy');
  assert.equal(freeCfg.tier, 'T1', 'easy maps to T1 (spec/04)');
  assert.equal(freeCfg.shuffle.steps, 36, 'easy maps to k=4: 4·3² steps');
  assert.equal(freeCfg.locale, 'en', 'the config pins the active locale');
  assert.equal(await page.locator('#levelLabel').textContent(),
    EN['menu.freeplay'] + ' · 3×3', 'HUD labels free play by mode + grid');
  assert.equal(await page.locator('#board .tile-year').count(), 0, 'free play hides the years');
  const freeIds = await page.evaluate(() => window.bhqTest.ids());
  for (const id of freeIds) {
    assert.ok(id.startsWith('world-'), `single-category board draws only that pool (got ${id})`);
  }
  // Solve it: the win overlay carries moves vs par + the replay code, no stars,
  // no next-level CTA, and nothing lands in campaign progress (spec/04).
  const freeState = await t.state();
  const freePath = solve(freeState);
  let freeSolveState = freeState.slice();
  for (const cell of freePath) {
    await page.keyboard.press(ARROW[stepToDir(eng, freeSolveState, cell)]);
    freeSolveState = eng.slideTap(freeSolveState, cell).cells;
  }
  assert.equal(await t.solved(), true, 'free board solved');
  await page.waitForSelector('#win', { state: 'visible' });
  assert.equal(await page.locator('#winStars').isVisible(), false, 'no stars on a free-play win (spec/04)');
  // T-037 (B-005): no stale star markup may linger in the hidden element —
  // earlier starred wins this session (the level-4 campaign win and the kids
  // daily win) set ★★★ + aria-label on the shared #winStars element.
  assert.equal(await page.locator('#winStars').textContent(), '',
    '#winStars textContent cleared on a non-campaign win (T-037)');
  assert.equal(await page.locator('#winStars').getAttribute('aria-label'), null,
    '#winStars aria-label cleared on a non-campaign win (T-037)');
  assert.equal(await page.evaluate(() => window.bhqTest.stars()), null, 'stars are not recorded');
  const freeMoves = await t.moves();
  assert.equal(await page.locator('#winMoves').textContent(),
    `${EN['game.moves']}: ${freeMoves} · ${EN['game.par']}: ${freeCfg.shuffle.steps}`,
    'win shows moves vs par (spec/04)');
  assert.equal(await page.locator('#winNext').isVisible(), false, 'no next-level CTA in free play');
  assert.equal(await page.locator('#winShare').isVisible(), false, 'no daily share button either');
  const codeLine = await page.locator('#winCode').textContent();
  assert.ok(codeLine.startsWith(EN['freeplay.seed'] + ': '), `replay code line is labeled (got "${codeLine}")`);
  const freeCode = codeLine.slice(EN['freeplay.seed'].length + 2);
  assert.equal(freeCode, eng.encodeFreeCode(freeCfg), 'the shown code is the engine encoding of the config');
  assert.equal(await page.evaluate(() => localStorage.getItem('bhq-progress-standard')), progressBeforeFree,
    'free play never affects campaign progress (spec/04)');
  // Replay from the code: an invalid code lands the polite message and stays
  // on the picker; the real code (lowercased) rebuilds the exact board.
  await page.click('#winMenu');
  await page.click('#menuFreeplay');
  await page.fill('#freeCode', 'not a code');
  await page.click('#freeCodePlay');
  assert.equal(await page.locator('#freeplay').isVisible(), true, 'invalid code stays on the picker');
  assert.equal(await page.locator('#freeCodeMsg').textContent(), EN['freeplay.seed.invalid']);
  await page.fill('#freeCode', freeCode.toLowerCase());
  await page.keyboard.press('Enter'); // the field submits on Enter too
  await ready();
  const replayCfg = await page.evaluate(() => window.bhqTest.config());
  assert.equal(replayCfg.seed, freeCfg.seed, 'replay reuses the encoded seed');
  assert.equal(replayCfg.difficulty, 'easy', 'replay reuses the encoded difficulty');
  assert.deepEqual(await page.evaluate(() => window.bhqTest.ids()), freeIds, 'replay deals the same cards');
  assert.deepEqual(await t.state(), freeState, 'replay rebuilds the exact board from its code');
  // Restart inside the replay keeps the same board ("same board, same seed").
  const dirFree = ['up', 'down', 'left', 'right'].find((d) => eng.slideDir(freeState, d));
  await page.keyboard.press(KEY_OF[dirFree]);
  await page.click('#restartBtn');
  await page.click('#confirmYes');
  assert.deepEqual(await t.state(), freeState, 'free-play restart = same board, same seed');
  console.log('ok 19 - free play: theme-scoped pickers, par win + replay code, code round-trip');

  // 20. Time Duel pool follows the PINNED config locale, not the active UI globe
  //     (T-034 / B-004). A replay code carries its own locale; played under a
  //     different UI locale the duel must still draw its pairs from the code's
  //     national pool — the same pool the board was built from. Before the fix
  //     the duel used the active UI `locale`, so a cross-locale replay drew
  //     pairs from the wrong national pool.
  await page.click('#homeBtn'); // the replay sits at 0 moves after its restart → straight to the menu
  await page.waitForSelector('#menu', { state: 'visible' });
  // Park the UI globe on en so it differs from the da-pinned code below (the
  // globe cycles en→de→da→en).
  for (let i = 0; i < 3 && (await page.evaluate(() => window.bhqTest.locale())) !== 'en'; i++) {
    await page.click('#menuLocale');
  }
  assert.equal(await page.evaluate(() => window.bhqTest.locale()), 'en',
    'UI globe parked on en for the cross-locale duel test');

  // A free code pinned to da (≠ the en UI). Engine-side expectation: the duel
  // pair stream computed from the PINNED-locale pool (what the fix must do) vs
  // the active-UI pool (the pre-fix bug) — they must diverge, or the test is
  // vacuous. The pinned stream must surface da's national pool and never any
  // other locale's national cards.
  const daDuelCfg = eng.genFreeLevel({ grid: 4, category: 'mixed', difficulty: 'medium', locale: 'da', seed: 0x2222 });
  const daDuelCode = eng.encodeFreeCode(daDuelCfg);
  const duelSeqFor = (poolLocale, n) => {
    const { pool, avoidIds } = eng.levelPool(daDuelCfg, CATALOG.byCategory, daDuelCfg.locale);
    const rng = eng.createRng(daDuelCfg.seed);
    const sample = eng.sampleEvents(pool, daDuelCfg.cards, rng, { ...daDuelCfg.sample, avoidIds });
    const boardIds = sample.events.map((e) => e.id);
    const seed = eng.hashSeed('bhq-duel:' + daDuelCfg.seed + ':0'); // duelsStarted resets to 0 per game
    const duel = eng.createTimeDuel(eng.themePool(CATALOG.byCategory, poolLocale, daDuelCfg.kids),
      boardIds, daDuelCfg.help, seed);
    const out = [];
    for (let k = 0; k < n; k++) {
      const p = duel.pair();
      out.push(p.map((e) => e.id));
      const [a, b] = p;
      duel.answer(a.year < b.year ? a.id : b.id);
    }
    return out;
  };
  const pinnedSeq = duelSeqFor('da', 3); // correct: follows config.locale
  const uiSeq = duelSeqFor('en', 3);     // the pre-fix behavior: follows the UI globe
  assert.notDeepEqual(pinnedSeq, uiSeq, 'da/en duel pools must diverge or the test proves nothing');
  // The da-pinned duel pool IS the da mixed pool: it must contain da's national
  // cards and never another locale's. Assert the pool's COMPOSITION rather than
  // which cards a given seed happens to surface in the first few pairs — that keeps
  // this robust as the catalog grows (T-043 woman-led additions; later the nature
  // category) instead of breaking on every content change.
  const daDuelPool = eng.themePool(CATALOG.byCategory, 'da', daDuelCfg.kids);
  assert.ok(daDuelPool.some((e) => /^national-da-/.test(e.id)),
    'the pinned-locale (da) duel pool includes its own national pool');
  assert.ok(!daDuelPool.some((e) => /^national-(?!da-)/.test(e.id)),
    'no wrong-locale national card in the pinned (da) duel pool');
  assert.ok(!pinnedSeq.flat().some((id) => /^national-(?!da-)/.test(id)),
    'no wrong-locale national card surfaced in the pinned duel stream');

  await page.click('#menuFreeplay');
  await page.waitForSelector('#freeplay', { state: 'visible' });
  await page.fill('#freeCode', daDuelCode.toLowerCase());
  await page.keyboard.press('Enter');
  await ready();
  assert.equal((await page.evaluate(() => window.bhqTest.config())).locale, 'da', 'replay pins the code locale');
  assert.equal(await page.evaluate(() => window.bhqTest.locale()), 'en', 'while the UI globe stays on en');

  // Walk the first three duel pairs; each must match the PINNED-locale stream.
  await page.click('#helpBtn');
  assert.equal(await page.locator('#duel').isVisible(), true, 'light-bulb opens the duel');
  for (let k = 0; k < 3; k++) {
    assert.deepEqual(await duelPairIds(), pinnedSeq[k],
      `duel pair ${k} follows the pinned config locale, not the UI globe (T-034)`);
    if (k < 2) { // advance without winning
      await clickDuelCard(earlierOf(await duelPairIds()));
      await settleSwap();
    }
  }
  await page.click('#duelQuit');
  console.log('ok 20 - Time Duel pool follows the pinned config locale (T-034/B-004)');

  // 21. Reduced motion skips the correct-answer pair-swap hold (T-036): under
  //     the OS preference a correct answer advances synchronously — no
  //     duelSwapping beat — so the next pair is in place immediately. (The
  //     motion-on hold is what every settleSwap above waits out.)
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.click('#helpBtn');
  await page.waitForSelector('#duel', { state: 'visible' });
  await clickDuelCard(earlierOf(await duelPairIds()));
  assert.equal(await page.evaluate(() => window.bhqTest.duelSwapping()), false,
    'reduced motion: no swap hold — the pair swaps in synchronously (T-036)');
  assert.equal(await dotsOn(), 1, 'reduced-motion correct answer still scores the dot');
  await page.click('#duelQuit');
  await page.emulateMedia({ reducedMotion: null });
  console.log('ok 21 - reduced motion skips the duel pair-swap hold (T-036)');

  // 22. Reset-progress (Start-over) is PER-MODE (T-074, spec/01 §Persistence): it
  //     clears ONLY the currently-selected (theme × game-type) campaign save. A
  //     reset from Adult/Slide must leave the Kids campaign, the linear campaign,
  //     the cross-mode daily log, AND every UI preference (locale/theme/settings,
  //     incl. the startup-rules opt-out) untouched (T-041/B-008, DEC-036/DEC-099).
  //     This long session built up bhq-progress-standard (a campaign win) and a
  //     bhq-daily-<date> (a daily win); we seed the two OTHER campaign modes so
  //     their survival is a real assertion, not a vacuous one.
  await page.click('#homeBtn'); // the duel-only replay sits at 0 board moves → straight to the menu
  await page.waitForSelector('#menu', { state: 'visible' });
  const lsSnapshot = () => page.evaluate(() => {
    const o = {};
    for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); o[k] = localStorage.getItem(k); }
    return o;
  });
  // Force the selected mode to Adult/Slide, then seed the foreign modes' saves.
  await page.click('#chooseAdult');
  await page.click('#chooseSlide');
  await page.evaluate(() => {
    localStorage.setItem('bhq-progress-kids', '{"unlocked":3,"stars":{}}');
    localStorage.setItem('bhq-progress-standard-linear', '{"unlocked":2,"stars":{}}');
  });
  const lsBefore = await lsSnapshot();
  const foreignKeys = ['bhq-progress-kids', 'bhq-progress-standard-linear'];
  const survivorsBefore = Object.fromEntries(
    Object.entries(lsBefore).filter(([k]) => k !== 'bhq-progress-standard'));
  assert.equal(lsBefore['bhq-progress-standard'] !== undefined, true,
    'precondition: the selected mode (Adult/Slide) has a bhq-progress-standard save to reset');
  assert.ok(Object.keys(lsBefore).some((k) => k.indexOf('bhq-daily') === 0),
    'precondition: a bhq-daily* key exists before reset (else its survival is vacuous)');
  for (const k of foreignKeys) {
    assert.ok(lsBefore[k] !== undefined, `precondition: foreign mode ${k} is seeded before reset`);
  }

  await page.click('#menuSettings');
  await page.waitForSelector('#settings', { state: 'visible' });
  await page.click('#resetProgress');
  await page.waitForSelector('#confirm', { state: 'visible' });
  assert.equal(await page.locator('#confirmMsg').textContent(), EN['settings.reset.confirm'],
    'reset asks for confirmation first (no silent wipe)');
  await page.click('#confirmYes');
  await page.waitForSelector('#menu', { state: 'visible' }); // reset returns to the menu

  const lsAfter = await lsSnapshot();
  assert.equal(lsAfter['bhq-progress-standard'], undefined,
    'reset-progress clears the SELECTED mode (Adult/Slide) campaign save');
  for (const k of foreignKeys) {
    assert.equal(lsAfter[k], lsBefore[k], `reset-progress leaves the other mode ${k} untouched (per-mode, T-074)`);
  }
  assert.ok(Object.keys(lsAfter).some((k) => k.indexOf('bhq-daily') === 0),
    'reset-progress leaves the cross-mode daily log untouched (DEC-099)');
  for (const [k, v] of Object.entries(survivorsBefore)) {
    assert.equal(lsAfter[k], v, `${k} survives per-mode reset unchanged`);
  }
  console.log('ok 22 - reset-progress is per-mode: clears only the selected mode, spares others/daily/prefs (T-074)');

  assert.deepEqual(pageErrors, [], 'no page/console errors');
  console.log('e2e-play: all green');
} finally {
  await browser.close();
}
