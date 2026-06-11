/**
 * dicts.mjs — loader for the dict-*.md UI-string tables (T-008; full
 * localisation lands in T-017).
 *
 * User-facing strings live in dict-da-dk.md / dict-en-us.md / dict-de-de.md as
 * markdown tables (the bunnys-math-quest pattern, spec/05 §Localisation) and
 * are inlined into index.html at build time — runtime never reads files.
 * Everything that consumes dicts (build inliner, sync tests) goes through this
 * module so a malformed table fails loudly in one place.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

// Locale id → dict file, the project's three binding locales (CLAUDE.md).
export const DICT_FILES = {
  "da-DK": "dict-da-dk.md",
  "en-US": "dict-en-us.md",
  "de-DE": "dict-de-de.md",
};

/**
 * Parse one dict markdown file into { meta, strings }.
 * Recognises two-column `| key | value |` rows, grouped by the `## Meta` and
 * `## UI Strings` headings; header/separator rows are skipped. Throws on
 * duplicate keys — a silent last-one-wins would hide authoring mistakes.
 */
export function parseDict(md, label = "dict") {
  const sections = { Meta: {}, "UI Strings": {} };
  let current = null;
  for (const line of md.split(/\r?\n/)) {
    const heading = line.match(/^##\s+(.+?)\s*$/);
    if (heading) {
      current = sections[heading[1]] ? heading[1] : null;
      continue;
    }
    if (!current) continue;
    const row = line.match(/^\|\s*(.+?)\s*\|\s*(.*?)\s*\|\s*$/);
    if (!row) continue;
    const [, key, value] = row;
    if (key === "Key" || /^-+$/.test(key)) continue; // table header / separator
    if (key in sections[current]) {
      throw new Error(`${label}: duplicate key "${key}" in ## ${current}`);
    }
    sections[current][key] = value;
  }
  return { meta: sections.Meta, strings: sections["UI Strings"] };
}

/** Load and parse all three dicts from the repo root: locale → strings map. */
export function loadDicts(repoRoot) {
  const out = {};
  for (const [locale, file] of Object.entries(DICT_FILES)) {
    const parsed = parseDict(readFileSync(join(repoRoot, file), "utf8"), file);
    if (parsed.meta.locale !== locale) {
      throw new Error(`${file}: meta locale "${parsed.meta.locale}" != expected "${locale}"`);
    }
    if (Object.keys(parsed.strings).length === 0) {
      throw new Error(`${file}: no UI strings parsed`);
    }
    out[locale] = parsed.strings;
  }
  return out;
}
