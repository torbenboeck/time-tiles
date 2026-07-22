// T-016 e2e: Kids theme — drives the BUILT artifact (run `node build.mjs`
// first) in headless Chromium. Covers: switching theme from the menu and the
// pool-isolation invariant in BOTH directions (kids boards deal only kids-*
// cards, standard boards never do — CLAUDE.md); the kids campaign 4×4 grid
// cap at level 41 (spec/02); the removal of the in-play timeline strip
// (T-060 — no under-board #strip element on any level); the easier kids Time Duel
// (3 correct, wrong answers don't reset — spec/01); and the kids skin body
// class with a computed-style probe (spec/05 §Kids). Exit 0 = green; any
// assert throws and exits non-zero. Kids game screenshot for the human
// visual check lands in logs/t016-kids.png (gitignored).
//
// Browser provisioning (DEC-018): playwright-core ships no browser; install the
// revision it pins with `node node_modules/playwright-core/cli.js install chromium`.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright-core';
import { REPO, BUILT_URL, EVENTS_DIR, extractEngine, tapMove, unlockFullBuild } from './helpers.mjs';
import { loadCatalog } from '../scripts/lib/catalog.mjs';
import { loadDicts } from '../scripts/lib/dicts.mjs';

const EN = loadDicts(REPO)['en-US'];
const eng = extractEngine();
const CATALOG = loadCatalog(EVENTS_DIR);
const YEAR_OF = new Map(CATALOG.events.map((e) => [e.id, e.year]));

const SHOTS_DIR = join(REPO, 'logs');
fs.mkdirSync(SHOTS_DIR, { recursive: true });

// Node-side regeneration of a campaign level (same frozen pipeline as the
// page: seed → sampleEvents → shuffleBoard, DEC-020), locale en.
function expectedLevel(levelNo, kids) {
  const config = eng.genCampaignLevel(levelNo, eng.CAMPAIGN_SALT, kids);
  const resolved = eng.levelPool(config, CATALOG.byCategory, 'en');
  const rng = eng.createRng(config.seed);
  const sample = eng.sampleEvents(resolved.pool, config.cards, rng,
    { ...config.sample, avoidIds: resolved.avoidIds });
  const board = eng.shuffleBoard(config.grid, config.shuffle.steps, rng);
  return { config, events: sample.events, cells: board.cells };
}

const browser = await chromium.launch({ headless: true });
try {
  // Mobile-first invariant: the run uses a 360px phone viewport.
  const page = await browser.newPage({
    locale: 'en-US',
    viewport: { width: 360, height: 740 }
  });
  await unlockFullBuild(page); // T-095: kids free play + chapters 2+ need the full build
  const pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(String(e)));
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    // Missing card art is EXPECTED until T-019+ (placeholder face, DEC-024);
    // same for the bunny sheet until T-024 (SVG fallback, T-018).
    const url = (m.location() && m.location().url) || '';
    if (/assets\/(cards|bunny)\/[^?]+\.(png|webp)$/.test(url)) return; // per-pool card path (T-051)
    pageErrors.push('console.error: ' + m.text());
  });

  const ready = () => page.waitForFunction(() => window.bhqTest && window.bhqTest.state().length > 0);
  const bodyKids = () => page.evaluate(() => document.body.classList.contains('kids'));
  const ids = () => page.evaluate(() => window.bhqTest.ids());
  // T-060 removed the in-play timeline strip; assert its element is gone everywhere.
  const noStrip = async (where) => assert.equal(await page.locator('#strip').count(), 0,
    `no in-play timeline strip (T-060): ${where}`);

  // 1. Boot to the menu in Standard: no kids skin class anywhere yet.
  await page.goto(BUILT_URL, { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => document.getElementById('splash').click());
  await page.waitForSelector('#menu', { state: 'visible' });
  await page.click('#rulesClose'); // startup rules auto-open on every start (T-032)
  assert.equal(await bodyKids(), false, 'standard menu carries no kids skin class');
  console.log('ok 1 - standard boot: no kids skin');

  // 2. Choosing "Barn" (the kids game) from the menu's Voksen/Barn choice
  //    (T-049): the MENU stays VISUALLY STABLE across the toggle — no palette,
  //    font-size or layout change (T-089/DEC-119, reversing the DEC-051 live
  //    preview). Only the selection state flips; the kids skin returns after
  //    leaving the menu (asserted in §3).
  assert.equal(await page.locator('#chooseKidsLabel').textContent(), EN['menu.child'],
    'the kids choice is the localised "Barn" label');
  // A snapshot of the menu's fixed look before the toggle: the body/menu
  // background gradient and a representative font size. T-086's menu-bunny box
  // is folded in here (it must not change either, and now trivially cannot).
  const menuLook = () => page.evaluate(() => {
    const bodyCS = getComputedStyle(document.body);
    const menuCS = getComputedStyle(document.getElementById('menu'));
    const titleCS = getComputedStyle(document.getElementById('menuTitle'));
    const box = document.getElementById('menuBunny').getBoundingClientRect();
    return {
      bodyBg: bodyCS.backgroundImage, menuBg: menuCS.backgroundImage,
      titleSize: titleCS.fontSize,
      bunnyW: Math.round(box.width), bunnyH: Math.round(box.height),
    };
  });
  const lookStd = await menuLook();
  await page.click('#chooseKids');
  assert.equal(await page.evaluate(() => window.bhqTest.theme()), 'kids');
  assert.equal(await bodyKids(), false, 'the menu keeps its fixed Standard look — no kids skin (T-089)');
  const lookKids = await menuLook();
  assert.deepEqual(lookKids, lookStd,
    `toggling Voksen/Barn must not change the menu's background, font size or bunny box (T-089): ${JSON.stringify(lookStd)} vs ${JSON.stringify(lookKids)}`);
  assert.equal(await page.locator('#chooseKids').getAttribute('aria-pressed'), 'true',
    'Barn is the active game (the selection still reads)');
  assert.equal(await page.locator('#chooseAdult').getAttribute('aria-pressed'), 'false');
  console.log('ok 2 - choosing Barn: menu stays visually stable, selection flips');

  // 3. Kids campaign level 1 (menu → chapter → level): kids config, kids-pool
  //    cards ONLY (isolation), the deterministic seeded board, and NO in-play
  //    timeline strip under the board (T-060 removed it).
  const expK1 = expectedLevel(1, true);
  // The sort (linear) puzzle is now the fresh-profile default (T-081); this
  // section plays the SLIDE campaign, so select the slide type explicitly.
  await page.click('#chooseSlide');
  await page.click('#menuCampaign');
  await page.waitForSelector('#chapters', { state: 'visible' });
  // Leaving the menu re-applies the kids skin on the chapter/level screens
  // (T-089/DEC-119: the palette returns everywhere except the fixed menu).
  assert.equal(await bodyKids(), true, 'chapter select wears the kids skin (T-089)');
  await page.click('.chapter-card[data-chapter="1"]');
  await page.waitForSelector('#levels', { state: 'visible' });
  assert.equal(await bodyKids(), true, 'level select wears the kids skin (T-089)');
  await page.click('.level-node[data-level="1"]');
  await ready();
  await page.click('#tutorialNext'); // kids L1 opens under its tutorial popup
  const k1 = await page.evaluate(() => window.bhqTest.config());
  assert.equal(k1.kids, true, 'kids theme generates kids configs');
  assert.equal(k1.grid, 3, 'kids level 1 is the 3×3 band');
  assert.deepEqual(await page.evaluate(() => window.bhqTest.state()), expK1.cells,
    'kids board == seeded Node regeneration');
  for (const id of await ids()) {
    assert.ok(id.startsWith('kids-'), `kids board deals only kids-pool cards (got ${id})`);
  }
  assert.equal(await bodyKids(), true, 'kids game wears the kids skin');
  assert.equal(await page.$eval('button.tile', (el) => getComputedStyle(el).borderTopWidth),
    '3px', 'kids tiles have the thicker border (spec/05)');
  // Board-side bunny (T-018, spec/05 §Kids: "Bunny idles beside the board") —
  // visible during kids play, decorative, SVG fallback until T-024's sheet.
  assert.equal(await page.locator('#boardBunny').isVisible(), true, 'kids play shows the board bunny (T-018)');
  assert.equal(await page.locator('#boardBunny').getAttribute('aria-hidden'), 'true', 'board bunny is decorative');
  assert.equal(await page.locator('#boardBunny .bunny-fallback svg').count(), 1, 'fallback bunny mounted');
  // T-091: the merged HUD row holds its invariants in the BUSIEST case — the kids
  // skin's four icons + the board bunny + the two-line status block on a 360px
  // board. The status label may ellipsize here (spec-permitted HUD degradation,
  // DEC-121), but the hard contract must survive: one row, four icons at the 44px
  // floor, and the status block LEFT of (not overlapping) the icon cluster.
  const kidsHud = await page.evaluate(() => {
    const r = (el) => el.getBoundingClientRect();
    const bar = document.querySelector('.icon-bar');
    const btns = Array.from(bar.querySelectorAll('.icon-btn'));
    return {
      infoRight: r(document.querySelector('.hud-info')).right,
      barLeft: r(bar).left,
      hudH: r(document.querySelector('.hud')).height,
      btnCount: btns.length,
      minBtn: Math.min(...btns.map((b) => Math.min(r(b).width, r(b).height)))
    };
  });
  assert.equal(kidsHud.btnCount, 4, 'kids HUD keeps exactly four icons');
  assert.ok(kidsHud.minBtn >= 44, `kids HUD icons keep the 44px touch floor (got ${Math.round(kidsHud.minBtn)})`);
  assert.ok(kidsHud.hudH <= 64, `kids HUD is a single row (got ${Math.round(kidsHud.hudH)}px)`);
  assert.ok(kidsHud.infoRight <= kidsHud.barLeft + 0.5,
    `kids status block does not overlap the icons (info.right ${Math.round(kidsHud.infoRight)} <= bar.left ${Math.round(kidsHud.barLeft)})`);
  await noStrip('kids L1');
  await page.screenshot({ path: join(SHOTS_DIR, 't016-kids.png') });
  console.log('ok 3 - kids L1: pool isolation, seeded board, no in-play strip, skin');

  // 3b. Hop reaction (T-018, spec/05 §Kids: "reacts to correct placements") —
  //     the ONE behavioral path of the bunny integration, so it must actually
  //     run under test: a MOVE that settles no new card must not hop, a move
  //     that settles one must. Moves are keyboard-driven now (tap opens the
  //     detail view, DEC-090). Both moves are found deterministically in Node
  //     over the engine's own move model (settled card = tile id == cell,
  //     blank excluded — the same definition the page uses). An animationstart
  //     latch beats classList polling: the hop class lives only ~550ms.
  const settledCards = (cells) =>
    cells.reduce((n, t, i) => n + (t !== cells.length - 1 && t === i ? 1 : 0), 0);
  const slideableCells = (cells) => {
    const out = [];
    for (let c = 0; c < cells.length; c++) if (eng.canSlide(cells, c)) out.push(c);
    return out;
  };
  // BFS from the start state to the nearest state owning a settling tap; the
  // path there is all non-settling taps, so the plan exercises both branches.
  const stateKey = (cells) => cells.join(',');
  const queue = [{ cells: expK1.cells, taps: [] }];
  const seen = new Set([stateKey(expK1.cells)]);
  let plan = null;
  while (queue.length && !plan) {
    const { cells, taps } = queue.shift();
    for (const c of slideableCells(cells)) {
      const next = eng.slideTap(cells, c).cells;
      if (settledCards(next) > settledCards(cells)) { plan = { taps, settlingTap: c }; break; }
      const k = stateKey(next);
      if (!seen.has(k)) { seen.add(k); queue.push({ cells: next, taps: [...taps, c] }); }
    }
    assert.ok(seen.size < 20000, 'settling tap must be reachable near the start state');
  }
  assert.ok(plan, 'kids L1 has a reachable settling tap');
  await page.evaluate(() => {
    window.__hops = 0;
    document.getElementById('boardBunny').addEventListener('animationstart', (e) => {
      if (e.animationName === 'bunny-hop') window.__hops++;
    });
  });
  // No-hop branch first when the BFS path supplies non-settling moves; with a
  // depth-0 plan the settling move goes first and a non-settling move from the
  // RESULTING state covers the silent branch afterwards.
  for (const c of plan.taps) {
    await tapMove(page, eng, c);
  }
  assert.equal(await page.evaluate(() => window.__hops), 0,
    'no hop while no new card has settled');
  await tapMove(page, eng, plan.settlingTap);
  await page.waitForFunction(() => window.__hops === 1);
  assert.equal(await page.locator('#boardBunny').isVisible(), true, 'bunny still up after the hop');
  if (plan.taps.length === 0) {
    const afterSettle = await page.evaluate(() => window.bhqTest.state());
    const neutral = slideableCells(afterSettle).find((c) =>
      settledCards(eng.slideTap(afterSettle, c).cells) <= settledCards(afterSettle));
    assert.ok(neutral !== undefined, 'a non-settling move exists after the settle');
    await tapMove(page, eng, neutral);
    assert.equal(await page.evaluate(() => window.__hops), 1, 'no second hop on a non-settling move');
  }
  // Leave the board exactly as found for the sections below: restart rebuilds
  // the same seeded start state (spec/05 Restart) and resets the counters.
  await page.click('#restartBtn');
  await page.click('#confirmYes');
  assert.deepEqual(await page.evaluate(() => window.bhqTest.state()), expK1.cells,
    'restart returns the seeded start board');
  console.log('ok 3b - kids hop: silent on non-settling moves, one hop on a settling move');

  // 4. Kids grid cap (spec/02): the Art chapter is the 5×5 band in Standard
  //    (level 7) but stays 4×4 in Kids (its level 5), tile years hidden past the
  //    tutorial, and still no under-board strip (T-060). Level numbers differ per
  //    theme because the kids campaign is shorter (T-072/DEC-097).
  assert.equal(eng.genCampaignLevel(7, eng.CAMPAIGN_SALT, false).grid, 5,
    'standard Art chapter (level 7) is the 5×5 band (contrast)');
  const expK5 = expectedLevel(5, true);
  assert.equal(expK5.config.grid, 4, 'kids Art chapter (level 5) caps at 4×4');
  await page.goto(BUILT_URL + '?level=5'); // theme persisted: still kids
  await ready();
  const k5 = await page.evaluate(() => window.bhqTest.config());
  assert.equal(k5.kids, true, 'persisted kids theme drives the direct boot');
  assert.equal(k5.grid, 4, 'kids campaign grid capped at 4×4');
  assert.equal(await page.locator('button.tile').count(), 15, '15 tiles on the capped board');
  assert.equal(await page.locator('#board .tile-year').count(), 0, 'tile years hidden past the tutorial');
  await noStrip('kids L5');
  console.log('ok 4 - kids L5 (Art chapter): 4×4 cap, tile years hidden, no in-play strip');

  // 5. Easier kids Time Duel (spec/01 §Assists): 3 dots, pairs from the kids
  //    pool with gap ≥ 300, a wrong answer does NOT reset progress (it just
  //    doesn't count) and keeps the same pair; 3 correct win the reveal.
  const duelPairIds = () => page.$$eval('.duel-card', (els) => els.map((b) => b.dataset.id));
  const earlierOf = (p) => (YEAR_OF.get(p[0]) < YEAR_OF.get(p[1]) ? p[0] : p[1]);
  const laterOf = (p) => (YEAR_OF.get(p[0]) < YEAR_OF.get(p[1]) ? p[1] : p[0]);
  const dotsOn = () => page.locator('#duelDots .dot.on').count();
  // A correct (non-winning) answer holds the next pair ~300ms before swapping
  // it in (T-036); wait it out before reading/clicking the new pair.
  const settleSwap = () => page.waitForFunction(() => !window.bhqTest.duelSwapping());
  assert.equal(k5.help.required, 3, 'kids duel needs 3 correct');
  assert.equal(k5.help.resetOnWrong, false, 'kids duel never resets');
  assert.equal(k5.help.quizMinGap, 300, 'kids quiz pairs stay ≥ 300 years apart');
  await page.click('#helpBtn');
  assert.equal(await page.locator('#duel').isVisible(), true);
  assert.equal(await page.locator('#duelDots .dot').count(), 3, '3 progress dots in Kids');
  let pair = await duelPairIds();
  for (const id of pair) {
    assert.ok(id.startsWith('kids-'), `kids duel deals only kids-pool cards (got ${id})`);
  }
  assert.ok(Math.abs(YEAR_OF.get(pair[0]) - YEAR_OF.get(pair[1])) >= 300, 'kids pair gap ≥ 300');
  await page.click(`.duel-card[data-id="${earlierOf(pair)}"]`);
  assert.equal(await dotsOn(), 1, 'correct answer fills a dot');
  await settleSwap();
  pair = await duelPairIds();
  await page.click(`.duel-card[data-id="${laterOf(pair)}"]`);
  assert.equal(await dotsOn(), 1, 'wrong answer does NOT reset the dots (Kids)');
  assert.equal(await page.locator('#duelMsg').textContent(), EN['duel.wrong']);
  assert.deepEqual(await duelPairIds(), pair, 'the same pair stays for the retry');
  for (let i = 0; i < 2; i++) {
    await page.click(`.duel-card[data-id="${earlierOf(await duelPairIds())}"]`);
    await settleSwap(); // resolves instantly on the winning (3rd) tap
  }
  assert.equal(await page.locator('#duelMsg').textContent(), EN['duel.reward'],
    '3rd correct wins the duel');
  await page.waitForSelector('#duel', { state: 'hidden' });
  assert.equal(await page.evaluate(() => window.bhqTest.helps()), 1, 'one help used');
  assert.equal(await page.locator('#board .tile-year').count(), 15, 'reward reveals every tile year');
  console.log('ok 5 - kids duel: 3 dots, no reset on wrong, kids pairs, reveal won');

  // 6. Back to Standard: the skin drops, standard boards never deal kids
  //    cards (isolation both ways), and there is no in-play timeline strip on
  //    a tutorial level OR a plain level (T-060 removed it in both themes).
  await page.click('#homeBtn'); // 0 moves: straight to the menu
  await page.waitForSelector('#menu', { state: 'visible' });
  // Theme-aware Continue (T-062, spec/05 menu): the in-progress board is a KIDS
  // level, so Continue is offered while Barn is selected, hides the instant the
  // choice flips to Voksen (resuming would load the wrong pool's board), and
  // returns when Barn — the saved game's own mode — is reselected.
  assert.equal(await page.locator('#menuContinue').isVisible(), true,
    'Continue shows for the in-progress kids game while Barn is selected');
  await page.click('#chooseAdult'); // preview the Voksen (Standard) game
  assert.equal(await page.locator('#menuContinue').isVisible(), false,
    'Continue hides when the selected mode (adult) has no saved game — the kids board must not leak in');
  await page.click('#chooseKids');
  assert.equal(await page.locator('#menuContinue').isVisible(), true,
    'Continue returns when Barn (the saved game\'s mode) is reselected');
  await page.click('#chooseAdult'); // back to the Voksen (Standard) game
  assert.equal(await page.evaluate(() => window.bhqTest.theme()), 'standard');
  assert.equal(await page.locator('#chooseAdult').getAttribute('aria-pressed'), 'true');
  assert.equal(await bodyKids(), false, 'the menu stays Standard-skinned in either selection (T-089)');
  await page.goto(BUILT_URL + '?level=1');
  await ready();
  await page.click('#tutorialNext');
  assert.equal(await bodyKids(), false, 'standard game: no kids skin');
  assert.equal(await page.$eval('button.tile', (el) => getComputedStyle(el).borderTopWidth),
    '1px', 'standard tiles keep the thin border');
  assert.equal(await page.locator('#boardBunny').isVisible(), false,
    'Standard never shows the bunny around the board (spec/05 §Standard, T-018)');
  for (const id of await ids()) {
    assert.ok(!id.startsWith('kids-'), `standard board never deals kids cards (got ${id})`);
  }
  await noStrip('standard tutorial level');
  await page.goto(BUILT_URL + '?level=4');
  await ready();
  await noStrip('plain standard level');
  console.log('ok 6 - standard restored: no kids cards, no in-play strip on any level');

  assert.deepEqual(pageErrors, [], 'no page/console errors');
  console.log('e2e-kids: all green');
} finally {
  await browser.close();
}
