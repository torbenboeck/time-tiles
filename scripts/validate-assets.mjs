#!/usr/bin/env node
// validate-assets.mjs — executable PASS/FAIL gate for the asset pipeline.
//
// Checks generated assets against the manifest so the art track has a hard gate, not a
// "looks fine" eyeball. Designed to be a verification.md Check: it prints a summary and
// exits non-zero on any failure.
//
// What it verifies per manifest entry:
//   - the output file exists (missing => FAIL, unless the entry is "pending": true)
//   - 2D PNG/WebP: dimensions match the declared "size" (when given)
//   - 2D sprites/ui/icons (or background:"transparent"): the image actually has alpha
//   - 3D: the file uses an allowed model extension
// Plus two release gates over the shipped card tree (T-094 / DEC-116) — the cards are
// WebP with no PNG tEXt chunks, so these run off the manifest + the raw bytes:
//   - no-placeholder: no card entry may carry art:"placeholder"
//   - dup-hash:       no two card files may be byte-identical (T-065)
//
// Node-only, zero dependencies (PNG/WebP headers parsed by hand).
//
// Usage:
//   node scripts/validate-assets.mjs [--manifest assets/assets.json] [--strict]
//   --strict  => "pending" 3D entries are treated as failures too (release gate).

import { readFile, access } from "node:fs/promises";
import { createHash } from "node:crypto";
import { extname } from "node:path";

const args = process.argv.slice(2);
let manifestPath = "assets/assets.json";
let strict = false;
for (let i = 0; i < args.length; i++) {
  if (args[i] === "--manifest") manifestPath = args[++i];
  else if (args[i] === "--strict") strict = true;
}

const TRANSPARENT_TYPES = new Set(["sprite", "sheet", "ui", "icon"]);
const MODEL_3D_EXTS = new Set([".glb", ".gltf", ".obj", ".fbx", ".usdz"]);

const exists = (p) => access(p).then(() => true, () => false);
const fails = [];
const warns = [];
// md5 -> [file, …] over the shipped card tree, for the T-065 dup-hash gate.
const cardHashes = new Map();

// A card entry is any 2D asset under the shipped card tree (per-pool WebP, T-094).
const isCard = (entry) => typeof entry.file === "string" && entry.file.startsWith("assets/cards/");

// Parse a PNG header without any dependency. Returns { width, height, hasAlpha }.
function readPng(buf) {
  const sig = "\x89PNG\r\n\x1a\n";
  if (buf.length < 26 || buf.toString("latin1", 0, 8) !== sig) return null;
  if (buf.toString("latin1", 12, 16) !== "IHDR") return null;
  const width = buf.readUInt32BE(16);
  const height = buf.readUInt32BE(20);
  const colorType = buf[25];
  // color type 4 (gray+alpha) and 6 (RGBA) carry alpha; type 3 (palette) needs a tRNS chunk.
  const hasAlpha = colorType === 4 || colorType === 6 ||
    (colorType === 3 && buf.includes(Buffer.from("tRNS", "latin1")));
  return { width, height, hasAlpha };
}

// Parse a WebP header (RIFF container). Handles the three encodings: simple lossy
// "VP8 ", lossless "VP8L", and extended "VP8X". Returns { width, height, hasAlpha }.
// Pillow's `save(..., "WEBP", quality=..)` emits the simple lossy "VP8 " form.
function readWebp(buf) {
  if (buf.length < 30) return null;
  if (buf.toString("latin1", 0, 4) !== "RIFF" || buf.toString("latin1", 8, 12) !== "WEBP") return null;
  const fourcc = buf.toString("latin1", 12, 16);
  if (fourcc === "VP8 ") {
    // 14-bit little-endian dimensions after the keyframe start code (bytes 26/28).
    return { width: buf.readUInt16LE(26) & 0x3fff, height: buf.readUInt16LE(28) & 0x3fff, hasAlpha: false };
  }
  if (fourcc === "VP8L") {
    const b0 = buf[21], b1 = buf[22], b2 = buf[23], b3 = buf[24];
    return {
      width: 1 + (((b1 & 0x3f) << 8) | b0),
      height: 1 + (((b3 & 0x0f) << 10) | (b2 << 2) | ((b1 & 0xc0) >> 6)),
      hasAlpha: !!((b3 >> 4) & 1),
    };
  }
  if (fourcc === "VP8X") {
    return {
      width: 1 + (buf[24] | (buf[25] << 8) | (buf[26] << 16)),
      height: 1 + (buf[27] | (buf[28] << 8) | (buf[29] << 16)),
      hasAlpha: !!(buf[20] & 0x10),
    };
  }
  return null;
}

async function checkEntry(entry) {
  const id = entry.id || entry.file;
  if (!entry.file) { fails.push(`entry "${id}" has no file`); return; }
  const kind = entry.kind || "2d";
  const type = entry.type || (kind === "3d" ? "model" : "sprite");
  const present = await exists(entry.file);

  if (!present) {
    if (kind === "3d" && entry.pending && !strict) warns.push(`pending 3D asset not yet present: ${entry.file}`);
    else fails.push(`missing asset: ${entry.file}`);
    return;
  }

  const ext = extname(entry.file).toLowerCase();

  if (kind === "3d") {
    if (!MODEL_3D_EXTS.has(ext)) fails.push(`3D asset has unsupported extension: ${entry.file}`);
    return;
  }

  // 2D
  const buf = await readFile(entry.file);
  let img;
  if (ext === ".png") img = readPng(buf);
  else if (ext === ".webp") img = readWebp(buf);
  else { warns.push(`non-PNG/WebP 2D asset not deep-checked: ${entry.file}`); return; }
  if (!img) { fails.push(`not a valid ${ext.slice(1).toUpperCase()} image: ${entry.file}`); return; }

  if (entry.size) {
    const m = /^(\d+)x(\d+)$/.exec(entry.size);
    if (m && (img.width !== +m[1] || img.height !== +m[2])) {
      fails.push(`size mismatch: ${entry.file} is ${img.width}x${img.height}, manifest says ${entry.size}`);
    }
  }

  const wantTransparent = entry.background ? entry.background === "transparent" : TRANSPARENT_TYPES.has(type);
  if (wantTransparent && !img.hasAlpha) {
    fails.push(`expected transparency but image has no alpha: ${entry.file}`);
  }

  // Card release gates (T-094 / DEC-116). WebP carries no PNG tEXt, so the
  // provenance marker rides in the manifest (from the card-markers sidecar).
  if (isCard(entry)) {
    if (entry.art === "placeholder") fails.push(`placeholder card art must not ship: ${entry.file}`);
    else if (entry.art !== "real") fails.push(`card has no/unknown art marker "${entry.art}": ${entry.file}`);
    const h = createHash("md5").update(buf).digest("hex");
    if (!cardHashes.has(h)) cardHashes.set(h, []);
    cardHashes.get(h).push(entry.file);
  }
}

async function main() {
  if (!(await exists(manifestPath))) {
    console.error(`validate-assets: manifest not found: ${manifestPath}`);
    process.exit(1);
  }
  const parsed = JSON.parse(await readFile(manifestPath, "utf8"));
  const items = Array.isArray(parsed) ? parsed : parsed.assets;
  if (!Array.isArray(items)) { console.error("validate-assets: manifest must be an array or have an 'assets' array"); process.exit(1); }

  for (const entry of items) await checkEntry(entry);

  // Dup-hash gate (T-065): no two shipped cards may be byte-identical. Sepia dups are
  // invisible in a thumbnail montage, so hashing is the only reliable detector.
  for (const [h, files] of cardHashes) {
    if (files.length > 1) fails.push(`duplicate card image hash ${h.slice(0, 8)}: ${files.join(", ")}`);
  }

  for (const w of warns) console.warn("WARN  " + w);
  for (const f of fails) console.error("FAIL  " + f);

  console.log(`validate-assets: ${items.length} entries, ${cardHashes.size} distinct card hashes, ${fails.length} failures, ${warns.length} warnings.`);
  process.exit(fails.length ? 1 : 0);
}

main();
