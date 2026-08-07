/* Bunny's History Quest build (T-002, pattern from sibling bunnys-math-quest):
   src/index.src.html (readable source)  ->  index.html (obfuscated deploy artifact).
   - validates the @@ENGINE_START@@/@@ENGINE_END@@ anchors before doing anything else
   - minifies the <style> block
   - terser (mangle + compress) then javascript-obfuscator (moderate) on the <script>
   - reservedNames keep the test/e2e window API intact through obfuscation
   Edit src/index.src.html, never index.html. Run `npm run build` before committing runtime changes. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { minify } from 'terser';
import JavaScriptObfuscator from 'javascript-obfuscator';
import { loadCatalog, EVENTS_DIR, cardImgPath } from './scripts/lib/catalog.mjs';
import { loadDicts } from './scripts/lib/dicts.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.join(__dirname, 'src', 'index.src.html');
const OUT = path.join(__dirname, 'index.html');
const PKG = JSON.parse(fs.readFileSync(path.join(__dirname, 'package.json'), 'utf8'));
const VERSION = PKG.version;

// Identifiers that must survive obfuscation so tests + e2e can drive the game.
// Extend as the window test API grows (T-008 e2e onwards).
const RESERVED = ['BHQ_VERSION', 'BHQ_CATALOG', 'BHQ_DICTS', 'BHQ_SKIP_SPLASH', 'bhqTest'];

// Runtime-relevant catalog fields. `scene` (image-generation prompt) and `tags`
// (future content filters) are authoring data the game never reads — inlining
// them would bloat the single file for nothing (DEC-019). `img` (T-051) is the
// per-pool card path from the shared cardImgPath(): inlining the precomputed path
// (rather than re-deriving it in browser JS) keeps ONE definition of the folder
// convention, so the runtime image src can never drift from the manifest `file`.
function runtimeCatalog() {
  const { events } = loadCatalog(EVENTS_DIR); // throws on schema violations: bad data fails the build
  return events.map((e) =>
    ({ id: e.id, category: e.category, year: e.year, precision: e.precision,
       title: e.title, sub: e.sub, img: cardImgPath(e) }));
}

// Inline data as JSON inside a <script>. Escape "<" so no event title or dict
// string can ever form "</script>" and truncate the document.
function inlineJson(value) {
  return JSON.stringify(value).replace(/</g, '\\u003c');
}

const SEO_META = [
  '  <meta name="description" content="Time Tiles — a sliding-tile puzzle where illustrated historical-event cards must be arranged in chronological order. Three languages, mobile-first, no sign-up.">',
  '  <meta name="color-scheme" content="dark">',
  '  <meta property="og:title" content="Time Tiles">',
  '  <meta property="og:description" content="Slide history into order — a chronology puzzle for curious minds.">',
  '  <meta property="og:type" content="website">'
].join('\n');

// PWA sidecars (T-055, math-quest parity): manifest.webmanifest + sw.js are GENERATED
// here so the manifest version and the SW cache name / precache list are single-sourced
// from package.json + the shipped asset tree and can never drift. They were hand-written
// and had already gone stale (manifest "0.1.0" / cache "tt-0.1.0" vs the live app version).
// SW *registration* stays in index.src.html; only the sidecar files are emitted here.
const MANIFEST_OUT = path.join(__dirname, 'manifest.webmanifest');
const SW_OUT = path.join(__dirname, 'sw.js');

// The maskable/any PWA icons derived by the icon pipeline (T-024). A manifest that points
// at a missing icon is a store-review failure, so the build asserts they exist on disk.
const MANIFEST_ICONS = [
  { src: 'assets/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
  { src: 'assets/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
  { src: 'assets/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
];

function buildManifest() {
  for (const i of MANIFEST_ICONS) {
    if (!fs.existsSync(path.join(__dirname, i.src))) throw new Error(`build: manifest icon missing: ${i.src}`);
  }
  return JSON.stringify({
    name: 'Time Tiles',
    short_name: 'Time Tiles',
    description: 'A sliding-tile puzzle: arrange illustrated historical-event cards in chronological order.',
    lang: 'en',
    dir: 'ltr',
    start_url: './',
    scope: './',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#2a2016',
    theme_color: '#2a2016',
    categories: ['games', 'education'],
    icons: MANIFEST_ICONS,
    version: VERSION // non-standard member (ignored by browsers) — ties the manifest to the build
  }, null, 2) + '\n';
}

// App-SHELL precache, walked from the two always-ship asset subtrees (PWA icons + brand
// logos) plus the HTML shell — so adding/removing a logo or icon can't drift from what the
// SW caches. Card/bunny/ui art is deliberately EXCLUDED (DEC-102): with 341 card PNGs an
// atomic cache.addAll() would bloat the install and one 404 would fail the whole SW register;
// those are runtime-cached on first use by the fetch handler. Sorted → byte-reproducible.
function precacheList() {
  const files = ['./', 'index.html', 'manifest.webmanifest'];
  const SHELL_ASSET_DIRS = ['assets/icons', 'assets/brand'];
  const SKIP = new Set(['icon-master.png']); // 1024px authoring master, not a runtime shell asset
  for (const relDir of SHELL_ASSET_DIRS) {
    const abs = path.join(__dirname, relDir);
    if (!fs.existsSync(abs)) continue;
    const names = fs.readdirSync(abs, { withFileTypes: true })
      .filter((e) => e.isFile() && !SKIP.has(e.name))
      .map((e) => e.name)
      .sort();
    for (const name of names) files.push(relDir + '/' + name);
  }
  return files;
}

function buildServiceWorker(precache) {
  return `/* GENERATED by build.mjs (T-055) — do not edit. Cache-first PWA app shell,
   versioned by the package.json version so a release can't serve a stale cache. PRECACHE
   is the app shell only (HTML + PWA icons + brand logos); card art is runtime-cached on
   first play by the fetch handler below. */
const CACHE = "tt-${VERSION}";
const PRECACHE = ${JSON.stringify(precache)};
self.addEventListener("install", (e) => {
  // addAll is atomic: keep PRECACHE to files that always ship, or one 404 fails install.
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("tt-") && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET") return;
  e.respondWith(
    caches.match(e.request, { ignoreSearch: true })
      .then((hit) => hit || fetch(e.request).then((resp) => {
        if (resp && resp.ok && new URL(e.request.url).origin === self.location.origin) {
          const copy = resp.clone();
          caches.open(CACHE).then((c) => c.put(e.request, copy)).catch(() => {}); // quota/eviction must not surface
        }
        return resp;
      }))
      .catch(() => (e.request.mode === "navigate" ? caches.match("./") : Response.error()))
  );
});
`;
}

// NOTE `+` is deliberately NOT in the whitespace-stripping character class
// (T-096). CSS requires whitespace on BOTH sides of `+` (and `-`) inside
// calc()/min()/max()/clamp(); `calc(30px+var(--sa-t))` is a parse error, so the
// whole declaration is dropped — which is exactly how the safe-area padding
// silently computed to 0 in the built artifact while the readable source looked
// right. The only `+` in this project's CSS is a calc operator (no adjacent-
// sibling combinators, no :nth-child(2n+1)), so keeping its spaces costs a
// handful of bytes and removes a whole class of silent-corruption bugs.
// tests/build.test.mjs enforces the invariant on the minified output.
function minifyCss(css) {
  return css
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\s+/g, ' ')
    .replace(/\s*([{}:;,>~])\s*/g, '$1')
    .replace(/;}/g, '}')
    .trim();
}

// The engine anchors are a build-time contract: tests extract the DOM-free engine
// from the readable source by these markers, so a missing/misordered pair must
// fail the build, not silently ship.
function assertAnchors(js) {
  for (const marker of ['@@ENGINE_START@@', '@@ENGINE_END@@']) {
    const first = js.indexOf(marker);
    if (first < 0) throw new Error(`build: missing ${marker} anchor in source <script>`);
    if (js.indexOf(marker, first + 1) >= 0) throw new Error(`build: duplicate ${marker} anchor`);
  }
  if (js.indexOf('@@ENGINE_START@@') > js.indexOf('@@ENGINE_END@@')) {
    throw new Error('build: @@ENGINE_START@@ must precede @@ENGINE_END@@');
  }
}

async function build() {
  const src = fs.readFileSync(SRC, 'utf8');

  const styleM = src.match(/<style>([\s\S]*?)<\/style>/i);
  if (!styleM) throw new Error('build: no <style> block found in source');
  const minCss = minifyCss(styleM[1]);

  const scriptM = src.match(/<script>([\s\S]*?)<\/script>/i);
  if (!scriptM) throw new Error('build: no <script> block found in source');
  const rawJs = scriptM[1];
  assertAnchors(rawJs);

  const ter = await minify(rawJs, {
    compress: { passes: 2 },
    mangle: true,
    format: { comments: false }
  });
  if (ter.error) throw ter.error;

  const obf = JavaScriptObfuscator.obfuscate(ter.code, {
    // Fixed seed => byte-reproducible obfuscation (B-001/T-039): the obfuscator
    // otherwise draws on Math.random for string-array shuffling and hex identifier
    // names, so the same source produced a different index.html each run and a
    // build dirtied the committed artifact. A constant seed pins all that PRNG
    // state, so two builds of unchanged source are byte-identical. Bump the seed
    // only if you deliberately want fresh obfuscation layout.
    seed: 0x42424851, // "BBHQ"
    compact: true,
    stringArray: true,
    stringArrayThreshold: 0.75,
    stringArrayEncoding: ['base64'],
    identifierNamesGenerator: 'hexadecimal',
    controlFlowFlattening: false,
    deadCodeInjection: false,
    selfDefending: true,
    disableConsoleOutput: true,
    renameGlobals: true,
    reservedNames: RESERVED.map(n => '^' + n + '$')
  }).getObfuscatedCode();

  // Version + game data in one head-level tag, so both are defined before the
  // main <script> at the end of <body> runs. The readable source carries no
  // data (catalog/dicts stay single-sourced in data/ and dict-*.md); the UI
  // falls back to a dev placeholder when BHQ_CATALOG is absent.
  const versionTag = '\n  <script>window.BHQ_VERSION = "' + VERSION + '";' +
    'window.BHQ_CATALOG = ' + inlineJson(runtimeCatalog()) + ';' +
    'window.BHQ_DICTS = ' + inlineJson(loadDicts(__dirname)) + ';</script>';
  // NB: run the <script> replace BEFORE injecting the version <script> via the title,
  // so the non-greedy match consumes the (single) main script, not the version tag.
  const out = src
    .replace(/<style>[\s\S]*?<\/style>/i, () => '<style>' + minCss + '</style>')
    .replace(/<script>[\s\S]*?<\/script>/i, () => '<script>' + obf + '</script>')
    .replace(/<title>[\s\S]*?<\/title>/i, () => '<title>Time Tiles</title>\n' + SEO_META + versionTag);

  fs.writeFileSync(OUT, out, 'utf8');
  const kb = (Buffer.byteLength(out, 'utf8') / 1024).toFixed(1);
  console.log(`build: wrote index.html v${VERSION} (${kb} kB) — css ${minCss.length}b, js ${obf.length}b obfuscated, engine anchors OK`);

  // PWA sidecars — generated from package.json + the shipped asset tree so they can't drift.
  const precache = precacheList();
  fs.writeFileSync(MANIFEST_OUT, buildManifest(), 'utf8');
  fs.writeFileSync(SW_OUT, buildServiceWorker(precache), 'utf8');
  console.log(`build: wrote manifest.webmanifest + sw.js (cache tt-${VERSION}, ${precache.length} precached)`);
}

build().catch(e => { console.error('build failed:', e); process.exit(1); });
