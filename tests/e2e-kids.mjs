// T-016 e2e: Kids theme — drives the BUILT artifact (run `node build.mjs`
// first) in headless Chromium. Covers: switching theme from the menu and the
// pool-isolation invariant in BOTH directions (kids boards deal only kids-*
// cards, standard boards never do — CLAUDE.md); the kids campaign 4×4 grid
// cap at level 41 (spec/02); the timeline strip (spec/01 §Assists: Kids
// levels on by default + tutorial levels in both themes, hidden elsewhere)
// with chronological order and visible years; the easier kids Time Duel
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
import { REPO, BUILT_URL, EVENTS_DIR, extractEngine } from './helpers.mjs';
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
  const pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(String(e)));
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    // Missing card art is EXPECTED until T-019+ (placeholder face, DEC-024).
    const url = (m.location() && m.location().url) || '';
    if (/art\/cards\/[^/]+\.png$/.test(url)) return;
    pageErrors.push('console.error: ' + m.text());
  });

  const ready = () => page.waitForFunction(() => window.bhqTest && window.bhqTest.state().length > 0);
  const bodyKids = () => page.evaluate(() => document.body.classList.contains('kids'));
  const ids = () => page.evaluate(() => window.bhqTest.ids());
  const stripTitles = () => page.$$eval('#strip .strip-card .tile-title', (els) => els.map((e) => e.textContent));
  const stripYears = () => page.$$eval('#strip .strip-card .tile-year', (els) => els.map((e) => e.textContent));

  // 1. Boot to the menu in Standard: no kids skin class anywhere yet.
  await page.goto(BUILT_URL, { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => document.getElementById('splash').click());
  await page.waitForSelector('#menu', { state: 'visible' });
  await page.click('#rulesClose'); // startup rules auto-open on every start (T-032)
  assert.equal(await bodyKids(), false, 'standard menu carries no kids skin class');
  console.log('ok 1 - standard boot: no kids skin');

  // 2. The theme icon switches to Kids: the skin previews immediately on the
  //    menu (DEC-051) and the toggle persists + announces itself.
  await page.click('#menuTheme');
  assert.equal(await page.evaluate(() => window.bhqTest.theme()), 'kids');
  assert.equal(await bodyKids(), true, 'kids skin previews on the menu');
  assert.equal(await page.locator('#menuTheme').getAttribute('aria-label'),
    EN['menu.theme'] + ': ' + EN['theme.kids']);
  console.log('ok 2 - theme switch: kids skin previews on the menu');

  // 3. Kids campaign level 1 (menu → chapter → level): kids config, kids-pool
  //    cards ONLY (isolation), the timeline strip visible under the board in
  //    chronological order with years, and the deterministic seeded board.
  const expK1 = expectedLevel(1, true);
  await page.click('#menuCampaign');
  await page.waitForSelector('#chapters', { state: 'visible' });
  await page.click('.chapter-card[data-chapter="1"]');
  await page.waitForSelector('#levels', { state: 'visible' });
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
  assert.equal(await page.locator('#strip').isVisible(), true, 'timeline strip shows on a kids level');
  assert.equal(await page.locator('#strip').getAttribute('aria-label'), EN['game.timeline']);
  assert.equal(await page.locator('#strip .strip-card').count(), 8, 'one strip card per event');
  assert.deepEqual(await stripTitles(), expK1.events.map((e) => e.title.en),
    'strip cards run left → right in chronological order');
  assert.deepEqual(await stripYears(),
    expK1.events.map((e) => eng.formatYear(e.year, e.precision, 'en')),
    'every strip card shows its year (the assist)');
  await page.screenshot({ path: join(SHOTS_DIR, 't016-kids.png') });
  console.log('ok 3 - kids L1: pool isolation, seeded board, strip in order with years, skin');

  // 4. Kids grid cap (spec/02): level 41 is the 5×5 band in Standard but
  //    stays 4×4 in Kids, with the strip still on (no tutorial here) while
  //    the tile years are hidden — the strip is exactly the kids assist.
  assert.equal(eng.genCampaignLevel(41, eng.CAMPAIGN_SALT, false).grid, 5,
    'standard level 41 is the 5×5 band (contrast)');
  const expK41 = expectedLevel(41, true);
  assert.equal(expK41.config.grid, 4, 'kids level 41 caps at 4×4');
  await page.goto(BUILT_URL + '?level=41'); // theme persisted: still kids
  await ready();
  const k41 = await page.evaluate(() => window.bhqTest.config());
  assert.equal(k41.kids, true, 'persisted kids theme drives the direct boot');
  assert.equal(k41.grid, 4, 'kids campaign grid capped at 4×4');
  assert.equal(await page.locator('button.tile').count(), 15, '15 tiles on the capped board');
  assert.equal(await page.locator('#board .tile-year').count(), 0, 'tile years hidden past the tutorial');
  assert.equal(await page.locator('#strip').isVisible(), true, 'strip on by default on every kids level');
  assert.deepEqual(await stripYears(),
    expK41.events.map((e) => eng.formatYear(e.year, e.precision, 'en')),
    'strip years visible while the tiles hide theirs');
  console.log('ok 4 - kids L41: 4×4 cap, strip with years beside hidden tile years');

  // 5. Easier kids Time Duel (spec/01 §Assists): 3 dots, pairs from the kids
  //    pool with gap ≥ 300, a wrong answer does NOT reset progress (it just
  //    doesn't count) and keeps the same pair; 3 correct win the reveal.
  const duelPairIds = () => page.$$eval('.duel-card', (els) => els.map((b) => b.dataset.id));
  const earlierOf = (p) => (YEAR_OF.get(p[0]) < YEAR_OF.get(p[1]) ? p[0] : p[1]);
  const laterOf = (p) => (YEAR_OF.get(p[0]) < YEAR_OF.get(p[1]) ? p[1] : p[0]);
  const dotsOn = () => page.locator('#duelDots .dot.on').count();
  assert.equal(k41.help.required, 3, 'kids duel needs 3 correct');
  assert.equal(k41.help.resetOnWrong, false, 'kids duel never resets');
  assert.equal(k41.help.quizMinGap, 300, 'kids quiz pairs stay ≥ 300 years apart');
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
  pair = await duelPairIds();
  await page.click(`.duel-card[data-id="${laterOf(pair)}"]`);
  assert.equal(await dotsOn(), 1, 'wrong answer does NOT reset the dots (Kids)');
  assert.equal(await page.locator('#duelMsg').textContent(), EN['duel.wrong']);
  assert.deepEqual(await duelPairIds(), pair, 'the same pair stays for the retry');
  for (let i = 0; i < 2; i++) {
    await page.click(`.duel-card[data-id="${earlierOf(await duelPairIds())}"]`);
  }
  assert.equal(await page.locator('#duelMsg').textContent(), EN['duel.reward'],
    '3rd correct wins the duel');
  await page.waitForSelector('#duel', { state: 'hidden' });
  assert.equal(await page.evaluate(() => window.bhqTest.helps()), 1, 'one help used');
  assert.equal(await page.locator('#board .tile-year').count(), 15, 'reward reveals every tile year');
  console.log('ok 5 - kids duel: 3 dots, no reset on wrong, kids pairs, reveal won');

  // 6. Back to Standard: the skin drops, standard boards never deal kids
  //    cards (isolation both ways), the strip shows on a standard TUTORIAL
  //    level but is hidden on a plain standard level.
  await page.click('#homeBtn'); // 0 moves: straight to the menu
  await page.waitForSelector('#menu', { state: 'visible' });
  await page.click('#menuTheme');
  assert.equal(await page.evaluate(() => window.bhqTest.theme()), 'standard');
  assert.equal(await bodyKids(), false, 'standard skin restored on the menu');
  await page.goto(BUILT_URL + '?level=1');
  await ready();
  await page.click('#tutorialNext');
  assert.equal(await bodyKids(), false, 'standard game: no kids skin');
  assert.equal(await page.$eval('button.tile', (el) => getComputedStyle(el).borderTopWidth),
    '1px', 'standard tiles keep the thin border');
  for (const id of await ids()) {
    assert.ok(!id.startsWith('kids-'), `standard board never deals kids cards (got ${id})`);
  }
  assert.equal(await page.locator('#strip').isVisible(), true,
    'strip shows on a standard tutorial level (spec/01: Kids + tutorial)');
  await page.goto(BUILT_URL + '?level=4');
  await ready();
  assert.equal(await page.locator('#strip').isVisible(), false,
    'strip hidden on a plain standard level');
  console.log('ok 6 - standard restored: no kids cards, strip only on tutorial levels');

  assert.deepEqual(pageErrors, [], 'no page/console errors');
  console.log('e2e-kids: all green');
} finally {
  await browser.close();
}
