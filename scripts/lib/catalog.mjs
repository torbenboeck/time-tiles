/**
 * catalog.mjs — the one catalog loader + validator (T-003).
 *
 * The event catalog in data/events/*.json is the game's single source of
 * historical truth (CLAUDE.md invariant; schema is normative in
 * spec/03-content.md). Everything that consumes events — the asset-manifest
 * generator, the build-time inliner, unit tests — must go through this module
 * so a schema violation fails loudly in exactly one place.
 *
 * validateEvents() is pure (data in, error strings out); loadCatalog() adds
 * the file IO: merge per-category files, check file↔category consistency,
 * validate, index. Runtime game code never reads files — the build inlines
 * the merged catalog — so this module stays Node-only by design.
 */
import { readdirSync, readFileSync } from "node:fs";
import { basename, join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

export const EVENTS_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "data", "events");

// spec/03 "Files & pool sizes": one file per category, filename = category id.
// "nature" (T-045) is the Deep-Time pool feeding the "Dawn of Time" opening
// chapter (gender-less, no-people deep-time wonders); Standard pool, never kids.
export const CATEGORIES = [
  "world", "science", "art", "national-da", "national-de", "national-en", "kids",
  "nature",
];
export const PRECISIONS = ["exact", "circa", "decade", "century", "mya", "deep-time"];
export const KIDS_SUBS = ["deep-time", "ancient", "exploration", "machines", "modern"];
// Kids standalone game (T-050, work-order D8): the kids pool is grouped into 4
// playable themes. `theme` is a kids-only grouping key (null/absent elsewhere) —
// orthogonal to `sub` (which stays the cosmetic chapter-flavour tag). The theme
// selection UI + per-theme sampler tuning are a follow-up (B-012); for now the
// field is authoring/test metadata the runtime catalog does not inline.
export const KIDS_THEMES = ["nature", "inventions", "ancient", "space"];
export const LOCALES = ["da", "en", "de"];
// Titles must fit the tile overlay at 6×6 (spec/03). Tightened 55→44 for T-061:
// the in-play tile uses ONE uniform font with a raised readability floor, and a
// 44-char cap is what lets that larger min font still fit the longest title in
// the portrait band at 6×6 / 360×740 without clipping (DEC-087).
export const TITLE_MAX = 44;

// Per-pool card art layout (T-051, work-order D10). Card images live in per-pool
// folders so the two decks are physically separated on disk: the Standard deck
// (everything non-kids) under assets/cards/standard/, the Kids deck under
// assets/cards/kids/<theme>/ (theme = one of KIDS_THEMES). This is the SINGLE source
// of the path convention — the manifest generator (file paths), the build inliner
// (per-event `img`), the runtime image src, and the e2e art helpers all derive
// from it, so the manifest and the game can never disagree about where a card is.
// The runtime asset tree is `assets/` (series-conventions §3; renamed from `art/`
// in T-056). The SHIPPED cards are 512px WebP (T-094 / DEC-116): the 1024px PNG
// masters were moved to the git-tracked authoring tree assets/card-masters/ (same
// per-pool substructure) and this path points at the light WebP the game loads.
// Forward slashes on purpose: these are web/manifest paths, not OS paths.
export function cardImgPath(ev) {
  return ev.category === "kids"
    ? `assets/cards/kids/${ev.theme}/${ev.id}.webp`
    : `assets/cards/standard/${ev.id}.webp`;
}

const REQUIRED_FIELDS = ["id", "category", "year", "precision", "title", "scene", "tags", "sub"];
// `theme` (T-050) is an optional kids-only key; allowed but not required on every
// event so the 244 standard events don't all need a redundant `"theme": null`.
const OPTIONAL_FIELDS = ["theme"];
// "mya" and "deep-time" are reserved for deep time; a shallow year with either
// precision is a data bug (the formatter would print "0 million years ago").
const DEEP_TIME_MIN_MAGNITUDE = 1_000_000;

function isPlainObject(v) {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/**
 * Validate a merged event array against spec/03-content.md.
 * Returns an array of human-readable error strings — empty means valid.
 * Collects ALL errors instead of throwing on the first, so a catalog edit
 * surfaces every problem in one run.
 */
export function validateEvents(events) {
  const errors = [];
  if (!Array.isArray(events)) return ["catalog: expected an array of events"];

  const seenIds = new Map(); // id -> first index, for duplicate reporting
  events.forEach((e, i) => {
    const where = `event[${i}]${isPlainObject(e) && typeof e.id === "string" ? ` (${e.id})` : ""}`;
    const err = (msg) => errors.push(`${where}: ${msg}`);

    if (!isPlainObject(e)) {
      err("not an object");
      return;
    }
    for (const f of REQUIRED_FIELDS) {
      // `sub: null` is a real value (non-kids), so check key presence, not nullness.
      if (!(f in e)) err(`missing field "${f}"`);
    }
    for (const k of Object.keys(e)) {
      if (!REQUIRED_FIELDS.includes(k) && !OPTIONAL_FIELDS.includes(k)) err(`unknown field "${k}"`);
    }

    if ("category" in e && !CATEGORIES.includes(e.category)) {
      err(`unknown category "${e.category}"`);
    }

    if ("id" in e) {
      if (typeof e.id !== "string" || !/^[a-z][a-z-]*-\d{3}$/.test(e.id)) {
        err(`id "${e.id}" must be <category>-NNN (lowercase, three digits)`);
      } else if (CATEGORIES.includes(e.category) && !e.id.startsWith(`${e.category}-`)) {
        err(`id "${e.id}" does not match category "${e.category}"`);
      }
      if (typeof e.id === "string") {
        if (seenIds.has(e.id)) err(`duplicate id "${e.id}" (first at event[${seenIds.get(e.id)}])`);
        else seenIds.set(e.id, i);
      }
    }

    if ("year" in e) {
      if (!Number.isInteger(e.year)) err(`year must be an integer, got ${JSON.stringify(e.year)}`);
      else if (e.year === 0) err("year 0 does not exist (negative = BC, positive = AD)");
    }

    if ("precision" in e && !PRECISIONS.includes(e.precision)) {
      err(`unknown precision "${e.precision}"`);
    }
    if ((e.precision === "mya" || e.precision === "deep-time") &&
        Number.isInteger(e.year) && e.year > -DEEP_TIME_MIN_MAGNITUDE) {
      err(`precision "${e.precision}" is for deep time; year ${e.year} is not <= -${DEEP_TIME_MIN_MAGNITUDE}`);
    }

    if ("title" in e) {
      if (!isPlainObject(e.title)) {
        err("title must be an object with da/en/de keys");
      } else {
        for (const loc of LOCALES) {
          const t = e.title[loc];
          if (typeof t !== "string" || t.trim() === "") err(`title.${loc} must be a non-empty string`);
          else if (t.length > TITLE_MAX) err(`title.${loc} exceeds ${TITLE_MAX} chars (${t.length})`);
        }
        for (const k of Object.keys(e.title)) {
          if (!LOCALES.includes(k)) err(`title has unknown locale "${k}"`);
        }
      }
    }

    if ("scene" in e && (typeof e.scene !== "string" || e.scene.trim() === "")) {
      err("scene must be a non-empty string");
    }

    if ("tags" in e) {
      if (!Array.isArray(e.tags)) {
        err("tags must be an array");
      } else {
        const seenTags = new Set();
        for (const t of e.tags) {
          if (typeof t !== "string" || !/^[a-z][a-z0-9-]*$/.test(t)) {
            err(`tag ${JSON.stringify(t)} must be lowercase [a-z0-9-]`);
          } else if (seenTags.has(t)) {
            err(`duplicate tag "${t}"`);
          } else {
            seenTags.add(t);
          }
        }
      }
    }

    if ("sub" in e) {
      if (e.category === "kids") {
        if (!KIDS_SUBS.includes(e.sub)) err(`kids event needs sub in {${KIDS_SUBS.join(", ")}}, got ${JSON.stringify(e.sub)}`);
      } else if (e.sub !== null) {
        err(`sub must be null outside the kids pool, got ${JSON.stringify(e.sub)}`);
      }
    }

    // `theme` (T-050): kids events MUST carry one of the 4 themes; non-kids must not.
    if (e.category === "kids") {
      if (!("theme" in e)) err(`kids event missing field "theme"`);
      else if (!KIDS_THEMES.includes(e.theme)) err(`kids theme must be in {${KIDS_THEMES.join(", ")}}, got ${JSON.stringify(e.theme)}`);
    } else if ("theme" in e && e.theme !== null) {
      err(`theme must be null/absent outside the kids pool, got ${JSON.stringify(e.theme)}`);
    }
  });

  return errors;
}

/**
 * Load, merge, and validate the catalog from a directory of per-category
 * JSON files. Throws with ALL collected errors on any violation.
 * Returns { events, byId, byCategory } with file-sorted, in-file order
 * preserved (stable order keeps generated artifacts like assets/assets.json
 * deterministic).
 */
export function loadCatalog(eventsDir = EVENTS_DIR) {
  const files = readdirSync(eventsDir).filter((f) => f.endsWith(".json")).sort();
  if (files.length === 0) throw new Error(`loadCatalog: no *.json files in ${eventsDir}`);

  const events = [];
  const fileErrors = [];
  for (const f of files) {
    let parsed;
    try {
      parsed = JSON.parse(readFileSync(join(eventsDir, f), "utf8"));
    } catch (e) {
      throw new Error(`loadCatalog: ${f}: invalid JSON — ${e.message}`);
    }
    if (!Array.isArray(parsed)) {
      fileErrors.push(`${f}: expected a top-level array of events`);
      continue;
    }
    // Filename = category id (spec/03 file table): a stray event in the wrong
    // file would silently change pool composition, so it is a hard error.
    const fileCategory = basename(f, ".json");
    for (const e of parsed) {
      if (isPlainObject(e) && e.category !== fileCategory) {
        fileErrors.push(`${f}: event "${e.id}" has category "${e.category}" but lives in ${f}`);
      }
    }
    events.push(...parsed);
  }

  const errors = [...fileErrors, ...validateEvents(events)];
  if (errors.length > 0) {
    throw new Error(`loadCatalog: catalog invalid (${errors.length} error${errors.length === 1 ? "" : "s"}):\n  ${errors.join("\n  ")}`);
  }

  const byId = {};
  const byCategory = {};
  for (const e of events) {
    byId[e.id] = e;
    (byCategory[e.category] ??= []).push(e);
  }
  return { events, byId, byCategory };
}
