// T-002 build pipeline tests: the engine-anchor contract in the readable source,
// DOM-free purity of the engine region, and the src → obfuscated index.html build.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { REPO, SRC_PATH, BUILT_PATH, engineSource, extractEngine } from './helpers.mjs';
import { cardImgPath, loadCatalog } from '../scripts/lib/catalog.mjs';
import { EVENTS_DIR } from './helpers.mjs';

test('src has exactly one engine anchor pair, START before END', () => {
  const html = fs.readFileSync(SRC_PATH, 'utf8');
  for (const marker of ['@@ENGINE_START@@', '@@ENGINE_END@@']) {
    const first = html.indexOf(marker);
    assert.ok(first >= 0, `missing ${marker}`);
    assert.equal(html.indexOf(marker, first + 1), -1, `duplicate ${marker}`);
  }
  assert.ok(html.indexOf('@@ENGINE_START@@') < html.indexOf('@@ENGINE_END@@'),
    'START anchor must precede END anchor');
});

test('engine region references no browser globals or nondeterminism sources', () => {
  // The engine must stay evaluable in plain Node (CLAUDE.md invariant) AND be
  // deterministic: same seed => same board, so no wall clock, no Math.random,
  // no timers (T-004 hardening). Scan the region for forbidden tokens; comments
  // inside the region are worded to avoid these words, so a hit is real code
  // (or a comment that should be fixed).
  const forbidden = /\b(document|window|localStorage|sessionStorage|navigator|location|alert|fetch|XMLHttpRequest|requestAnimationFrame|Date|setTimeout|setInterval)\b|Math\.random/;
  const m = engineSource().match(forbidden);
  assert.equal(m, null, m && `forbidden token "${m[0]}" inside the engine region`);
});

test('engine region evaluates in Node and exposes the stub API', () => {
  const eng = extractEngine();
  assert.deepEqual(eng.GRID_SIZES, [3, 4, 5, 6]);
  assert.deepEqual(eng.solvedBoard(3), [0, 1, 2, 3, 4, 5, 6, 7, 8]);
  assert.equal(eng.solvedBoard(6).length, 36);
  // Blank tile id is n*n-1 and sits last (bottom-right) in the solved state.
  assert.equal(eng.solvedBoard(4)[15], 15);
});

test('build runs green and emits an obfuscated single-file index.html', () => {
  const stdout = execFileSync(process.execPath, ['build.mjs'], { cwd: REPO, encoding: 'utf8' });
  assert.match(stdout, /wrote index\.html/);

  const built = fs.readFileSync(BUILT_PATH, 'utf8');
  const pkg = JSON.parse(fs.readFileSync(path.join(REPO, 'package.json'), 'utf8'));
  assert.ok(built.includes(`window.BHQ_VERSION = "${pkg.version}"`), 'version tag injected');
  assert.ok(built.includes("<title>Time Tiles</title>"), 'title present');
  assert.ok(built.includes('rel="manifest"'), 'PWA manifest is linked in the built page');

  // T-052: the PWA manifest carries the brand name "Time Tiles" (untranslated).
  const manifest = JSON.parse(fs.readFileSync(path.join(REPO, 'manifest.webmanifest'), 'utf8'));
  assert.equal(manifest.name, 'Time Tiles', 'manifest name is the brand name');
  assert.equal(manifest.short_name, 'Time Tiles', 'manifest short_name is the brand name');

  // T-055: the manifest version is generated from package.json, so it can't drift
  // (it had gone stale at 0.1.0). Every icon it points at must exist on disk.
  assert.equal(manifest.version, pkg.version, 'manifest version tracks package.json');
  assert.ok(Array.isArray(manifest.icons) && manifest.icons.length >= 3, 'manifest lists icons');
  for (const i of manifest.icons) {
    assert.ok(fs.existsSync(path.join(REPO, i.src)), `manifest icon exists on disk: ${i.src}`);
  }

  // Obfuscation smoke: comments (incl. the anchor markers) are stripped and
  // top-level identifiers renamed, so the readable engine never ships.
  assert.ok(!built.includes('@@ENGINE_START@@'), 'source comments must not survive the build');
  assert.ok(!built.includes('solvedBoard'), 'top-level identifiers must be renamed');

  // Single-file contract: no external scripts, no runtime fetches (spec/00).
  assert.ok(!/<script[^>]*\bsrc\s*=/i.test(built), 'no external <script src>');
});

test('minified CSS keeps the whitespace calc() requires around + (T-096)', () => {
  // CSS demands whitespace on BOTH sides of `+`/`-` inside calc()/min()/max()/
  // clamp(). The minifier used to strip it as if `+` were the adjacent-sibling
  // combinator, turning `calc(30px + var(--sa-t))` into the parse error
  // `calc(30px+var(--sa-t))` — the declaration is then DROPPED, which is how the
  // safe-area padding computed to 0 in the built page while the source read
  // correctly. Every `+` in this project's CSS is a calc operator, so the
  // invariant is simply: no `+` may touch a non-space character.
  const built = fs.readFileSync(BUILT_PATH, 'utf8');
  const styleM = built.match(/<style>([\s\S]*?)<\/style>/i);
  assert.ok(styleM, 'built page has a <style> block');
  const css = styleM[1];
  const glued = css.match(/\S\+|\+\S/g);
  assert.equal(glued, null,
    `every + must stay whitespace-separated (found ${glued && glued.join(', ')})`);
  // And the safe-area declarations themselves survive minification intact.
  assert.match(css, /padding:calc\(30px \+ var\(--sa-t\)\)/, 'the .menu safe-area padding survives minification');
  assert.match(css, /--sa-t:env\(safe-area-inset-top,\s*0px\)/, 'the --sa-t custom property ships');
});

test('build is byte-reproducible: two consecutive builds match (T-039)', () => {
  // The obfuscator's fixed seed must pin its PRNG (string-array shuffle + hex
  // identifier names) so unchanged source yields the identical artifact. Without
  // it, every build/test run drew fresh random layout and dirtied the committed
  // index.html (B-001). Build twice and compare the bytes.
  execFileSync(process.execPath, ['build.mjs'], { cwd: REPO, encoding: 'utf8' });
  const first = fs.readFileSync(BUILT_PATH);
  execFileSync(process.execPath, ['build.mjs'], { cwd: REPO, encoding: 'utf8' });
  const second = fs.readFileSync(BUILT_PATH);
  assert.ok(first.equals(second), 'two consecutive builds must be byte-identical');
});

test('build does not mutate the on-disk index.html (T-039)', () => {
  // The dirty-tree symptom of B-001: a build (or `npm test`, which shells out to
  // build.mjs) used to leave the working tree modified. Snapshot the current
  // artifact, rebuild, and assert the bytes are unchanged. Gate-safe — it never
  // consults git HEAD, so it stays green pre-commit (the committed artifact is a
  // fresh build by the project's commit rule; an earlier suite test rebuilds it
  // first, so the snapshot reflects a current build regardless of commit state).
  const before = fs.readFileSync(BUILT_PATH);
  execFileSync(process.execPath, ['build.mjs'], { cwd: REPO, encoding: 'utf8' });
  const after = fs.readFileSync(BUILT_PATH);
  assert.ok(before.equals(after), 'rebuilding must not change index.html on disk');
});

test('build generates a versioned sw.js whose precache is the shell and resolves on disk (T-055)', () => {
  execFileSync(process.execPath, ['build.mjs'], { cwd: REPO, encoding: 'utf8' });
  const pkg = JSON.parse(fs.readFileSync(path.join(REPO, 'package.json'), 'utf8'));
  const sw = fs.readFileSync(path.join(REPO, 'sw.js'), 'utf8');

  // Cache name is single-sourced from the version, so a release invalidates the old cache.
  assert.ok(sw.includes(`const CACHE = "tt-${pkg.version}";`), 'sw cache name is version-stamped');

  const m = sw.match(/const PRECACHE = (\[[^\]]*\]);/);
  assert.ok(m, 'sw exposes a PRECACHE array');
  const precache = JSON.parse(m[1]);

  // Shell + always-ship asset subtrees only — never the 341-card art tree, never the
  // 1024px authoring master (those would bloat the atomic install / fail on one 404).
  assert.ok(precache.includes('index.html') && precache.includes('manifest.webmanifest'),
    'precache carries the HTML shell');
  for (const p of precache) {
    assert.ok(!p.startsWith('assets/cards/') && !p.startsWith('assets/bunny/') && !p.startsWith('assets/ui/'),
      `precache is shell-only, not runtime art: ${p}`);
    assert.ok(p !== 'assets/icons/icon-master.png', 'authoring master is not precached');
    // "Cannot drift": every precached path (bar the "./" root alias) resolves to a real file.
    if (p !== './') assert.ok(fs.existsSync(path.join(REPO, p)), `precache path resolves on disk: ${p}`);
  }
  // The PWA icons + brand logos ARE part of the shell.
  assert.ok(precache.some((p) => p.startsWith('assets/icons/')), 'icons precached');
  assert.ok(precache.some((p) => p.startsWith('assets/brand/')), 'brand logos precached');
});

test('build sidecars (sw.js + manifest) are byte-reproducible (T-055)', () => {
  execFileSync(process.execPath, ['build.mjs'], { cwd: REPO, encoding: 'utf8' });
  const sw1 = fs.readFileSync(path.join(REPO, 'sw.js'));
  const mf1 = fs.readFileSync(path.join(REPO, 'manifest.webmanifest'));
  execFileSync(process.execPath, ['build.mjs'], { cwd: REPO, encoding: 'utf8' });
  assert.ok(sw1.equals(fs.readFileSync(path.join(REPO, 'sw.js'))), 'sw.js byte-identical across builds');
  assert.ok(mf1.equals(fs.readFileSync(path.join(REPO, 'manifest.webmanifest'))), 'manifest byte-identical across builds');
});

test('build inlines the runtime catalog and dicts (T-008)', () => {
  const built = fs.readFileSync(BUILT_PATH, 'utf8');

  const catM = built.match(/window\.BHQ_CATALOG = (\[.*?\]);window\.BHQ_DICTS/s);
  assert.ok(catM, 'BHQ_CATALOG assignment present');
  const catalog = JSON.parse(catM[1]);
  assert.equal(catalog.length, 331, 'all 331 events inlined');
  // Authored catalog carries `theme` (needed to derive the kids path); the runtime
  // object does not, so compare the inlined `img` against the FULL event by id.
  const byId = loadCatalog(EVENTS_DIR).byId;
  // Runtime fields only — scene (image prompt) and tags (future filters) are
  // authoring data and must not ship (DEC-019). `img` (T-051) is the per-pool
  // card path, single-sourced from cardImgPath so the runtime src can't drift
  // from the manifest `file`.
  for (const e of catalog) {
    assert.deepEqual(Object.keys(e).sort(),
      ['category', 'id', 'img', 'precision', 'sub', 'title', 'year'],
      `runtime fields only on ${e.id}`);
    assert.deepEqual(Object.keys(e.title).sort(), ['da', 'de', 'en']);
    assert.equal(e.img, cardImgPath(byId[e.id]), `inlined img matches the shared path on ${e.id}`);
  }

  const dictM = built.match(/window\.BHQ_DICTS = (\{.*?\});<\/script>/s);
  assert.ok(dictM, 'BHQ_DICTS assignment present');
  const dicts = JSON.parse(dictM[1]);
  assert.deepEqual(Object.keys(dicts).sort(), ['da-DK', 'de-DE', 'en-US']);
  assert.equal(dicts['en-US']['win.title'], 'Well done!');

  // The inlined JSON must not be able to close the script tag early.
  assert.ok(!catM[1].includes('</'), 'catalog JSON escapes "<"');
  assert.ok(!dictM[1].includes('</'), 'dicts JSON escapes "<"');
});
