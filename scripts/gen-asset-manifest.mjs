#!/usr/bin/env node
/**
 * gen-asset-manifest.mjs — builds assets/assets.json from the event catalog.
 *
 * Why: the catalog (data/events/*.json) is the single source of truth for events;
 * duplicating 220 prompts by hand in assets.json would drift. Re-run this script
 * whenever the catalog or the static asset list changes. Never hand-edit
 * assets/assets.json.
 *
 * Usage: node scripts/gen-asset-manifest.mjs
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { loadCatalog, cardImgPath } from "./lib/catalog.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

// Full schema validation per spec/03 lives in scripts/lib/catalog.mjs; an
// invalid catalog throws here rather than generating a broken manifest.
const { events } = loadCatalog();

// Card provenance markers (T-094 / DEC-116). The shipped cards are WebP, which
// carries no PNG tEXt chunks, so the bhq-* markers live in a committed sidecar
// written by scripts/pack-cards.py from the master PNGs. Fold them into each card
// entry so validate-assets can run the no-placeholder gate off the shipped tree.
// A missing/incomplete sidecar is a hard error — the markers are release gating.
const markersPath = join(root, "assets", "card-markers.json");
let cardMarkers;
try {
  cardMarkers = JSON.parse(readFileSync(markersPath, "utf8")).cards;
} catch (e) {
  throw new Error(`gen-asset-manifest: cannot read ${markersPath} — run ` +
    `\`python scripts/pack-cards.py\` first (${e.message})`);
}
function markerFor(id) {
  const m = cardMarkers && cardMarkers[id];
  if (!m || typeof m.art !== "string") {
    throw new Error(`gen-asset-manifest: no marker for card "${id}" in card-markers.json ` +
      `(re-run \`python scripts/pack-cards.py\`)`);
  }
  return m;
}

// Per-card factcheck note: the image-generating agent (Codex) must verify before generating.
const FACTCHECK =
  "FACT-CHECK FIRST (binding, see spec/06-assets.md): verify that this event and its year " +
  "are historically correct before generating. On any discrepancy, log to " +
  "docs/factcheck-report.md and SKIP this asset instead of generating.";

// English when-phrase for the generation prompt. Deep-time precisions ("mya",
// "deep-time") read as "X million/billion years ago" — "13800000000 BC" would be
// noise to the image model. Engine-side display formatting (formatYear) is the
// normative renderer; this is a prompt nicety only, so it stays a small local copy.
function whenPhrase(e) {
  const mag = Math.abs(e.year);
  if (e.precision === "mya" || e.precision === "deep-time") {
    if (mag >= 1e9) {
      const b = mag / 1e9;
      return `c. ${Number.isInteger(b) ? b : b.toFixed(1)} billion years ago`;
    }
    const m = mag / 1e6;
    return `c. ${Number.isInteger(m) ? m : m.toFixed(1)} million years ago`;
  }
  return `${e.precision === "exact" ? "" : "c. "}${mag}${e.year < 0 ? " BC" : ""}`;
}

const cardAssets = events.map((e) => {
  const m = markerFor(e.id);
  return {
    id: `card-${e.id}`,
    file: cardImgPath(e), // per-pool folder layout (T-051 / D10) — see catalog.mjs
    prompt: `${e.scene}. Event: "${e.title.en}" (${whenPhrase(e)}). ${FACTCHECK}`,
    kind: "2d",
    type: "illustration",
    // Shipped cards are 512px WebP (T-094); the 1024px PNG masters live in the
    // authoring tree assets/card-masters/. `art` (real|placeholder) + optional
    // `enhanced` are the provenance markers lifted from the master tEXt chunks so
    // validate-assets can gate the WebP tree that has no tEXt of its own.
    size: "512x512",
    background: "opaque",
    art: m.art,
    ...(m.enhanced ? { enhanced: m.enhanced } : {}),
  };
});

const staticAssets = [
  {
    id: "bunny-spritesheet",
    file: "assets/bunny/bunny-spritesheet.png",
    prompt:
      "A friendly cartoon rabbit mascot sprite sheet with 6 poses in one row: side idle, front idle, waving (tutorial speaker pose), thinking with paw at chin, celebratory jump with confetti, gentle hop. Warm, friendly children's-book mascot in soft watercolour with gentle ink linework — a single consistent character that reads well in both the sepia Standard theme and the bright full-colour Kids theme, consistent character across all poses, transparent background",
    kind: "2d", type: "sheet", size: "1536x494", background: "transparent",
  },
  {
    id: "board-parchment",
    file: "assets/ui/board-parchment.png",
    prompt:
      "A subtle aged parchment paper texture for a game board background, warm cream with faint fibres and gentle vignette, no drawings, no text, tileable feel",
    kind: "2d", type: "texture", size: "1024x1024", background: "opaque",
  },
  {
    id: "settled-laurel",
    file: "assets/ui/settled-laurel.png",
    prompt:
      "A small delicate hand-drawn laurel corner ornament in sepia ink, single elegant sprig suitable as a subtle corner marker on a card, transparent background",
    kind: "2d", type: "icon", size: "1024x1024", background: "transparent",
  },
  {
    id: "menu-card-campaign",
    file: "assets/ui/menu-campaign.png",
    prompt:
      "An open antique leather-bound atlas with a winding dotted route across an old map, sepia engraving style, single focal subject, no text",
    kind: "2d", type: "illustration", size: "1024x1024", background: "opaque",
  },
  {
    id: "menu-card-daily",
    file: "assets/ui/menu-daily.png",
    prompt:
      "An antique desk calendar page-a-day stand beside a pocket watch, sepia engraving style, single focal subject, no text or numerals",
    kind: "2d", type: "illustration", size: "1024x1024", background: "opaque",
  },
  {
    id: "menu-card-freeplay",
    file: "assets/ui/menu-freeplay.png",
    prompt:
      "A wooden sliding-tile puzzle box with loose engraved picture tiles scattered beside it on a desk, sepia engraving style, no text",
    kind: "2d", type: "illustration", size: "1024x1024", background: "opaque",
  },
  // User-supplied Bluestar Games brand assets. provider:"manual" means never
  // generated by the loop; validate-assets only checks existence. The user
  // deliberately owns/refreshes these (2026-06-17 refresh approved, T-053).
  //
  // RESERVED — light-background variants. When the user supplies
  //   assets/brand/bluestar-logo-on-light{,-menu,-splash}.png, add three more
  //   provider:"manual" entries here (ids: bluestar-logo-on-light{,-menu,-splash})
  //   and wire them at any light-background placement (spec/05 §Branding). They are
  //   NOT listed yet because validate-assets fails on missing files (T-053 / B-013).
  {
    id: "bluestar-logo-menu",
    file: "assets/brand/bluestar-logo-on-dark-menu.png",
    prompt: "PRE-EXISTING BRAND ASSET - do not generate, do not restyle.",
    kind: "2d", type: "logo", provider: "manual",
  },
  {
    id: "bluestar-logo-splash",
    file: "assets/brand/bluestar-logo-on-dark-splash.png",
    prompt: "PRE-EXISTING BRAND ASSET - do not generate, do not restyle.",
    kind: "2d", type: "logo", provider: "manual",
  },
  {
    id: "bluestar-logo",
    file: "assets/brand/bluestar-logo-on-dark.png",
    prompt: "PRE-EXISTING BRAND ASSET - do not generate, do not restyle.",
    kind: "2d", type: "logo", provider: "manual",
  },
  {
    id: "app-icon-master",
    file: "assets/icons/icon-master.png",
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
    "prepending assets/style.md to each prompt and writing PNGs to the manifest paths. " +
    "NEVER use the user's API keys (no scripts/gen-image.mjs, no OPENAI_API_KEY) - see " +
    "spec/06-assets.md. Entries with provider 'manual' are pre-existing files: validate " +
    "existence only, never generate.",
  assets: [...cardAssets, ...staticAssets],
};

writeFileSync(join(root, "assets", "assets.json"), JSON.stringify(manifest, null, 2) + "\n");
console.log(`assets/assets.json written: ${cardAssets.length} cards + ${staticAssets.length} static assets.`);
