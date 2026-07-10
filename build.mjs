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

function minifyCss(css) {
  return css
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\s+/g, ' ')
    .replace(/\s*([{}:;,>~+])\s*/g, '$1')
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
}

build().catch(e => { console.error('build failed:', e); process.exit(1); });
