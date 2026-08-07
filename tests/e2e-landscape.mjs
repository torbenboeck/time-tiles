// T-096 landscape / free-form + edge-to-edge e2e: drives the BUILT artifact
// (run `node build.mjs` first) at LANDSCAPE viewports — 900×600 and 1280×800 —
// because Android 16+ ignores the Play wrapper's portrait lock on large screens
// and the wrapper is moving to edge-to-edge display. Scope is HARDENING, not a
// landscape design: every scene must stay reachable, centred, un-clipped and
// crash-free; it may look like a tall phone layout in a wide window.
//
// What it proves, per viewport, across menu / chapter + level pickers / free
// play / daily / campaign 3×3 + 6×6 / kids theme / every overlay (tutorial,
// rules, settings, card detail, win):
//   1. NOTHING IS UNREACHABLE — every visible control sits inside its scroll
//      container's scrollable content box (never above/left of the origin, where
//      scrollTop cannot go negative), and any container whose content overflows
//      can actually scroll (overflow:hidden with overflow = clipped forever).
//   2. NO HORIZONTAL OVERFLOW — a wide window never produces a sideways scroll.
//   3. CENTRED — the content column stays centred in the wide viewport.
//   4. NO OVERLAP between the sibling blocks of a scene (HUD status vs icons,
//      menu column vs bunny vs footer, picker head vs grid).
//   5. NO PAGE ERRORS anywhere in the run.
//   6. EDGE-TO-EDGE — the viewport meta opts into viewport-fit=cover and every
//      fixed/absolute chrome layer pads itself with the safe-area insets, proven
//      by overriding the --sa-* custom properties (env() itself is always 0 in a
//      desktop browser, so the properties are the only observable seam).
// The splash is the one scene with a clock of its own; it is HELD open for the
// duration of its audit and released afterwards (T-097, see splashHoldHook) so
// the suite never races the ~2200ms auto-dismiss on a slow CI runner.
// Screenshots for manual QA land in logs/t096-*.png (gitignored). Exit 0 = green.
//
// Browser provisioning (DEC-018): playwright-core ships no browser; install the
// revision it pins with `node node_modules/playwright-core/cli.js install chromium`.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { REPO, BUILT_URL, ARROW, extractEngine, stepToDir, unlockFullBuild } from './helpers.mjs';

const eng = extractEngine();

// IDA* slide solve → the arrow-key route from a scrambled 3×3 to solved (same
// shape as e2e-demo/e2e-play), used here only to reach the WIN overlay, which is
// the tallest overlay in the game and the one most likely to clip in a 600px-high
// window (timeline recap + stars + bunny + actions).
function solve(cells) {
  function dfs(state, g, bound, prevBlank, path_) {
    const f = g + eng.solveEstimate(state);
    if (f > bound) return f;
    if (eng.isSolved(state)) return path_.slice();
    let min = Infinity;
    for (const c of eng.blankNeighbors(state)) {
      if (c === prevBlank) continue;
      const blank = eng.blankIndex(state);
      path_.push(c);
      const t = dfs(eng.slideTap(state, c).cells, g + 1, bound, blank, path_);
      path_.pop();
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

const SHOTS_DIR = path.join(REPO, 'logs');
fs.mkdirSync(SHOTS_DIR, { recursive: true });

// Landscape/free-form windows the Play console flags. The first two are the
// acceptance viewports (a phone in landscape, a tablet/desktop-class free-form
// window). The third is deliberately CRAMPED: at 900×600 and 1280×800 even the
// tallest overlay still fits, so those two alone would pass with the T-096
// overlay fix reverted. 740×360 is a real landscape phone content box and is
// SHORTER than the win/rules cards — it is what actually exercises
// "scroll-when-it-doesn't-fit" instead of clipping at both ends.
const VIEWPORTS = [
  { w: 900, h: 600, tag: '900x600' },
  { w: 1280, h: 800, tag: '1280x800' },
  { w: 740, h: 360, tag: '740x360' }
];

// The splash's self-dismiss delay (spec/05 screen 1, the game's one tunable
// constant — same value e2e-startup pins). Used here only to reproduce a runner
// slower than the timer while the T-097 hold is armed.
const SPLASH_MS = 2200;

// Every element the player must be able to see or touch. Deliberately excludes
// .sr-only (a 1×1 clipped live region — off-screen BY DESIGN) and the drag ghost
// (a transient pointer-following clone, T-092).
const UI_SELECTOR = [
  'h1', 'h2', '#splash img', '#splash p',
  '.hud', '.hud-info', '.icon-bar', '.icon-btn', '#board', '.tile',
  '.choice-btn', '.mode-card', '.menu-cards', '.menu-icons', '.menu-footer',
  '.bunny', '.select-head', '.level-grid', '.level-node',
  '.free-form', '.free-chip', '.free-code-row', '.free-start',
  '.win-card', '.popup-card', '.win-timeline', '.duel-dots'
].join(',');

// --- The core audit ---------------------------------------------------------
// For every visible UI element, locate its nearest SCROLL container and express
// the element's box in that container's scrollable content coordinates. An
// element whose top/left is negative there can never be scrolled to (scrollTop
// cannot go below 0) — that is the exact failure mode a centred, non-scrolling
// flex box produces when its child outgrows a short landscape viewport.
function collect(page) {
  return page.evaluate((sel) => {
    const doc = document.scrollingElement || document.documentElement;
    // The box an element must fit inside to be reachable. Normally that is its
    // nearest scrolling ancestor (overflow:hidden counts — content outside it is
    // clipped forever, which is the failure we are hunting). But if the walk
    // crosses a position:fixed ancestor that does NOT scroll, the element is
    // pinned to the VIEWPORT: document scrolling can never bring it into view, so
    // the viewport itself is the container and it has no scrollable overflow.
    const scrollParent = (el) => {
      let p = el;
      let fixed = false;
      while (p && p !== document.body && p !== document.documentElement) {
        const cs = getComputedStyle(p);
        if (p !== el && (/(auto|scroll|hidden)/.test(cs.overflowY) || /(auto|scroll|hidden)/.test(cs.overflowX))) {
          return { node: p, viewportPinned: false };
        }
        if (cs.position === 'fixed') fixed = true;
        p = p.parentElement;
      }
      return { node: doc, viewportPinned: fixed };
    };
    const isVisible = (el) => {
      if (el.closest('.sr-only') || el.classList.contains('tile-ghost')) return false;
      if (el.checkVisibility && !el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) return false;
      const r = el.getBoundingClientRect();
      return r.width >= 1 && r.height >= 1;
    };
    const out = [];
    for (const el of document.querySelectorAll(sel)) {
      if (!isVisible(el)) continue;
      const r = el.getBoundingClientRect();
      const { node: sp, viewportPinned } = scrollParent(el);
      const isDoc = sp === doc;
      const spRect = isDoc ? { top: 0, left: 0 } : sp.getBoundingClientRect();
      const cs = getComputedStyle(sp);
      // A viewport-pinned element gets the viewport as its (unscrollable) box.
      const scrollTop = viewportPinned ? 0 : sp.scrollTop;
      const scrollLeft = viewportPinned ? 0 : sp.scrollLeft;
      const box = viewportPinned
        ? { scrollH: window.innerHeight, scrollW: window.innerWidth,
            clientH: window.innerHeight, clientW: window.innerWidth, sy: false, sx: false }
        : { scrollH: sp.scrollHeight, scrollW: sp.scrollWidth,
            clientH: sp.clientHeight, clientW: sp.clientWidth,
            sy: isDoc || /(auto|scroll)/.test(cs.overflowY),
            sx: isDoc || /(auto|scroll)/.test(cs.overflowX) };
      out.push({
        // A stable, human-readable identity for the assertion message.
        name: (el.id ? '#' + el.id : el.tagName.toLowerCase()) +
              (el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/).join('.') : ''),
        w: r.width, h: r.height,
        // Box in the container's own (scrollable) content coordinates.
        top: r.top - (viewportPinned ? 0 : spRect.top) + scrollTop,
        bottom: r.bottom - (viewportPinned ? 0 : spRect.top) + scrollTop,
        left: r.left - (viewportPinned ? 0 : spRect.left) + scrollLeft,
        right: r.right - (viewportPinned ? 0 : spRect.left) + scrollLeft,
        container: viewportPinned ? 'the viewport (fixed, non-scrolling ancestor)'
          : (isDoc ? 'document' : (sp.id ? '#' + sp.id : sp.tagName.toLowerCase() + '.' + String(sp.className).trim().split(/\s+/).join('.'))),
        cScrollH: box.scrollH, cScrollW: box.scrollW,
        cClientH: box.clientH, cClientW: box.clientW,
        // The document always scrolls; a nested container only if it opts in;
        // a viewport-pinned box never does.
        cScrollsY: box.sy,
        cScrollsX: box.sx
      });
    }
    return {
      vw: window.innerWidth,
      vh: window.innerHeight,
      docScrollW: doc.scrollWidth,
      docClientW: doc.clientWidth,
      items: out
    };
  }, UI_SELECTOR);
}

async function auditScene(page, label) {
  const rep = await collect(page);
  assert.ok(rep.items.length > 0, `${label}: the scene renders visible UI`);
  // (2) A wide window must never scroll sideways.
  assert.ok(rep.docScrollW <= rep.docClientW + 1,
    `${label}: no horizontal document overflow (scrollWidth ${rep.docScrollW} > clientWidth ${rep.docClientW})`);
  for (const it of rep.items) {
    // (1) Reachability: never above/left of the scrollable content origin.
    assert.ok(it.top >= -1,
      `${label}: ${it.name} is cut off above its scroll container ${it.container} (top ${Math.round(it.top)}px — unreachable, scrollTop cannot go negative)`);
    assert.ok(it.left >= -1,
      `${label}: ${it.name} is cut off left of ${it.container} (left ${Math.round(it.left)}px)`);
    // ...and inside the content extent the container actually exposes.
    assert.ok(it.bottom <= it.cScrollH + 1,
      `${label}: ${it.name} overflows the bottom of ${it.container}'s content box (${Math.round(it.bottom)} > ${it.cScrollH})`);
    assert.ok(it.right <= it.cScrollW + 1,
      `${label}: ${it.name} overflows the right of ${it.container}'s content box (${Math.round(it.right)} > ${it.cScrollW})`);
    // A container that clips (overflow:hidden) may not hold content past its
    // visible box — that content is clipped forever, not merely off-screen.
    if (it.bottom > it.cClientH + 1) {
      assert.ok(it.cScrollsY,
        `${label}: ${it.name} sits below ${it.container}'s visible box but ${it.container} cannot scroll vertically`);
    }
    if (it.right > it.cClientW + 1) {
      assert.ok(it.cScrollsX,
        `${label}: ${it.name} sits right of ${it.container}'s visible box but ${it.container} cannot scroll horizontally`);
    }
  }
  return rep;
}

// (3) The content column stays centred in a wide viewport (harden-only: we do
// not re-flow into columns, but we must not hug an edge either).
async function assertCentered(page, selector, label) {
  const c = await page.evaluate((s) => {
    const el = document.querySelector(s);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { mid: (r.left + r.right) / 2, vmid: window.innerWidth / 2, w: r.width };
  }, selector);
  assert.ok(c, `${label}: ${selector} exists`);
  assert.ok(Math.abs(c.mid - c.vmid) <= 2,
    `${label}: ${selector} stays horizontally centred (centre ${Math.round(c.mid)} vs viewport ${Math.round(c.vmid)})`);
}

// (4) Sibling blocks of a scene must not overlap each other. Pairwise on the
// FIRST visible match of each selector — these are layout blocks, not repeats.
async function assertNoOverlap(page, selectors, label) {
  const boxes = await page.evaluate((sels) => sels.map((s) => {
    const el = document.querySelector(s);
    if (!el) return null;
    if (el.checkVisibility && !el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) return null;
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return null;
    return { s, top: r.top, bottom: r.bottom, left: r.left, right: r.right };
  }), selectors);
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i], b = boxes[j];
      if (!a || !b) continue;
      const ox = Math.min(a.right, b.right) - Math.max(a.left, b.left);
      const oy = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      assert.ok(ox <= 0.5 || oy <= 0.5,
        `${label}: ${a.s} overlaps ${b.s} (${Math.round(ox)}×${Math.round(oy)}px)`);
    }
  }
}

// Scrolling a screen to its end must actually reveal the end (the footer, the
// last level node …) — the practical form of "scrollable, nothing clipped".
async function assertScrollsToEnd(page, containerSel, lastSel, label) {
  const res = await page.evaluate(([cs, ls]) => {
    const c = document.querySelector(cs);
    const last = document.querySelector(ls);
    if (!c || !last) return null;
    const overflowed = c.scrollHeight > c.clientHeight + 1;
    c.scrollTop = c.scrollHeight;
    const r = last.getBoundingClientRect();
    const cr = c === (document.scrollingElement || document.documentElement)
      ? { top: 0, bottom: window.innerHeight } : c.getBoundingClientRect();
    const visible = r.top >= cr.top - 1 && r.bottom <= cr.bottom + 1;
    c.scrollTop = 0;
    return { overflowed, visible };
  }, [containerSel, lastSel]);
  assert.ok(res, `${label}: ${containerSel} + ${lastSel} exist`);
  assert.ok(res.visible,
    `${label}: scrolling ${containerSel} to the end fully reveals ${lastSel}${res.overflowed ? '' : ' (no overflow — it should already fit)'}`);
}

// A page wired like the rest of the suite: full build (the demo gate is T-095's
// subject, not this one), splash skipped, page errors captured. Pass
// `{ splash: true }` to keep the real splash — the ONE screen that cannot be
// reached with BHQ_SKIP_SPLASH set — which also arms the T-097 splash hold (see
// splashHoldHook) and emulates the reduced-motion preference, so the splash the
// audit sees is a STILL frame, not a 2200ms fade the runner has to outrun.
async function scenePage(browser, vp, { locale = 'en-US', splash = false } = {}) {
  const context = await browser.newContext({
    locale,
    viewport: { width: vp.w, height: vp.h },
    ...(splash ? { reducedMotion: 'reduce' } : {})
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    const url = (m.location() && m.location().url) || '';
    if (/assets\/(cards|bunny)\/[^?]+\.(png|webp)$/.test(url)) return; // missing art tolerated (DEC-024)
    errors.push('console.error: ' + m.text());
  });
  await unlockFullBuild(page);
  if (splash) await splashHoldHook(page);
  else await page.addInitScript(() => { window.BHQ_SKIP_SPLASH = true; });
  page.__errors = errors;
  return page;
}

// --- Deterministic splash hold (T-097) --------------------------------------
// The splash dismisses itself on ONE setTimeout(SPLASH_MS ≈ 2200ms), so auditing
// it against the wall clock is a race the audit can lose: a dozen evaluates plus
// a full-page screenshot are milliseconds on a dev box and seconds on a loaded
// GitHub runner, where the splash went hidden mid-audit and the scene reported
// zero visible UI (run 31171519729 — the 1280x800 splash, twice, green locally).
// Retrying the race only makes the flake rarer, and a retry that re-runs the
// assertions cannot even catch it — the first lost race throws.
//
// So don't race it: HOLD it, and audit the held state. Two independent clocks
// have to stop, because the splash disappears in two different ways:
//   1. the DISMISS TIMER — this init script (the same addInitScript window-hook
//      pattern e2e-startup uses for BHQ_SKIP_SPLASH; test-side only, the shipped
//      game grows no hold hook) parks every timer the page schedules while the
//      hold is armed. The splash's dismiss timer is one of them.
//   2. the FADE — `#splash.animate` keyframes opacity to 0 at SPLASH_MS on the
//      wall clock, entirely outside JS timers, and `forwards` leaves it there;
//      an element at opacity 0 is invisible to the audit's checkVisibility, so a
//      slow audit would report an empty scene even with the timer parked. The
//      page runs under the reduced-motion preference (scenePage), which is the
//      game's OWN static-splash path (spec/05 screen 1: no fade, same duration)
//      and is layout-identical — the .animate class keyframes opacity and nothing
//      else. The fade itself stays covered by e2e-startup (criterion #13).
// The hold is a freeze, not a bypass: releaseSplash() puts the real timers back,
// flushes what was parked, and asserts the startup flow then completes into the
// menu exactly as it would have unheld.
function splashHoldHook(page) {
  return page.addInitScript(() => {
    const realSetTimeout = window.setTimeout.bind(window);
    const realClearTimeout = window.clearTimeout.bind(window);
    const held = new Map();
    let nextId = -1; // negative ids can never collide with a real timer handle
    window.setTimeout = function (fn, delay, ...args) {
      if (!window.__bhqSplashHeld) return realSetTimeout(fn, delay, ...args);
      const id = nextId--;
      held.set(id, { fn, args });
      return id;
    };
    window.clearTimeout = function (id) {
      if (!held.delete(id)) realClearTimeout(id);
    };
    window.__bhqSplashHeld = true;
    window.__bhqHeldTimers = () => held.size;
    window.__bhqReleaseSplash = () => {
      window.__bhqSplashHeld = false;
      window.setTimeout = realSetTimeout;
      window.clearTimeout = realClearTimeout;
      const pending = [...held.values()];
      held.clear();
      // Fire in schedule order on the real clock. The hold removed WALL TIME,
      // never ordering, so the startup flow resumes where it was parked.
      for (const timer of pending) realSetTimeout(timer.fn, 0, ...timer.args);
      return pending.length;
    };
  });
}

// Load `url` and stop on the splash. Returns only once the splash is provably
// held: visible, opaque, and with its dismiss timer parked — so everything the
// caller does next audits the splash, however slow the machine.
async function openHeldSplash(page, url, label) {
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#splash:not([hidden])');
  const st = await page.evaluate(() => {
    const s = document.getElementById('splash');
    return {
      armed: window.__bhqSplashHeld === true,
      parked: window.__bhqHeldTimers(),
      hidden: s.hidden,
      h: s.getBoundingClientRect().height,
      opacity: Number(getComputedStyle(s).opacity),
      animation: getComputedStyle(s).animationName
    };
  });
  assert.equal(st.armed, true, `${label}: the timer hold is armed before the page boots`);
  assert.ok(st.parked >= 1, `${label}: the splash dismiss timer is parked (${st.parked} timer(s) held)`);
  assert.equal(st.hidden, false, `${label}: the splash is up`);
  assert.ok(st.h > 0, `${label}: the splash has a box to audit (height ${Math.round(st.h)})`);
  assert.equal(st.animation, 'none', `${label}: the held splash does not fade (got animation ${st.animation})`);
  assert.equal(st.opacity, 1, `${label}: the held splash is fully opaque`);
}

// Release the hold and prove it was a freeze, not a break: the parked dismiss
// timer fires, the splash goes away on its own, and the startup flow lands on the
// menu — the same end state an unheld boot reaches after SPLASH_MS.
async function releaseSplash(page, label) {
  const fired = await page.evaluate(() => window.__bhqReleaseSplash());
  assert.ok(fired >= 1, `${label}: releasing the hold fires the parked startup timer(s)`);
  await page.waitForSelector('#splash', { state: 'hidden', timeout: 10000 });
  assert.equal(await page.locator('#menu').isVisible(), true,
    `${label}: releasing the hold completes the startup flow into the menu`);
}

const shot = (page, vp, name) =>
  page.screenshot({ path: path.join(SHOTS_DIR, `t096-${vp.tag}-${name}.png`) });

const browser = await chromium.launch({ headless: true });
try {
  for (const vp of VIEWPORTS) {
    const V = vp.tag;

    // --- 0. Splash (the first paint, and the one screen BHQ_SKIP_SPLASH hides
    //     from every other suite). Held open first (T-097) — never audited
    //     against its own dismiss timer. ------------------------------------
    {
      const page = await scenePage(browser, vp, { splash: true });
      await openHeldSplash(page, BUILT_URL, `${V} splash`);
      // A slow runner is the failure this task exists for, so reproduce one at
      // the viewport that actually broke CI: idle PAST the dismiss point before
      // touching the page. Unheld this is a guaranteed red; held it must be a
      // no-op, which is the whole determinism claim in executable form.
      if (V === '1280x800') {
        await new Promise((resolve) => { setTimeout(resolve, SPLASH_MS + 800); });
        assert.equal(await page.evaluate(() => document.getElementById('splash').hidden), false,
          `${V} splash: the hold survives an audit slower than SPLASH_MS`);
      }
      await auditScene(page, `${V} splash`);
      await assertCentered(page, '#splash img', `${V} splash`);
      await assertNoOverlap(page, ['#splash img', '#splashTitle'], `${V} splash`);
      await shot(page, vp, '00-splash');
      await releaseSplash(page, `${V} splash`);
      assert.deepEqual(page.__errors, [], `${V} splash: no page errors`);
      await page.context().close();
    }

    // --- 1. Menu family: menu → chapters → levels → free play ---------------
    {
      const page = await scenePage(browser, vp);
      await page.goto(BUILT_URL, { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('#menu:not([hidden])');

      await auditScene(page, `${V} menu`);
      await assertCentered(page, '.menu-cards', `${V} menu`);
      await assertNoOverlap(page, ['#menuTitle', '#menuChoice', '#menuType', '.menu-cards', '.menu-icons', '#menuBunny', '.menu-footer'], `${V} menu`);
      await assertScrollsToEnd(page, '#menu', '.menu-footer', `${V} menu`);
      await shot(page, vp, '01-menu');

      await page.click('#menuCampaign');
      await page.waitForSelector('#chapters:not([hidden])');
      await auditScene(page, `${V} chapters`);
      await assertCentered(page, '#chapterList', `${V} chapters`);
      await assertNoOverlap(page, ['#chapters .select-head', '#chapterList'], `${V} chapters`);
      await assertScrollsToEnd(page, '#chapters', '.chapter-card:last-child', `${V} chapters`);
      await shot(page, vp, '02-chapters');

      await page.click('.chapter-card[data-chapter="1"]');
      await page.waitForSelector('#levels:not([hidden])');
      await auditScene(page, `${V} levels`);
      await assertCentered(page, '#levelGrid', `${V} levels`);
      await assertNoOverlap(page, ['#levels .select-head', '#levelGrid'], `${V} levels`);
      await assertScrollsToEnd(page, '#levels', '.level-node:last-child', `${V} levels`);
      await shot(page, vp, '03-levels');

      await page.click('#levelsBack');
      await page.click('#chaptersBack');
      await page.waitForSelector('#menu:not([hidden])');
      await page.click('#menuFreeplay');
      await page.waitForSelector('#freeplay:not([hidden])');
      await auditScene(page, `${V} free play`);
      await assertCentered(page, '#freeplay .free-form', `${V} free play`);
      await assertNoOverlap(page, ['#freeplay .select-head', '#freeplay .free-form'], `${V} free play`);
      await assertScrollsToEnd(page, '#freeplay', '#freeplay .free-code-row', `${V} free play`);
      await shot(page, vp, '04-freeplay');

      // Settings overlay over the menu (a .popup — the centred-overlay family).
      await page.click('#freeplayBack');
      await page.waitForSelector('#menu:not([hidden])');
      await page.click('#menuSettings');
      await page.waitForSelector('#settings:not([hidden])');
      await auditScene(page, `${V} settings`);
      await assertCentered(page, '#settings .popup-card', `${V} settings`);
      await shot(page, vp, '05-settings');
      await page.click('#settingsClose');

      assert.deepEqual(page.__errors, [], `${V} menu family: no page errors`);
      await page.context().close();
    }

    // --- 2. Campaign board 3×3 (+ tutorial popup, rules, card detail, win) ---
    {
      const page = await scenePage(browser, vp);
      await page.goto(BUILT_URL + '?level=1&type=slide', { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => window.bhqTest && window.bhqTest.state().length > 0);

      // Level 1 opens under its tutorial popup — audit the overlay first.
      await page.waitForSelector('#tutorial:not([hidden])');
      await auditScene(page, `${V} tutorial popup`);
      await assertCentered(page, '#tutorial .popup-card', `${V} tutorial popup`);
      await shot(page, vp, '06-tutorial');
      await page.click('#tutorialNext');
      await page.waitForSelector('#tutorial', { state: 'hidden' });

      await auditScene(page, `${V} board 3x3`);
      await assertCentered(page, '#board', `${V} board 3x3`);
      await assertNoOverlap(page, ['.hud-info', '.icon-bar'], `${V} board 3x3`);
      await assertNoOverlap(page, ['.hud', '#board'], `${V} board 3x3`);
      await shot(page, vp, '07-board-3x3');

      // Rules book overlay from the HUD.
      await page.click('#rulesBtn');
      await page.waitForSelector('#rules:not([hidden])');
      await auditScene(page, `${V} rules popup`);
      await assertCentered(page, '#rules .popup-card', `${V} rules popup`);
      await shot(page, vp, '08-rules');
      await page.click('#rulesClose');
      await page.waitForSelector('#rules', { state: 'hidden' });

      // Card detail overlay (a tap on a tile, DEC-090).
      await page.click('#board button.tile');
      await page.waitForSelector('#detail:not([hidden])');
      await auditScene(page, `${V} card detail`);
      await assertCentered(page, '#detail .popup-card', `${V} card detail`);
      await shot(page, vp, '09-detail');
      await page.click('#detailClose');
      await page.waitForSelector('#detail', { state: 'hidden' });

      // Time Duel overlay (the help light-bulb) — the busiest popup: prompt,
      // two card faces and the progress dots.
      await page.click('#helpBtn');
      await page.waitForSelector('#duel:not([hidden])');
      await auditScene(page, `${V} duel popup`);
      await assertCentered(page, '#duel .popup-card', `${V} duel popup`);
      await shot(page, vp, '08b-duel');
      await page.click('#duelQuit');
      await page.waitForSelector('#duel', { state: 'hidden' });

      // Confirm dialog (restart asks first) — the smallest popup, and the one
      // whose actions row must stay reachable.
      await page.click('#restartBtn');
      await page.waitForSelector('#confirm:not([hidden])');
      await auditScene(page, `${V} confirm popup`);
      await assertCentered(page, '#confirm .popup-card', `${V} confirm popup`);
      await shot(page, vp, '08c-confirm');
      await page.click('#confirmNo');
      await page.waitForSelector('#confirm', { state: 'hidden' });

      // Win overlay — the tallest overlay (timeline recap + stars + actions).
      const route = solve(await page.evaluate(() => window.bhqTest.state()));
      let st = await page.evaluate(() => window.bhqTest.state());
      for (const cell of route) {
        await page.keyboard.press(ARROW[stepToDir(eng, st, cell)]);
        st = eng.slideTap(st, cell).cells;
      }
      await page.waitForSelector('#win:not([hidden])');
      await auditScene(page, `${V} win`);
      await assertCentered(page, '.win-card', `${V} win`);
      await assertScrollsToEnd(page, '.win-card', '.win-actions', `${V} win`);
      await shot(page, vp, '10-win');

      assert.deepEqual(page.__errors, [], `${V} campaign 3x3 + overlays: no page errors`);
      await page.context().close();
    }

    // --- 3. Campaign board 6×6 — the widest/tallest board -------------------
    {
      const page = await scenePage(browser, vp);
      await page.goto(BUILT_URL + '?level=9&type=slide', { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => window.bhqTest && window.bhqTest.state().length === 36);
      await auditScene(page, `${V} board 6x6`);
      await assertCentered(page, '#board', `${V} board 6x6`);
      await assertNoOverlap(page, ['.hud-info', '.icon-bar'], `${V} board 6x6`);
      await assertNoOverlap(page, ['.hud', '#board'], `${V} board 6x6`);
      // The 44px touch floor survives a short landscape window (spec/05).
      const minTile = await page.evaluate(() => Math.min(...Array.from(
        document.querySelectorAll('#board button.tile')).map((b) => {
        const r = b.getBoundingClientRect();
        return Math.min(r.width, r.height);
      })));
      assert.ok(minTile >= 44, `${V} board 6x6: tiles keep the 44px touch floor (got ${Math.round(minTile)})`);
      await shot(page, vp, '11-board-6x6');
      assert.deepEqual(page.__errors, [], `${V} campaign 6x6: no page errors`);
      await page.context().close();
    }

    // --- 4. Daily ------------------------------------------------------------
    {
      const page = await scenePage(browser, vp);
      await page.goto(BUILT_URL, { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('#menu:not([hidden])');
      await page.click('#menuDaily');
      await page.waitForFunction(() => window.bhqTest && window.bhqTest.state().length > 0);
      if (await page.locator('#tutorial').isVisible()) {
        await page.click('#tutorialNext');
        await page.waitForSelector('#tutorial', { state: 'hidden' });
      }
      await auditScene(page, `${V} daily`);
      await assertCentered(page, '#board', `${V} daily`);
      await assertNoOverlap(page, ['.hud-info', '.icon-bar'], `${V} daily`);
      await shot(page, vp, '12-daily');
      assert.deepEqual(page.__errors, [], `${V} daily: no page errors`);
      await page.context().close();
    }

    // --- 5. Kids theme: menu + board (the busiest HUD — board bunny) --------
    {
      const page = await scenePage(browser, vp);
      await page.goto(BUILT_URL, { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('#menu:not([hidden])');
      await page.click('#chooseKids');
      await page.waitForFunction(() => window.bhqTest.theme() === 'kids');
      await auditScene(page, `${V} kids menu`);
      await assertCentered(page, '.menu-cards', `${V} kids menu`);
      await assertNoOverlap(page, ['#menuTitle', '#menuChoice', '#menuType', '.menu-cards', '.menu-icons', '#menuBunny', '.menu-footer'], `${V} kids menu`);
      await shot(page, vp, '13-kids-menu');

      await page.click('#menuCampaign');
      await page.waitForSelector('#chapters:not([hidden])');
      await page.click('.chapter-card[data-chapter="1"]');
      await page.waitForSelector('#levels:not([hidden])');
      await page.click('.level-node:not([disabled])');
      await page.waitForFunction(() => window.bhqTest && window.bhqTest.state().length > 0);
      if (await page.locator('#tutorial').isVisible()) {
        await page.click('#tutorialNext');
        await page.waitForSelector('#tutorial', { state: 'hidden' });
      }
      await auditScene(page, `${V} kids board`);
      await assertCentered(page, '#board', `${V} kids board`);
      await assertNoOverlap(page, ['.hud-info', '.icon-bar'], `${V} kids board`);
      await shot(page, vp, '14-kids-board');
      assert.deepEqual(page.__errors, [], `${V} kids: no page errors`);
      await page.context().close();
    }
  }
  console.log('ok 1 - landscape ' + VIEWPORTS.map((v) => v.tag).join(' + ') +
    ': menu family, boards, daily, kids and every overlay stay reachable, centred, un-clipped and error-free');

  // --- 6. Edge-to-edge: viewport-fit=cover + safe-area padding --------------
  // env(safe-area-inset-*) is always 0 in a desktop browser and is unobservable
  // from script, so the CSS routes it through --sa-* custom properties. Override
  // those with a fat inset and prove the chrome actually moves inward — the
  // property indirection is exactly what makes the edge-to-edge contract testable.
  {
    const INSET = 34;
    const vp = VIEWPORTS[0];
    const page = await scenePage(browser, vp);
    await page.addInitScript((px) => {
      window.addEventListener('DOMContentLoaded', () => {
        const s = document.createElement('style');
        s.textContent = `:root{--sa-t:${px}px;--sa-r:${px}px;--sa-b:${px}px;--sa-l:${px}px;}`;
        document.head.appendChild(s);
      });
    }, INSET);

    // The meta must opt in, or Android letterboxes the app instead of painting
    // behind the system bars.
    await page.goto(BUILT_URL, { waitUntil: 'domcontentloaded' });
    const viewportMeta = await page.getAttribute('meta[name="viewport"]', 'content');
    assert.match(viewportMeta, /viewport-fit\s*=\s*cover/, 'viewport meta opts into viewport-fit=cover');

    await page.waitForSelector('#menu:not([hidden])');
    const pad = (sel) => page.evaluate((s) => {
      const cs = getComputedStyle(document.querySelector(s));
      return {
        t: parseFloat(cs.paddingTop), r: parseFloat(cs.paddingRight),
        b: parseFloat(cs.paddingBottom), l: parseFloat(cs.paddingLeft)
      };
    }, sel);
    // Every fixed/absolute chrome layer pays the inset out of its own padding.
    for (const sel of ['#menu', '#splash']) {
      const p = await pad(sel);
      for (const side of ['t', 'r', 'b', 'l']) {
        assert.ok(p[side] >= INSET,
          `${sel} padding-${side} absorbs the safe-area inset (got ${p[side]}px, need >= ${INSET})`);
      }
    }
    // …and nothing lands inside the inset band.
    const menuBox = await page.evaluate(() => {
      const r = document.querySelector('.menu-cards').getBoundingClientRect();
      return { left: r.left, right: r.right, vw: window.innerWidth };
    });
    assert.ok(menuBox.left >= INSET - 1 && menuBox.right <= menuBox.vw - INSET + 1,
      'the menu column clears the left/right safe-area bands');
    await auditScene(page, 'edge-to-edge menu');
    await shot(page, vp, '15-safearea-menu');

    // Game screen: <main>'s padding carries the insets, and the board's size
    // budget subtracts them, so no tile hides under a cutout or gesture bar.
    await page.goto(BUILT_URL + '?level=9&type=slide', { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.bhqTest && window.bhqTest.state().length === 36);
    const mainPad = await pad('main');
    for (const side of ['t', 'r', 'b', 'l']) {
      assert.ok(mainPad[side] >= INSET,
        `main padding-${side} absorbs the safe-area inset (got ${mainPad[side]}px)`);
    }
    const board = await page.evaluate(() => {
      const r = document.querySelector('#board').getBoundingClientRect();
      const h = document.querySelector('.hud').getBoundingClientRect();
      return { left: r.left, right: r.right, hudTop: h.top, vw: window.innerWidth };
    });
    assert.ok(board.left >= INSET - 1 && board.right <= board.vw - INSET + 1,
      `the board clears the left/right safe-area bands (${Math.round(board.left)}…${Math.round(board.right)} of ${board.vw})`);
    assert.ok(board.hudTop >= INSET - 1,
      `the HUD clears the top safe-area band (top ${Math.round(board.hudTop)})`);
    await auditScene(page, 'edge-to-edge board');
    await shot(page, vp, '16-safearea-board');

    // EVERY overlay and menu-family screen, not just the ones a scene walk
    // happens to open: padding is a static computed value, so it can be read
    // straight off the hidden containers, and reading them ALL is what makes
    // criterion #19's "every overlay" claim true rather than a sample.
    const CHROME = ['#menu', '#chapters', '#levels', '#freeplay', '#splash',
      '#win', '#tutorial', '#rules', '#settings', '#detail', '#duel', '#confirm'];
    for (const sel of CHROME) {
      const p = await pad(sel);
      for (const side of ['t', 'r', 'b', 'l']) {
        assert.ok(p[side] >= INSET,
          `${sel} padding-${side} absorbs the safe-area inset (got ${p[side]}px, need >= ${INSET})`);
      }
    }
    // …and one opened for real, to prove the computed value is also the used one.
    await page.click('#rulesBtn');
    await page.waitForSelector('#rules:not([hidden])');
    const rulesCard = await page.evaluate(() => {
      const r = document.querySelector('#rules .popup-card').getBoundingClientRect();
      return { top: r.top, left: r.left, right: r.right, bottom: r.bottom,
        vw: window.innerWidth, vh: window.innerHeight };
    });
    assert.ok(rulesCard.top >= INSET - 1 && rulesCard.left >= INSET - 1 &&
      rulesCard.right <= rulesCard.vw - INSET + 1 && rulesCard.bottom <= rulesCard.vh - INSET + 1,
      'an opened popup card sits entirely inside the safe-area box');
    await auditScene(page, 'edge-to-edge rules popup');
    assert.deepEqual(page.__errors, [], 'edge-to-edge: no page errors');
    await page.context().close();
  }
  console.log('ok 2 - edge-to-edge: viewport-fit=cover + every fixed/absolute chrome layer pads itself with the safe-area insets');

  // --- 7. Worst case: a very short free-form window AND fat insets ----------
  // The splash caps its logo at 52dvh, so it fits every viewport above on its
  // own — this combination is what actually drives it past the fold, and so what
  // proves the splash scrolls (auto margins) instead of clipping its own top.
  // Same for the win overlay, the tallest card in the game.
  {
    const INSET = 34;
    const vp = { w: 640, h: 240, tag: '640x240+inset' };
    const page = await scenePage(browser, vp, { splash: true });
    await page.addInitScript((px) => {
      window.addEventListener('DOMContentLoaded', () => {
        const s = document.createElement('style');
        s.textContent = `:root{--sa-t:${px}px;--sa-r:${px}px;--sa-b:${px}px;--sa-l:${px}px;}`;
        document.head.appendChild(s);
      });
    }, INSET);

    await openHeldSplash(page, BUILT_URL, '640x240+inset splash');
    await auditScene(page, '640x240+inset splash');
    const sp = await page.evaluate(() => {
      const s = document.getElementById('splash');
      const img = s.querySelector('img');
      return { overflowed: s.scrollHeight > s.clientHeight + 1, scrolls: getComputedStyle(s).overflowY,
        imgTop: img.getBoundingClientRect().top - s.getBoundingClientRect().top + s.scrollTop };
    });
    assert.ok(sp.overflowed, 'the stress case genuinely overflows the splash (else it proves nothing)');
    assert.match(sp.scrolls, /auto|scroll/, 'an overflowing splash is scrollable');
    assert.ok(sp.imgTop >= -1, `the splash logo stays reachable when it overflows (top ${Math.round(sp.imgTop)})`);
    await shot(page, vp, '17-stress-splash');
    await releaseSplash(page, '640x240+inset splash');
    assert.deepEqual(page.__errors, [], 'stress splash: no page errors');
    await page.context().close();
  }
  console.log('ok 3 - worst case (640x240 + 34px insets): the splash overflows, scrolls, and keeps its logo reachable');

  console.log('e2e-landscape: all green');
} finally {
  await browser.close();
}
