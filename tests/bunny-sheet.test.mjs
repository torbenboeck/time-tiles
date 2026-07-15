// T-085 — bunny sprite sheet integrity. This asserts on the COMMITTED artifact,
// unconditionally and with no external toolchain (the CI is node-only), which is
// exactly why the coverage lives here rather than by shelling out to the Python
// crop tool: it guards the OUTCOME of every crop-script behaviour that matters
// for a shippable build — the crop ran (marker), the original `bhq-art=real`
// provider tag survived (the metadata-loss regression), the sheet is REAL art and
// never a `bhq-placeholder` (T-028's DONE-gate marker), and the three sources that
// must agree about the frame proportions (PNG dims ↔ manifest `size` ↔ CSS
// `aspect-ratio`) are consistent, so a future regeneration with different padding
// fails loudly here instead of silently re-squashing or shipping stale metadata.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { REPO } from './helpers.mjs';

// Minimal PNG walker: signature (8 B) then length/type/data/CRC chunks. Pulls
// IHDR dims and every tEXt keyword→value (latin1, NUL-separated).
function pngInfo(buf) {
  let o = 8;
  let width = 0, height = 0;
  const text = {};
  while (o + 8 <= buf.length) {
    const len = buf.readUInt32BE(o);
    const type = buf.toString('ascii', o + 4, o + 8);
    const data = buf.subarray(o + 8, o + 8 + len);
    if (type === 'IHDR') { width = data.readUInt32BE(0); height = data.readUInt32BE(4); }
    else if (type === 'tEXt') {
      const z = data.indexOf(0);
      if (z >= 0) text[data.toString('latin1', 0, z)] = data.toString('latin1', z + 1);
    } else if (type === 'IEND') break;
    o += 12 + len; // 4 length + 4 type + len data + 4 CRC
  }
  return { width, height, text };
}

test('T-085 bunny sheet: cropped, real art, dims consistent across PNG/manifest/CSS', () => {
  const sheetPath = path.join(REPO, 'assets', 'bunny', 'bunny-spritesheet.png');
  const { width, height, text } = pngInfo(fs.readFileSync(sheetPath));

  // The crop pass ran (marker stamped) and did NOT strip it into a placeholder.
  assert.equal(text['bhq-bunny-crop'], 'v1', 'sheet must carry the crop marker (crop-bunny-sheet.py ran)');
  assert.ok(!('bhq-placeholder' in text),
    'bunny sheet must be REAL art, never a bhq-placeholder — cropping one would erase T-028’s DONE-gate marker');
  // The crop must have PRESERVED the original provider/QA tag (it was dropped once
  // by a convert()-before-read bug; this guards that regression on the artifact).
  assert.equal(text['bhq-art'], 'real', 'crop must preserve the original bhq-art=real tEXt chunk');

  // Six frames in one row (the background-position 20/40/60/80/100 % math).
  assert.equal(width % 6, 0, `sheet width ${width} must divide into 6 frames`);
  const frameW = width / 6;

  // Manifest declares the ACTUAL dims (validate-assets enforces file==manifest;
  // this asserts the generator was re-run after the crop).
  const manifest = JSON.parse(fs.readFileSync(path.join(REPO, 'assets', 'assets.json'), 'utf8'));
  const entry = manifest.assets.find((a) => a.id === 'bunny-spritesheet');
  assert.ok(entry, 'manifest has a bunny-spritesheet entry');
  assert.equal(entry.size, `${width}x${height}`, 'manifest size must track the real sheet dims');

  // CSS holder aspect-ratio must equal the frame aspect, or the sprite squashes.
  const src = fs.readFileSync(path.join(REPO, 'src', 'index.src.html'), 'utf8');
  const m = src.match(/\.bunny\{[^}]*aspect-ratio:\s*(\d+)\s*\/\s*(\d+)/);
  assert.ok(m, '.bunny must declare an aspect-ratio (the un-squash lock)');
  assert.equal(`${m[1]}/${m[2]}`, `${frameW}/${height}`,
    `CSS aspect-ratio ${m[1]}/${m[2]} must equal the sheet frame aspect ${frameW}/${height} (T-085, no squash)`);
});
