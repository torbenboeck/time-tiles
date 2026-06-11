#!/usr/bin/env node
/**
 * gen-asset-manifest.mjs — builds art/assets.json from the event catalog.
 *
 * Why: the catalog (data/events/*.json) is the single source of truth for events;
 * duplicating 220 prompts by hand in assets.json would drift. Re-run this script
 * whenever the catalog or the static asset list changes. Never hand-edit
 * art/assets.json.
 *
 * Usage: node scripts/gen-asset-manifest.mjs
 */
import { readFileSync, writeFileSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const eventsDir = join(root, "data", "events");

const files = readdirSync(eventsDir).filter((f) => f.endsWith(".json")).sort();
const events = files.flatMap((f) => {
  const parsed = JSON.parse(readFileSync(join(eventsDir, f), "utf8"));
  if (!Array.isArray(parsed)) throw new Error(`${f}: expected a top-level array`);
  return parsed;
});

// Catalog sanity: fail loudly here rather than generating a broken manifest.
const ids = new Set();
for (const e of events) {
  for (const field of ["id", "category", "year", "precision", "title", "scene"]) {
    if (e[field] === undefined || e[field] === null) {
      throw new Error(`event ${e.id ?? "?"}: missing field "${field}"`);
    }
  }
  if (ids.has(e.id)) throw new Error(`duplicate event id: ${e.id}`);
  ids.add(e.id);
  for (const loc of ["da", "en", "de"]) {
    if (typeof e.title[loc] !== "string" || e.title[loc].length === 0) {
      throw new Error(`event ${e.id}: missing title.${loc}`);
    }
    if (e.title[loc].length > 55) {
      throw new Error(`event ${e.id}: title.${loc} exceeds 55 chars (${e.title[loc].length})`);
    }
  }
}

// Per-card factcheck note: the image-generating agent (Codex) must verify before generating.
const FACTCHECK =
  "FACT-CHECK FIRST (binding, see spec/06-assets.md): verify that this event and its year " +
  "are historically correct before generating. On any discrepancy, log to " +
  "docs/factcheck-report.md and SKIP this asset instead of generating.";

const cardAssets = events.map((e) => ({
  id: `card-${e.id}`,
  file: `art/cards/${e.id}.png`,
  prompt:
    `${e.scene}. Event: "${e.title.en}" (${e.precision === "exact" ? "" : "c. "}` +
    `${Math.abs(e.year)}${e.year < 0 ? " BC" : ""}). ${FACTCHECK}`,
  kind: "2d",
  type: "illustration",
  size: "1024x1024",
  background: "opaque",
}));

const staticAssets = [
  {
    id: "bunny-spritesheet",
    file: "art/bunny/bunny-spritesheet.png",
    prompt:
      "A friendly cartoon rabbit mascot sprite sheet with 6 poses in one row: side idle, front idle, waving (tutorial speaker pose), thinking with paw at chin, celebratory jump with confetti, gentle hop. Warm sepia-and-watercolour children's-book style matching the kids card pool, consistent character across all poses, transparent background",
    kind: "2d", type: "sheet", size: "1536x1024", background: "transparent",
  },
  {
    id: "board-parchment",
    file: "art/ui/board-parchment.png",
    prompt:
      "A subtle aged parchment paper texture for a game board background, warm cream with faint fibres and gentle vignette, no drawings, no text, tileable feel",
    kind: "2d", type: "texture", size: "1024x1024", background: "opaque",
  },
  {
    id: "settled-laurel",
    file: "art/ui/settled-laurel.png",
    prompt:
      "A small delicate hand-drawn laurel corner ornament in sepia ink, single elegant sprig suitable as a subtle corner marker on a card, transparent background",
    kind: "2d", type: "icon", size: "1024x1024", background: "transparent",
  },
  {
    id: "menu-card-campaign",
    file: "art/ui/menu-campaign.png",
    prompt:
      "An open antique leather-bound atlas with a winding dotted route across an old map, sepia engraving style, single focal subject, no text",
    kind: "2d", type: "illustration", size: "1024x1024", background: "opaque",
  },
  {
    id: "menu-card-daily",
    file: "art/ui/menu-daily.png",
    prompt:
      "An antique desk calendar page-a-day stand beside a pocket watch, sepia engraving style, single focal subject, no text or numerals",
    kind: "2d", type: "illustration", size: "1024x1024", background: "opaque",
  },
  {
    id: "menu-card-freeplay",
    file: "art/ui/menu-freeplay.png",
    prompt:
      "A wooden sliding-tile puzzle box with loose engraved picture tiles scattered beside it on a desk, sepia engraving style, no text",
    kind: "2d", type: "illustration", size: "1024x1024", background: "opaque",
  },
  // Pre-existing Bluestar Games brand assets (copied from bunnys-math-quest).
  // provider:"manual" means never generated; validate-assets only checks existence.
  {
    id: "bluestar-logo-menu",
    file: "art/brand/bluestar-logo-on-dark-menu.png",
    prompt: "PRE-EXISTING BRAND ASSET - do not generate, do not restyle.",
    kind: "2d", type: "logo", provider: "manual",
  },
  {
    id: "bluestar-logo-splash",
    file: "art/brand/bluestar-logo-on-dark-splash.png",
    prompt: "PRE-EXISTING BRAND ASSET - do not generate, do not restyle.",
    kind: "2d", type: "logo", provider: "manual",
  },
  {
    id: "bluestar-logo",
    file: "art/brand/bluestar-logo-on-dark.png",
    prompt: "PRE-EXISTING BRAND ASSET - do not generate, do not restyle.",
    kind: "2d", type: "logo", provider: "manual",
  },
  {
    id: "app-icon-master",
    file: "art/icons/icon-master.png",
    prompt:
      "App icon: a square sliding-puzzle tile drawn in warm sepia engraving style showing a tiny hourglass, one corner tile slid aside revealing a friendly rabbit ear peeking out, parchment background, bold and readable at small sizes, no text",
    kind: "2d", type: "icon", size: "1024x1024", background: "opaque",
  },
];

const manifest = {
  _comment:
    "GENERATED FILE - do not edit by hand. Source of truth: data/events/*.json + " +
    "scripts/gen-asset-manifest.mjs. Regenerate with: node scripts/gen-asset-manifest.mjs. " +
    "IMAGE GENERATION: Codex generates images ITSELF with its built-in image generation, " +
    "prepending art/style.md to each prompt and writing PNGs to the manifest paths. " +
    "NEVER use the user's API keys (no scripts/gen-image.mjs, no OPENAI_API_KEY) - see " +
    "spec/06-assets.md. Entries with provider 'manual' are pre-existing files: validate " +
    "existence only, never generate.",
  assets: [...cardAssets, ...staticAssets],
};

writeFileSync(join(root, "art", "assets.json"), JSON.stringify(manifest, null, 2) + "\n");
console.log(`art/assets.json written: ${cardAssets.length} cards + ${staticAssets.length} static assets.`);
