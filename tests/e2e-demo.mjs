// T-095 e2e: the DEMO gate for the paid Android release (monetisation model A),
// against the BUILT artifact (index.html — run `node build.mjs` first) in
// headless Chromium at a 360px phone viewport. Drives BOTH modes:
//   • DEMO (a plain browser, no TWA referrer): campaign chapter 1 (both themes ×
//     both game types) and the daily are free; chapters 2+ and free play stay
//     VISIBLE but locked behind a localised Google-Play CTA that opens the store
//     instead of the content.
//   • FULL (unlock flag set): every surface plays; the CTA is gone.
// Plus: the unlock persists across restarts, and the paid app's TWA referrer
// unlocks the build at boot. Exit 0 = green; any assert throws non-zero.
//
// Browser provisioning (DEC-018): playwright-core ships no browser; install the
// revision it pins with `node node_modules/playwright-core/cli.js install chromium`.
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { REPO, BUILT_URL, extractEngine, ARROW, stepToDir } from './helpers.mjs';
import { loadDicts } from '../scripts/lib/dicts.mjs';

const eng = extractEngine();
// IDA* slide solve → the arrow-key route from a scrambled 3×3 to solved (the
// same shape e2e-play uses), so the demo win-flow can be driven to the win
// screen and the "Next"-into-chapter-2 escape checked.
function solve(cells) {
  function dfs(state, g, bound, prevBlank, path) {
    const f = g + eng.solveEstimate(state);
    if (f > bound) return f;
    if (eng.isSolved(state)) return path.slice();
    let min = Infinity;
    for (const c of eng.blankNeighbors(state)) {
      if (c === prevBlank) continue;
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

const DICTS = loadDicts(REPO);
const EN = DICTS['en-US'];
const DE = DICTS['de-DE'];
const PLAY_URL = 'https://play.google.com/store/apps/details?id=dk.tbjensen.timetiles';

// A fresh page that skips the splash and records window.open() calls (so a CTA
// tap is observable without actually leaving the page). `referrer` optionally
// fakes the Android TWA launch referrer the paid app sets.
async function demoPage(browser, { referrer } = {}) {
  const context = await browser.newContext({ locale: 'en-US', viewport: { width: 360, height: 740 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    const url = (m.location() && m.location().url) || '';
    if (/assets\/(cards|bunny)\/[^?]+\.(png|webp)$/.test(url)) return; // missing art tolerated (DEC-024)
    errors.push('console.error: ' + m.text());
  });
  await page.addInitScript((ref) => {
    window.BHQ_SKIP_SPLASH = true;
    window.__opened = [];
    window.open = function (u) { window.__opened.push(u); return null; };
    if (ref) Object.defineProperty(document, 'referrer', { configurable: true, get: () => ref });
  }, referrer || '');
  page.__errors = errors;
  return page;
}
const opened = (page) => page.evaluate(() => window.__opened.slice());
const attr = (loc, name) => loc.getAttribute(name);

const browser = await chromium.launch({ headless: true });
try {
  // 1. DEMO default — a plain browser gets no TWA referrer, so the build is the
  //    demo. Free play + campaign chapters 2+ are locked and sell the full game.
  {
    const page = await demoPage(browser);
    await page.goto(BUILT_URL, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#menu:not([hidden])');
    assert.equal(await page.evaluate(() => window.bhqTest.unlocked()), false, 'plain browser = demo (locked)');

    // Free-play menu card: locked, shows the localised CTA, tapping opens Play.
    const free = page.locator('#menuFreeplay');
    assert.equal(await attr(free, 'data-demo-locked'), '1', 'free-play card is demo-locked');
    assert.equal(await page.locator('#menuFreeplay .card-desc').textContent(), EN['demo.cta'], 'free-play desc is the CTA');
    assert.ok((await attr(free, 'aria-label')).includes(EN['demo.cta']), 'free-play aria-label carries the CTA');
    await free.click();
    assert.equal(await page.locator('#freeplay').isVisible(), false, 'demo free-play never opens the setup screen');
    assert.deepEqual(await opened(page), [PLAY_URL], 'free-play CTA opens Google Play');
    await page.evaluate(() => { window.__opened.length = 0; });

    // Campaign: chapter 1 is free (reachable, opens levels); chapters 2+ are
    // demo-locked (CTA, tap opens Play, never the level select).
    await page.click('#menuCampaign');
    await page.waitForSelector('#chapters:not([hidden])');
    const ch1 = page.locator('.chapter-card[data-chapter="1"]');
    assert.equal(await attr(ch1, 'data-demo-locked'), '', 'chapter 1 is NOT demo-locked');
    assert.equal(await ch1.isDisabled(), false, 'chapter 1 is playable in the demo');
    const ch2 = page.locator('.chapter-card[data-chapter="2"]');
    assert.equal(await attr(ch2, 'data-demo-locked'), '1', 'chapter 2 is demo-locked');
    assert.equal(await page.locator('.chapter-card[data-chapter="2"] .chapter-cta').count(), 1, 'chapter 2 shows the CTA line');
    assert.ok((await page.locator('.chapter-card[data-chapter="2"] .chapter-cta').textContent()).includes(EN['demo.cta']),
      'chapter 2 CTA text is localised');
    assert.ok((await attr(ch2, 'aria-label')).includes(EN['demo.cta']), 'chapter 2 aria-label carries the CTA');
    await ch2.click();
    assert.equal(await page.locator('#levels').isVisible(), false, 'a locked chapter never opens its levels');
    assert.equal(await page.locator('#chapters').isVisible(), true, 'still on the chapter select after the CTA');
    assert.deepEqual(await opened(page), [PLAY_URL], 'chapter CTA opens Google Play');
    await page.evaluate(() => { window.__opened.length = 0; });

    // Chapter 1 actually plays: open its levels and boot level 1.
    await ch1.click();
    await page.waitForSelector('#levels:not([hidden])');
    await page.locator('.level-node:not([disabled])').first().click();
    await page.waitForFunction(() => window.bhqTest && window.bhqTest.state().length > 0);
    assert.equal(await page.evaluate(() => window.bhqTest.config().free), undefined, 'a campaign board, not free play');
    // Level 1 opens the game-explainer tutorial (T-088); dismiss it before Home.
    if (await page.locator('#tutorial').isVisible()) {
      await page.click('#tutorialNext');
      await page.waitForSelector('#tutorial', { state: 'hidden' });
    }
    await page.click('#homeBtn'); // no moves yet → straight back to the menu
    await page.waitForSelector('#menu:not([hidden])');

    // Daily is FREE in the demo — INCLUDING its streak + share (spec/04): the
    // card boots today's board, and solving it reaches the win screen with the
    // streak line and the copy-share button, exactly as the full build would.
    await page.click('#menuDaily');
    await page.waitForFunction(() => window.bhqTest && window.bhqTest.state().length > 0);
    assert.equal(await page.evaluate(() => window.bhqTest.config().daily), true, 'daily plays free in the demo');
    {
      const route = solve(await page.evaluate(() => window.bhqTest.state()));
      let st = await page.evaluate(() => window.bhqTest.state());
      for (const cell of route) {
        await page.keyboard.press(ARROW[stepToDir(eng, st, cell)]);
        st = eng.slideTap(st, cell).cells;
      }
      await page.waitForSelector('#win:not([hidden])');
      assert.equal(await page.locator('#winStreak').isVisible(), true, 'daily win shows the streak in the demo');
      assert.equal(await page.locator('#winShare').isVisible(), true, 'daily win shows the share button in the demo');
      assert.equal(await page.locator('#winNext').isVisible(), false, 'daily win has no Next (spec/04)');
    }
    await page.click('#winMenu');
    await page.waitForSelector('#menu:not([hidden])');

    // The chapter gate holds across the WHOLE demo-free matrix — both themes ×
    // both game types (the acceptance target): chapter 1 always playable,
    // chapter 2 always locked. The lock is theme/type-independent by design, so
    // this is the regression net that proves it stays that way.
    for (const [theme, tsel] of [['adult', '#chooseAdult'], ['kids', '#chooseKids']]) {
      for (const [type, gsel] of [['linear', '#chooseLinear'], ['slide', '#chooseSlide']]) {
        await page.click(tsel);
        await page.click(gsel);
        await page.click('#menuCampaign');
        await page.waitForSelector('#chapters:not([hidden])');
        const label = `${theme}/${type}`;
        assert.equal(await attr(page.locator('.chapter-card[data-chapter="1"]'), 'data-demo-locked'), '',
          `${label}: chapter 1 is free`);
        assert.equal(await page.locator('.chapter-card[data-chapter="1"]').isDisabled(), false,
          `${label}: chapter 1 is playable`);
        assert.equal(await attr(page.locator('.chapter-card[data-chapter="2"]'), 'data-demo-locked'), '1',
          `${label}: chapter 2 is demo-locked`);
        assert.equal(await page.locator('.chapter-card[data-chapter="2"] .chapter-cta').count(), 1,
          `${label}: chapter 2 shows the CTA`);
        await page.click('#chaptersBack');
      }
    }
    await page.click('#chooseAdult');
    await page.click('#chooseLinear'); // leave the selection on the default

    // The demo lock OUTRANKS the T-080 version triple-click support jump: that
    // gesture lifts the linear unlock but must NOT lift the paywall — chapters
    // 2+ stay demo-locked, and a tap still routes to Play, not the level select.
    // (Three synchronous clicks fire the jump within its 600ms window.)
    await page.evaluate(() => { const v = document.getElementById('version'); v.click(); v.click(); v.click(); });
    await page.waitForSelector('#chapters:not([hidden])');
    assert.equal(await attr(page.locator('.chapter-card[data-chapter="2"]'), 'data-demo-locked'), '1',
      'version-jump does NOT expose chapter 2 in the demo');
    await page.evaluate(() => { window.__opened.length = 0; });
    await page.locator('.chapter-card[data-chapter="2"]').click();
    assert.equal(await page.locator('#levels').isVisible(), false, 'jump-opened locked chapter still cannot enter its levels');
    assert.deepEqual(await opened(page), [PLAY_URL], 'the version-jump locked chapter opens Play');
    await page.click('#chaptersBack');

    // Localised CTA: the German dict drives the copy after a locale switch.
    await page.click('#menuLocale'); // en → de
    assert.equal(await page.locator('#menuFreeplay .card-desc').textContent(), DE['demo.cta'], 'CTA re-localises to de');
    await page.click('#menuLocale'); // de → da
    await page.click('#menuLocale'); // da → en (leave in en)

    assert.deepEqual(page.__errors, [], 'no page/console errors (demo mode)');
    await page.context().close();
    console.log('ok 1 - demo: chapter 1 + daily free, chapters 2+ and free play sell the full game (both themes, localised CTA)');
  }

  // 1c. Win-flow escape is CLOSED: solving chapter 1's last level in the demo
  //     must NOT offer "Next" into chapter 2 (a paid-content escape). In the
  //     FULL build the same win DOES offer Next — so the gate is not over-hiding.
  for (const [mode, unlock] of [['demo', false], ['full', true]]) {
    const page = await demoPage(browser);
    if (unlock) await page.addInitScript(() => { try { localStorage.setItem('bhq-unlocked', '1'); } catch (e) { /* denied */ } });
    // Chapter 1 = campaign level 1 (a 3×3 slide board via ?type=slide).
    await page.goto(BUILT_URL + '?level=1&type=slide', { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.bhqTest && window.bhqTest.state().length > 0);
    if (await page.locator('#tutorial').isVisible()) { // L1 explainer blocks board input
      await page.click('#tutorialNext');
      await page.waitForSelector('#tutorial', { state: 'hidden' });
    }
    const route = solve(await page.evaluate(() => window.bhqTest.state()));
    let st = await page.evaluate(() => window.bhqTest.state());
    for (const cell of route) {
      await page.keyboard.press(ARROW[stepToDir(eng, st, cell)]);
      st = eng.slideTap(st, cell).cells;
    }
    assert.equal(await page.evaluate(() => window.bhqTest.solved()), true, `${mode}: board solved`);
    await page.waitForSelector('#win:not([hidden])');
    assert.equal(await page.locator('#winNext').isHidden(), !unlock,
      `${mode}: "Next" is ${unlock ? 'offered (full)' : 'withheld (demo — no chapter-2 escape)'}`);
    await page.context().close();
  }
  console.log('ok 1c - demo win screen never advances into chapter 2; full build still offers Next');

  // 1d. The ?level direct-boot dev/e2e affordance is ALSO gated in the demo: a
  //     locked chapter's level lands on the menu (never the board), while
  //     chapter 1 (level 1) still boots — the exception the spec authorises.
  {
    const page = await demoPage(browser);
    await page.goto(BUILT_URL + '?level=2', { waitUntil: 'domcontentloaded' }); // level 2 = chapter 2 (locked)
    await page.waitForSelector('#menu:not([hidden])');
    assert.equal(await page.evaluate(() => window.bhqTest.state().length), 0,
      'demo ?level into a locked chapter boots the menu, not the board');
    await page.goto(BUILT_URL + '?level=1&type=slide', { waitUntil: 'domcontentloaded' }); // chapter 1 = free
    await page.waitForFunction(() => window.bhqTest && window.bhqTest.state().length > 0);
    assert.equal(await page.evaluate(() => window.bhqTest.config().level), 1, 'demo ?level=1 (chapter 1) still boots');
    await page.context().close();
    console.log('ok 1d - demo gates ?level into locked chapters; chapter 1 direct-boot still works');
  }

  // 2. UNLOCK via the bhqTest hook (the only browser path to the flag): every
  //    surface plays, and the unlock persists across a restart.
  {
    const page = await demoPage(browser);
    await page.goto(BUILT_URL, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#menu:not([hidden])');
    await page.evaluate(() => window.bhqTest.setUnlocked(true));
    assert.equal(await page.evaluate(() => window.bhqTest.unlocked()), true, 'hook unlocks the full build');
    assert.equal(await attr(page.locator('#menuFreeplay'), 'data-demo-locked'), '', 'free-play no longer locked');
    assert.equal(await page.locator('#menuFreeplay .card-desc').textContent(), EN['menu.freeplay.desc'], 'free-play desc restored');
    await page.click('#menuFreeplay');
    assert.equal(await page.locator('#freeplay').isVisible(), true, 'free play opens in the full build');
    assert.deepEqual(await opened(page), [], 'no store redirect once unlocked');
    await page.click('#freeplayBack');

    // Chapters 2+ lose the demo lock (any remaining lock is the normal linear one).
    await page.click('#menuCampaign');
    await page.waitForSelector('#chapters:not([hidden])');
    assert.equal(await attr(page.locator('.chapter-card[data-chapter="2"]'), 'data-demo-locked'), '', 'chapter 2 demo lock lifted');
    assert.equal(await page.locator('.chapter-cta').count(), 0, 'no demo CTA anywhere in the full build');

    // Persist across a restart: the flag survives a reload with no referrer.
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#menu:not([hidden])');
    assert.equal(await page.evaluate(() => window.bhqTest.unlocked()), true, 'unlock honoured on later starts (persisted)');
    assert.equal(await page.evaluate(() => localStorage.getItem('bhq-unlocked')), '1', 'flag stored in localStorage');
    assert.deepEqual(page.__errors, [], 'no page/console errors (unlocked mode)');
    await page.context().close();
    console.log('ok 2 - unlock hook opens every surface; unlock persists across a restart');
  }

  // 3. The paid Android app's TWA referrer unlocks the build at boot, with no
  //    network call and no UI step — and the persisted flag then carries a later
  //    plain start (no referrer) as full.
  {
    const page = await demoPage(browser, { referrer: 'android-app://dk.tbjensen.timetiles' });
    await page.goto(BUILT_URL, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#menu:not([hidden])');
    assert.equal(await page.evaluate(() => window.bhqTest.unlocked()), true, 'TWA referrer unlocks at boot');
    assert.equal(await page.evaluate(() => localStorage.getItem('bhq-unlocked')), '1', 'boot persists the unlock flag');
    assert.equal(await attr(page.locator('#menuFreeplay'), 'data-demo-locked'), '', 'free play open after a TWA launch');

    // A later plain start in the SAME install (no referrer) stays full.
    const later = await page.context().newPage();
    await later.addInitScript(() => { window.BHQ_SKIP_SPLASH = true; });
    await later.goto(BUILT_URL, { waitUntil: 'domcontentloaded' });
    await later.waitForSelector('#menu:not([hidden])');
    assert.equal(await later.evaluate(() => window.bhqTest.unlocked()), true, 'stays full on a later plain start');
    await page.context().close();
    console.log('ok 3 - TWA referrer unlocks at boot and the unlock sticks for later starts');
  }

  console.log('e2e-demo: all green');
} finally {
  await browser.close();
}
