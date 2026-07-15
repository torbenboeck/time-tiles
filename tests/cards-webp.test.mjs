// T-094 card-image weight: the shipped cards are light 512px WebP and the heavy
// 1024px PNG masters are preserved in the git-tracked authoring tree. These guards
// pin the acceptance so a regression (a stray PNG shipping, a lost master, a
// placeholder leaking, or the tree ballooning) fails the build, not a play-test.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { REPO } from './helpers.mjs';
import { loadCatalog, cardImgPath } from '../scripts/lib/catalog.mjs';

const cat = loadCatalog();
const CARD_SIZE_BUDGET_MB = 60; // acceptance ceiling; actual is ~33 MB at 512/q82

// The 1024px master lives under the authoring tree, mirroring the shipped per-pool path.
function masterRel(ev) {
  return cardImgPath(ev)
    .replace(/^assets\/cards\//, 'assets/card-masters/')
    .replace(/\.webp$/, '.png');
}

// Minimal header readers (no deps) — dimensions only.
function pngSize(buf) {
  assert.equal(buf.toString('latin1', 12, 16), 'IHDR', 'PNG IHDR');
  return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
}
function webpSize(buf) {
  assert.equal(buf.toString('latin1', 0, 4), 'RIFF', 'WebP RIFF');
  assert.equal(buf.toString('latin1', 8, 12), 'WEBP', 'WebP fourCC');
  assert.equal(buf.toString('latin1', 12, 16), 'VP8 ', 'Pillow emits simple lossy VP8');
  return { w: buf.readUInt16LE(26) & 0x3fff, h: buf.readUInt16LE(28) & 0x3fff };
}

test('every catalog card ships a 512px WebP on disk (T-094)', () => {
  for (const e of cat.events) {
    const rel = cardImgPath(e);
    assert.match(rel, /\.webp$/, `shipped path is WebP: ${rel}`);
    const abs = path.join(REPO, rel);
    assert.ok(fs.existsSync(abs), `shipped card exists: ${rel}`);
    const { w, h } = webpSize(fs.readFileSync(abs));
    assert.equal(`${w}x${h}`, '512x512', `shipped card is 512x512: ${rel}`);
  }
});

test('every card keeps its 1024px PNG master in the authoring tree (T-094)', () => {
  for (const e of cat.events) {
    const rel = masterRel(e);
    const abs = path.join(REPO, rel);
    assert.ok(fs.existsSync(abs), `master preserved: ${rel}`);
    const { w, h } = pngSize(fs.readFileSync(abs));
    assert.equal(`${w}x${h}`, '1024x1024', `master is the 1024px original: ${rel}`);
  }
});

test('shipped card tree is under the weight budget (T-094)', () => {
  let bytes = 0;
  const walk = (dir) => {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, ent.name);
      if (ent.isDirectory()) walk(p);
      else bytes += fs.statSync(p).size;
    }
  };
  walk(path.join(REPO, 'assets', 'cards'));
  const mb = bytes / (1024 * 1024);
  assert.ok(mb <= CARD_SIZE_BUDGET_MB, `shipped cards ${mb.toFixed(1)} MB must be <= ${CARD_SIZE_BUDGET_MB} MB`);
});

test('marker sidecar covers every card, none a placeholder (T-094 / DEC-116)', () => {
  const side = JSON.parse(fs.readFileSync(path.join(REPO, 'assets', 'card-markers.json'), 'utf8'));
  assert.equal(side.size, '512x512', 'sidecar records the shipped edge');
  for (const e of cat.events) {
    const m = side.cards[e.id];
    assert.ok(m && typeof m.art === 'string', `marker present for ${e.id}`);
    assert.notEqual(m.art, 'placeholder', `no placeholder art ships: ${e.id}`);
  }
  // The gate is only meaningful if the manifest carries the marker too.
  const manifest = JSON.parse(fs.readFileSync(path.join(REPO, 'assets', 'assets.json'), 'utf8'));
  for (const a of manifest.assets) {
    if (a.file && a.file.startsWith('assets/cards/')) {
      assert.equal(a.art, 'real', `manifest card marked real: ${a.file}`);
      assert.equal(a.size, '512x512', `manifest card size is 512: ${a.file}`);
    }
  }
});

test('shipped cards are all byte-distinct (T-065 dup-hash gate on the WebP tree)', () => {
  const seen = new Map();
  for (const e of cat.events) {
    const h = crypto.createHash('md5').update(fs.readFileSync(path.join(REPO, cardImgPath(e)))).digest('hex');
    assert.ok(!seen.has(h), `distinct image: ${e.id} vs ${seen.get(h)}`);
    seen.set(h, e.id);
  }
});

test('deploy excludes the masters + marker sidecar from the shipped snapshot (T-094)', () => {
  const deploy = fs.readFileSync(path.join(REPO, 'scripts', 'deploy.mjs'), 'utf8');
  const m = deploy.match(/const ART_AUTHORING = new Set\(\[([^\]]*)\]\)/s);
  assert.ok(m, 'deploy.mjs exposes ART_AUTHORING');
  assert.match(m[1], /'card-masters'/, 'masters excluded from deploy');
  assert.match(m[1], /'card-markers\.json'/, 'marker sidecar excluded from deploy');
});
