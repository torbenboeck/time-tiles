// Store-screenshot shooter for Google Play (one-off tool, not part of the merge gate).
// Usage:  node scripts/shoot-store-screenshots.mjs
// Output: store-assets/screenshots/<device>/<locale>/<NN-scene>.png  (54 shots)
// Drives the BUILT artifact (index.html) exactly like the e2e harness: file:// URL,
// splash skipped, demo gate unlocked (store shots must show the FULL app).
/* global window, document, localStorage -- only used inside page.evaluate/addInitScript
   callbacks, which execute in the BROWSER context, not in Node */
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { REPO, BUILT_URL } from '../tests/helpers.mjs';

const OUT = path.join(REPO, 'store-assets', 'screenshots');
const LOCALES = [
  { tag: 'da-DK', dir: 'da' },
  { tag: 'en-US', dir: 'en' },
  { tag: 'de-DE', dir: 'de' }
];
// viewport (CSS px) × deviceScaleFactor = shipped pixels
const DEVICES = [
  { dir: 'phone',    width: 360, height: 640, dsf: 3 }, // 1080×1920 (9:16)
  { dir: 'tablet7',  width: 400, height: 640, dsf: 3 }, // 1200×1920
  { dir: 'tablet10', width: 400, height: 640, dsf: 4 }  // 1600×2560
];

const browser = await chromium.launch({ headless: true });

async function freshPage(localeTag, dev) {
  const ctx = await browser.newContext({
    locale: localeTag,
    viewport: { width: dev.width, height: dev.height },
    deviceScaleFactor: dev.dsf
  });
  const page = await ctx.newPage();
  await page.addInitScript(() => {
    window.BHQ_SKIP_SPLASH = true;
    try { localStorage.setItem('bhq-unlocked', '1'); } catch (e) { /* surfaced below */ }
  });
  await page.goto(BUILT_URL, { waitUntil: 'load' });
  await page.waitForSelector('#menu', { state: 'visible', timeout: 15000 });
  await dismissOverlays(page);
  return { ctx, page };
}

async function dismissOverlays(page) {
  for (const sel of ['#rulesClose', '#detailClose']) {
    const el = page.locator(sel);
    if (await el.isVisible().catch(() => false)) await el.click();
  }
  // tutorial/tips dialogs close on Escape; harmless when nothing is open
  await page.keyboard.press('Escape').catch(() => {});
  await page.waitForTimeout(200);
}

async function settleArt(page) {
  // wait for every visible card image to finish decoding, then a beat for fonts
  await page.waitForFunction(() => {
    const imgs = [...document.querySelectorAll('#board img.tile-art')];
    return imgs.every((i) => i.complete && i.naturalWidth > 0);
  }, { timeout: 20000 }).catch(() => {});
  await page.waitForTimeout(400);
}

async function pick(page, id, value) {
  // free-play pickers are chip BUTTON groups: click the chip carrying data-value.
  // Chips render async on first open — wait for them, then VERIFY the pick took.
  const chip = page.locator(`#${id} button.free-chip[data-value="${value}"]`).first();
  await chip.waitFor({ state: 'visible', timeout: 8000 });
  for (let attempt = 0; attempt < 2; attempt++) {
    await chip.click();
    await page.waitForTimeout(250);
    if ((await chip.getAttribute('aria-pressed')) === 'true') return;
  }
  throw new Error(`pick ${id}=${value} did not take (aria-pressed stayed false)`);
}

async function startFree(page, { theme, type, grid }) {
  await page.locator('#menuFreeplay').click();
  await page.waitForSelector('#freeplay', { state: 'visible' });
  if (theme) await pick(page, 'freeTheme', theme);
  if (type) await pick(page, 'freeType', type);
  if (grid) await pick(page, 'freeGrid', String(grid));
  await page.locator('#freeStart').click();
  await page.waitForSelector('#board button.tile', { state: 'visible', timeout: 15000 });
  await dismissOverlays(page);
  await settleArt(page);
}

async function fewMoves(page, n = 3) {
  // arrows act on the focused board; focus a tile first, and verify moves registered
  await page.locator('#board button.tile').first().focus();
  await page.waitForTimeout(300);
  for (let round = 0; round < 3; round++) {
    for (let i = 0; i < n; i++) {
      for (const key of ['ArrowLeft', 'ArrowUp', 'ArrowRight', 'ArrowDown']) {
        await page.keyboard.press(key);
        await page.waitForTimeout(120);
      }
    }
    const counter = await page.locator('#moveCounter').textContent().catch(() => '');
    if (!/(^|\D)0\s*$/.test((counter || '').trim())) break; // some moves landed
    await page.locator('#board button.tile').first().focus();
  }
  await page.evaluate(() => document.activeElement && document.activeElement.blur());
  await page.waitForTimeout(300);
}

const SCENES = [
  { name: '01-menu', run: async () => { /* menu is already showing */ } },
  { name: '02-board-slide', run: async (p) => { await startFree(p, { theme: 'adult', type: 'slide', grid: 4 }); await fewMoves(p, 2); } },
  { name: '03-card-detail', run: async (p) => {
      await startFree(p, { theme: 'adult', type: 'slide', grid: 4 });
      await p.locator('#board button.tile:not(.blank)').first().click();
      await p.waitForSelector('#detail', { state: 'visible', timeout: 8000 });
      await p.waitForTimeout(400);
    } },
  { name: '04-board-sort', run: async (p) => { await startFree(p, { theme: 'adult', type: 'linear', grid: 4 }); await p.waitForTimeout(400); } },
  { name: '05-kids-board', run: async (p) => { await startFree(p, { theme: 'kids', type: 'linear', grid: 3 }); await p.waitForTimeout(400); } },
  { name: '06-time-duel', run: async (p) => {
      await startFree(p, { theme: 'adult', type: 'slide', grid: 4 });
      await p.locator('#helpBtn').click();
      await p.waitForSelector('#duel', { state: 'visible', timeout: 8000 });
      await p.waitForTimeout(500);
    } }
];

let shot = 0, failed = [];
for (const dev of DEVICES) {
  for (const loc of LOCALES) {
    const dir = path.join(OUT, dev.dir, loc.dir);
    fs.mkdirSync(dir, { recursive: true });
    for (const scene of SCENES) {
      const { ctx, page } = await freshPage(loc.tag, dev);
      try {
        await scene.run(page);
        const file = path.join(dir, scene.name + '.png');
        await page.screenshot({ path: file });
        shot++;
        console.log('  ✓', path.relative(REPO, file));
      } catch (e) {
        failed.push(`${dev.dir}/${loc.dir}/${scene.name}: ${String(e).split('\n')[0]}`);
        console.error('  ✗', dev.dir, loc.dir, scene.name, String(e).split('\n')[0]);
      } finally {
        await ctx.close();
      }
    }
  }
}
await browser.close();
console.log(`\n${shot}/54 screenshots OK${failed.length ? `; ${failed.length} FAILED:\n  ` + failed.join('\n  ') : ' — all green.'}`);
process.exit(failed.length ? 1 : 0);
