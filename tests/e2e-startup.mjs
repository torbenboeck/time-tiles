// T-032 e2e: startup flow per spec/05 screens 1 + 1b, against the BUILT
// artifact (index.html — run `node build.mjs` first) in headless Chromium.
// Covers: the splash is the FIRST visible paint (no board/menu element visible
// before or beneath it — the bunnys-word-quest flash bug this spec line calls
// out), shown on EVERY start for SPLASH_MS ≈ 2200 ms, early-dismissible by
// tap/click/key, static (no fade) under reduced motion for the same duration;
// the startup rules auto-open after the splash with a localised "don't show
// again" checkbox (da/de covered live) whose opt-out persists in the settings
// namespace — honoured across reloads AND across reset-progress; the book-icon
// rules path carries no checkbox; and window.BHQ_SKIP_SPLASH skips the whole
// startup ceremony for tests. Exit 0 = green; any assert throws non-zero.
//
// Browser provisioning (DEC-018): playwright-core ships no browser; install the
// revision it pins with `node node_modules/playwright-core/cli.js install chromium`.
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { REPO, BUILT_URL, unlockFullBuild } from './helpers.mjs';
import { loadDicts } from '../scripts/lib/dicts.mjs';

const DICTS = loadDicts(REPO);
const EN = DICTS['en-US'];
const DE = DICTS['de-DE'];
const DA = DICTS['da-DK'];

// The spec'd splash hold (spec/05 screen 1: "SPLASH_MS ≈ 2200 ms, one tunable
// constant"). The page sets the fade's animation-duration from the same
// constant — asserted below — so this is the only test-side copy.
const SPLASH_MS = 2200;

const browser = await chromium.launch({ headless: true });
try {
  // Mobile-first invariant: run at a 360px phone viewport.
  const page = await browser.newPage({
    locale: 'en-US',
    viewport: { width: 360, height: 740 }
  });
  await unlockFullBuild(page); // T-095: §5 direct-boots ?level=4 (chapter 3, demo-locked) — run full
  const pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(String(e)));
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    // Missing card art is EXPECTED until T-019+ generates the PNGs (DEC-024);
    // same for the bunny sheet until T-024 (SVG fallback, T-018).
    const url = (m.location() && m.location().url) || '';
    if (/assets\/(cards|bunny)\/[^?]+\.(png|webp)$/.test(url)) return; // per-pool card path (T-051)
    pageErrors.push('console.error: ' + m.text());
  });

  // 1. First visible paint is the splash (spec/05 screen 1, the word-quest
  //    flash bug): at domcontentloaded the splash is up and NOTHING of the
  //    board/menu/game UI is renderable beneath it — main and menu still carry
  //    their hidden attribute, the board has no tiles, and the splash is the
  //    full-viewport top layer (body's first element, z-index above every
  //    overlay). The fade runs at SPLASH_MS via the page's one constant.
  const t0 = Date.now();
  await page.goto(BUILT_URL, { waitUntil: 'domcontentloaded' });
  const probe = await page.evaluate(() => {
    const splash = document.getElementById('splash');
    const cs = getComputedStyle(splash);
    return {
      splashHidden: splash.hidden,
      mainHidden: document.querySelector('main').hidden,
      menuHidden: document.getElementById('menu').hidden,
      boardChildren: document.getElementById('board').children.length,
      rulesHidden: document.getElementById('rules').hidden,
      splashFirst: document.body.firstElementChild === splash,
      position: cs.position,
      zIndex: Number(cs.zIndex),
      animated: splash.classList.contains('animate'),
      animMs: parseFloat(cs.animationDuration) * (cs.animationDuration.endsWith('ms') ? 1 : 1000)
    };
  });
  assert.equal(probe.splashHidden, false, 'cold load starts on the splash');
  assert.equal(probe.mainHidden, true, 'game UI hidden beneath the splash');
  assert.equal(probe.menuHidden, true, 'menu hidden beneath the splash');
  assert.equal(probe.boardChildren, 0, 'no board tiles exist under the splash');
  assert.equal(probe.rulesHidden, true, 'rules wait for the splash to end');
  assert.equal(probe.splashFirst, true, 'splash is the first element in body (paint order)');
  assert.equal(probe.position, 'fixed', 'splash covers the viewport');
  assert.ok(probe.zIndex > 40, `splash sits above every overlay (z=${probe.zIndex})`);
  assert.equal(probe.animated, true, 'splash fades when motion is allowed');
  assert.equal(probe.animMs, SPLASH_MS, 'fade duration follows the SPLASH_MS constant');
  console.log('ok 1 - first paint is the splash; board/menu hidden beneath it');

  // 2. Untouched, the splash holds ~SPLASH_MS, then the menu shows and the
  //    startup rules auto-open (spec/05 screen 1b) with the localised opt-out
  //    checkbox, unchecked by default. Escape closes them like any rules open.
  await page.waitForSelector('#rules', { state: 'visible', timeout: SPLASH_MS + 5000 });
  assert.ok(Date.now() - t0 >= SPLASH_MS - 200, 'splash held for about SPLASH_MS before auto-dismissing');
  assert.equal(await page.locator('#splash').isVisible(), false, 'splash gone after the hold');
  assert.equal(await page.locator('#menu').isVisible(), true, 'menu behind the startup rules');
  assert.equal(await page.locator('#rulesTitle').textContent(), EN['rules.title']);
  assert.equal(await page.locator('#rulesBody').textContent(), EN['rules.body']);
  assert.equal(await page.locator('#rulesOptOut').isVisible(), true, 'startup open shows the opt-out row');
  assert.equal(await page.locator('#rulesOptOutLabel').textContent(), EN['rules.dontShowAgain']);
  assert.equal(await page.locator('#rulesOptOutBox').isChecked(), false, 'opt-out unchecked by default');
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('#rules').isVisible(), false, 'Escape closes the startup rules');
  assert.equal(await page.evaluate(() => localStorage.getItem('bhq-settings')), null,
    'just closing the rules persists nothing');
  console.log('ok 2 - auto-dismiss after SPLASH_MS, rules auto-open, default-unchecked checkbox');

  // 2b. Menu bunny placement (T-093): the mascot stands directly above the
  //     Bluestar footer logo — not under the title — with NO overlap of the
  //     mode cards or the footer, at the 360px phone viewport, in BOTH themes.
  //     The menu keeps one fixed Standard look (T-089), so the geometry must
  //     hold identically whether Voksen or Barn is selected.
  const menuGeom = () => page.evaluate(() => {
    const r = (el) => { const b = el.getBoundingClientRect(); return { top: b.top, bottom: b.bottom, h: b.height }; };
    const cards = Array.from(document.querySelectorAll('.menu-cards .mode-card:not([hidden])'));
    const lastCardBottom = Math.max(...cards.map((c) => c.getBoundingClientRect().bottom));
    return {
      bunny: r(document.getElementById('menuBunny')),
      logo: r(document.querySelector('.menu-footer img')),
      lastCardBottom,
    };
  });
  for (const [theme, sel] of [['voksen', '#chooseAdult'], ['barn', '#chooseKids']]) {
    await page.click(sel);
    const g = await menuGeom();
    assert.ok(g.bunny.h > 0 && g.logo.h > 0, `menu bunny + footer logo both rendered (${theme})`);
    // Bunny sits ABOVE the logo (no overlap) and immediately above it — the only
    // gap is the menu column's flex gap (20px), so a small threshold proves
    // "directly above" rather than floating up by the title/cards.
    assert.ok(g.bunny.bottom <= g.logo.top + 1,
      `menu bunny is above the footer logo, not overlapping it (${theme}): bunny.bottom=${g.bunny.bottom} logo.top=${g.logo.top}`);
    assert.ok(g.logo.top - g.bunny.bottom <= 40,
      `menu bunny stands DIRECTLY above the footer logo (${theme}): gap=${(g.logo.top - g.bunny.bottom).toFixed(1)}px`);
    // And well clear of the mode cards above it — no overlap either way.
    assert.ok(g.bunny.top >= g.lastCardBottom - 1,
      `menu bunny does not overlap the mode cards (${theme}): bunny.top=${g.bunny.top} lastCard.bottom=${g.lastCardBottom}`);
  }
  await page.click('#chooseAdult'); // leave the selection back on Voksen for the rest
  console.log('ok 2b - menu bunny stands directly above the footer logo, no overlap, both themes (T-093)');

  // 3. The checkbox label is localised: cycle the menu globe (en→de, de→da)
  //    and reload each time — splash again on EVERY start, early tap-dismissal,
  //    and the auto-opened rules carry the active dict's label. (Key-set sync
  //    across all three dicts is dicts.test.mjs's job.)
  for (const [dict, name] of [[DE, 'de'], [DA, 'da']]) {
    await page.click('#menuLocale'); // rules are closed here: the menu is clickable
    await page.reload({ waitUntil: 'domcontentloaded' });
    assert.equal(await page.locator('#splash').isVisible(), true, `splash shows again on a ${name} restart`);
    await page.evaluate(() => document.getElementById('splash').click()); // race-free early skip
    await page.waitForSelector('#rules', { state: 'visible' });
    assert.equal(await page.locator('#rulesOptOutLabel').textContent(), dict['rules.dontShowAgain'],
      `opt-out label reads the ${name} dict`);
    assert.equal(await page.locator('#rulesTitle').textContent(), dict['rules.title']);
    await page.keyboard.press('Escape');
  }
  console.log('ok 3 - splash on every start, tap-skip, localised checkbox (de, da)');

  // 4. Checking the box persists the opt-out immediately into the settings
  //    namespace (bhq-settings) — and unchecking it again must stick too.
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.evaluate(() => document.getElementById('splash').click());
  await page.waitForSelector('#rules', { state: 'visible' });
  await page.check('#rulesOptOutBox');
  assert.equal(
    (await page.evaluate(() => JSON.parse(localStorage.getItem('bhq-settings')))).hideStartupRules,
    true, 'checking persists hideStartupRules=true');
  await page.uncheck('#rulesOptOutBox');
  assert.equal(
    (await page.evaluate(() => JSON.parse(localStorage.getItem('bhq-settings')))).hideStartupRules,
    false, 'unchecking before close sticks as well');
  await page.check('#rulesOptOutBox');
  await page.click('#rulesClose');
  await page.click('#menuLocale'); // da → en: leave the page in en for the rest
  console.log('ok 4 - opt-out persists on toggle (both directions)');

  // 5. Opt-out honoured across a reload: splash still shows (every start), but
  //    no startup rules follow it — and the book icon keeps the rules
  //    reachable in-game, WITHOUT the checkbox (spec/05 screen 1b).
  await page.reload({ waitUntil: 'domcontentloaded' });
  assert.equal(await page.locator('#splash').isVisible(), true, 'opt-out never hides the splash itself');
  await page.evaluate(() => document.getElementById('splash').click());
  await page.waitForSelector('#menu', { state: 'visible' });
  assert.equal(await page.locator('#rules').isVisible(), false, 'opted out: no startup rules after the splash');
  await page.goto(BUILT_URL + '?level=4'); // direct boot (DEC-033): straight in-game
  await page.waitForFunction(() => window.bhqTest && window.bhqTest.state().length > 0);
  await page.click('#rulesBtn');
  assert.equal(await page.locator('#rules').isVisible(), true, 'book icon still opens the rules');
  assert.equal(await page.locator('#rulesOptOut').isVisible(), false, 'no checkbox on the book-icon path');
  await page.keyboard.press('Escape');
  console.log('ok 5 - opt-out honoured across reload; book-icon rules carry no checkbox');

  // 6. The opt-out survives reset progress (spec/05 screen 1b: it is a UI
  //    preference in the settings namespace, not game progress).
  await page.goto(BUILT_URL, { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => document.getElementById('splash').click());
  await page.waitForSelector('#menu', { state: 'visible' });
  await page.click('#menuSettings');
  await page.click('#resetProgress');
  await page.click('#confirmYes');
  assert.equal(
    (await page.evaluate(() => JSON.parse(localStorage.getItem('bhq-settings')))).hideStartupRules,
    true, 'reset progress leaves the opt-out setting standing');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.evaluate(() => document.getElementById('splash').click());
  await page.waitForSelector('#menu', { state: 'visible' });
  assert.equal(await page.locator('#rules').isVisible(), false, 'still opted out after reset progress');
  console.log('ok 6 - opt-out survives reset progress');

  assert.deepEqual(pageErrors, [], 'no page/console errors (main page)');
  await page.close();

  // 7. window.BHQ_SKIP_SPLASH (spec/05 screen 1, the test hook) skips the whole
  //    startup ceremony: no splash, straight to the menu, no startup rules —
  //    in a FRESH context, so it is the flag (not an opt-out) doing the work.
  const skipPage = await browser.newPage({ locale: 'en-US', viewport: { width: 360, height: 740 } });
  await skipPage.addInitScript(() => { window.BHQ_SKIP_SPLASH = true; });
  await skipPage.goto(BUILT_URL, { waitUntil: 'domcontentloaded' });
  await skipPage.waitForSelector('#menu', { state: 'visible' });
  assert.equal(await skipPage.locator('#splash').isVisible(), false, 'BHQ_SKIP_SPLASH skips the splash');
  assert.equal(await skipPage.locator('#rules').isVisible(), false, 'BHQ_SKIP_SPLASH skips the startup rules');
  await skipPage.close();
  console.log('ok 7 - BHQ_SKIP_SPLASH boots straight to a clean menu');

  // 8. Reduced motion (spec/05 screen 1): static logo — no fade animation —
  //    for the same duration; a key press still dismisses early, and the
  //    startup flow continues as usual (fresh context: rules auto-open).
  const rmPage = await browser.newPage({
    locale: 'en-US',
    viewport: { width: 360, height: 740 },
    reducedMotion: 'reduce'
  });
  await rmPage.goto(BUILT_URL, { waitUntil: 'domcontentloaded' });
  assert.equal(await rmPage.locator('#splash').isVisible(), true, 'reduced motion keeps the splash');
  assert.equal(await rmPage.evaluate(() => {
    const splash = document.getElementById('splash');
    return splash.classList.contains('animate') || getComputedStyle(splash).animationName !== 'none';
  }), false, 'reduced motion: static logo, no fade animation');
  await rmPage.keyboard.press('Enter'); // any key skips (spec/05 screen 1)
  await rmPage.waitForSelector('#rules', { state: 'visible' });
  assert.equal(await rmPage.locator('#splash').isVisible(), false, 'key press dismisses the splash early');
  assert.equal(await rmPage.locator('#menu').isVisible(), true, 'menu + startup rules follow as usual');
  await rmPage.close();
  console.log('ok 8 - reduced motion: static splash, key-skip, normal startup flow');

  console.log('e2e-startup: all green');
} finally {
  await browser.close();
}
