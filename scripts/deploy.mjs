/* Per-version deploy: copy the built single-file artifact + the runtime assets/ tree into
   deploy/<version>/ and point deploy/latest/ at it. Local-only — no PR, no remote
   (see docs/ship-deploy-workflow.md). Idempotent: re-running for the same version wipes
   and rewrites the folder cleanly. Run after a passing `npm run build` (bump -> build -> deploy).

   History Quest serves card/bunny/brand images from assets/ relative to index.html
   (e.g. assets/cards/<id>.webp; tree renamed from art/ in T-056), so the runnable folder
   must carry assets/ minus authoring files. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const PKG = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const VERSION = PKG.version;

const DEPLOY = path.join(ROOT, 'deploy');
const DEST = path.join(DEPLOY, VERSION);
const LATEST = path.join(DEPLOY, 'latest');

// Top-level files copied verbatim into every version folder. dict-*.md are inlined into
// index.html at build time (window.BHQ_DICTS), but ship as source-of-truth references.
// Cloudflare Pages hosting (series-conventions §7): no netlify.toml / .nojekyll / GitHub Pages.
// Custom response headers live in a Cloudflare `_headers` file at the repo root (T-057) — carried
// into the snapshot for parity (file:// ignores it; Cloudflare reads it only at the repo root).
// skip-missing tolerates sidecars (sw.js/manifest/_headers) that may not be present in every build.
const FILES = ['index.html', 'dict-da-dk.md', 'dict-en-us.md', 'dict-de-de.md',
  'manifest.webmanifest', 'sw.js', '_headers', 'privacy.html', 'terms.html'];

// assets/ entries that are authoring-only (image-generation inputs / reference shots / the
// heavy card masters) — never referenced by the running game, so they stay out of the deploy
// folder. Everything else under assets/ (brand/, cards/, bunny/, …) is a runtime asset and ships.
//   - card-masters/     : the 1024px PNG card masters (T-094) — the game loads the 512px WebP
//                         under cards/; the masters are git-tracked but far too heavy to ship.
//   - card-markers.json : provenance sidecar consumed only by the build/validate tooling.
// These names live only at the TOP level of assets/, so `skip` is applied to the first readdir
// and intentionally not threaded into the recursion (a nested file that happened to share a
// name must still ship).
const ART_AUTHORING = new Set(['assets.json', 'style.md', 'reference', 'card-masters', 'card-markers.json']);

function copyDirRecursive(src, dst, skip) {
  fs.mkdirSync(dst, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    if (skip && skip.has(entry.name)) continue;
    const s = path.join(src, entry.name), d = path.join(dst, entry.name);
    if (entry.isDirectory()) copyDirRecursive(s, d); // no `skip`: top-level-only filter, by design
    else fs.copyFileSync(s, d);
  }
}

// Refuse to deploy a stale build: build.mjs stamps package.json's version into index.html
// as window.BHQ_VERSION. If it lags package.json, the build ran before the bump — rebuild
// before deploying (bump -> build -> deploy).
function assertFreshBuild() {
  const idxPath = path.join(ROOT, 'index.html');
  if (!fs.existsSync(idxPath)) {
    console.error('deploy: ABORT — index.html missing. Run `npm run build` first.');
    process.exit(1);
  }
  const idx = fs.readFileSync(idxPath, 'utf8');
  if (!idx.includes(`window.BHQ_VERSION = "${VERSION}"`)) {
    console.error(`deploy: ABORT — index.html not stamped with v${VERSION}. ` +
      'Run `npm run build` after bumping (bump -> build -> deploy).');
    process.exit(1);
  }
}

function deploy() {
  assertFreshBuild();
  // Truly idempotent: wipe the version folder first so a re-run can't leave stale files
  // (e.g. an asset removed since the last deploy of this version). DEST is a plain directory.
  fs.rmSync(DEST, { recursive: true, force: true });
  fs.mkdirSync(DEST, { recursive: true });

  let copied = 0;
  for (const f of FILES) {
    const src = path.join(ROOT, f);
    if (fs.existsSync(src)) { fs.copyFileSync(src, path.join(DEST, f)); copied++; }
    else console.warn(`deploy: skip missing ${f}`);
  }

  // Ship the runtime assets/ tree (brand logos, card art, bunny sheet) minus authoring inputs.
  const artSrc = path.join(ROOT, 'assets');
  if (fs.existsSync(artSrc) && fs.statSync(artSrc).isDirectory()) {
    copyDirRecursive(artSrc, path.join(DEST, 'assets'), ART_AUTHORING);
    copied++;
  }

  fs.writeFileSync(path.join(DEST, 'version.txt'), VERSION + '\n', 'utf8');

  // Re-point deploy/latest at this version as a PLAIN COPY (not a junction/symlink). This
  // avoids the Windows symlink-staging hazard (deploy/latest captured as git mode 120000)
  // and matches docs/ship-deploy-workflow.md ("prefer a plain copy over a junction/symlink").
  // Idempotent: remove any prior latest (file, dir, or stale link) first.
  try { fs.rmSync(LATEST, { recursive: true, force: true }); } catch { /* nothing there */ }
  copyDirRecursive(DEST, LATEST);

  console.log(`deploy: v${VERSION} -> deploy/${VERSION}/ (${copied} items), latest=copy`);
}

deploy();
