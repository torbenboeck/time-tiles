# Spec 03 — Event catalog (normative)

The catalog is the game's single source of historical truth. It lives in `data/events/*.json`,
one file per category, merged at build time. **Game code never hardcodes events.**

## Files & pool sizes (v1 targets)
| File | Category id | Cards | Used by |
|---|---|---|---|
| `data/events/world.json` | `world` | 50 | Standard, all locales |
| `data/events/science.json` | `science` | 35 | Standard, all locales |
| `data/events/art.json` | `art` | 25 | Standard, all locales |
| `data/events/national-da.json` | `national-da` | 25 | Standard, da-DK only |
| `data/events/national-de.json` | `national-de` | 25 | Standard, de-DE only |
| `data/events/national-en.json` | `national-en` | 25 | Standard, en-US only |
| `data/events/kids.json` | `kids` | 87 | Kids theme only |
| `data/events/nature.json` | `nature` | 10 | Standard, all locales (Dawn-of-Time chapter only) |

The locale's "national" pool is selected at runtime from the active locale. Standard-theme
mixed chapters (10–11) use world + science + art + the active locale's national pool — **never
`nature`**: deep-time years (billions/millions of years ago) would collapse the proximity
sampling of a normal-era board. The `nature` pool is the deep-time "Dawn of Time" opening
chapter's pool ONLY (spec/02), so it is intentionally small (a 3×3 needs 8 of its 10 events) and
gender-less/no-people (`docs/balance-and-deep-time-workorder.md`). The Kids pool is **never**
shown in Standard, and vice versa.

## Event schema (every entry, all fields required unless marked optional)
```json
{
  "id": "world-001",
  "category": "world",
  "year": -2560,
  "precision": "circa",
  "title": {
    "da": "Den store pyramide i Giza bygges",
    "en": "The Great Pyramid of Giza is built",
    "de": "Die Große Pyramide von Gizeh wird erbaut"
  },
  "scene": "Construction of the Great Pyramid at Giza: workers hauling limestone blocks up a ramp, the part-finished pyramid against a desert sky",
  "tags": ["ancient", "construction"],
  "sub": null
}
```
- `id` — `<category>-NNN`, stable forever, names the image file. Cards live in
  per-pool folders (T-051 / work-order D10): the Standard deck (everything non-kids)
  under `assets/cards/standard/<id>.webp`, the Kids deck under
  `assets/cards/kids/<theme>/<id>.webp` (theme ∈ {nature, inventions, ancient, space}).
  Shipped cards are 512px WebP (T-094); the 1024px PNG masters mirror the same layout
  under `assets/card-masters/`. `assets/assets.json` is the authority on each card's
  path — see `cardImgPath()` in `scripts/lib/catalog.mjs`.
- `year` — integer; **negative = BC** (no year 0). For deep time (kids pool) use the
  astronomically large negative year with `precision: "mya"` and the engine formats it
  ("ca. 66 mio. år siden" / "c. 66 million years ago" / "vor ca. 66 Mio. Jahren").
- `precision` — `"exact" | "circa" | "decade" | "century" | "mya" | "deep-time"`. Controls year
  display formatting only; ordering always uses `year`. `deep-time` (T-044) is the Deep-Time
  chapter's precision: it auto-selects a billions or millions unit by magnitude and keeps one
  decimal ("13.8 billion years ago" / "540 million years ago"); `mya` stays the whole-million
  form used by the kids dinosaur/mammoth cards. Both require `year <= -1_000_000`.
- `title` — localised display title, ≤ 44 chars per locale (tightened from 55 by T-061 so the
  uniform tile-overlay font fits the longest title at 6×6 — see `spec/05-ui-theming.md`).
  Sentence case, present tense ("Berlinmuren falder").
- `scene` — English-only image-generation content prompt (style comes from `assets/style.md`).
  Describes a concrete, visually recognisable moment. No style words, no text instructions.
- `tags` — lowercase content tags; must include `"war"`, `"disaster"`, or `"death"` when
  applicable (reserved for future content filters; no filter ships in v1).
- `sub` — kids pool only: `"deep-time" | "ancient" | "exploration" | "machines" | "modern"`,
  used for kids chapter flavour. `null` elsewhere.
- `theme` — kids pool only (optional key, T-050): `"nature" | "inventions" | "ancient" | "space"`.
  The kids standalone game (work-order D8) groups its pool into 4 playable themes
  (Natur & dyr / Opfindelser / Oldtid & eventyr / Rumfart). Orthogonal to `sub`. Required on
  every kids event; absent or `null` outside the kids pool. A theme must hold at least 15
  distinct years (the 4×4 kids board, spec/02) so a single-theme board is always fillable; two
  space milestones legitimately coincide (Sputnik & Laika 1957; the Pluto flyby & the first
  self-landing rocket 2015) and are kept — the sampler (rule 1 below) still yields strictly
  distinct-year boards. Theme display names live in the dicts when the selection UI lands; the
  runtime catalog does not inline `theme` yet.

## Year display rules (engine)
- BC years: `"44 f.Kr."` (da), `"44 BC"` (en), `"44 v. Chr."` (de).
- `circa`: prefix `"ca. "` (da/de), `"c. "` (en).
- `century`: render as century ("1100-tallet" / "12th century" / "12. Jahrhundert").
- `mya`: millions-of-years phrasing as above.
- `deep-time`: billions/millions phrasing — `"ca. 13,8 mia. år siden"` (da), `"c. 13.8 billion
  years ago"` (en), `"vor ca. 13,8 Mrd. Jahren"` (de); sub-billion years use the million unit
  (`"540 million years ago"`). One decimal, trailing `.0` dropped, locale decimal comma in da/de.

## Sampling rules (generator contract)
1. Sample `n²−1` events from the level's pool, seeded, **strictly distinct years** — if two
   candidates share a year, drop the later-drawn one and resample.
2. Respect the temporal-proximity tier from `spec/02-progression.md` with stepwise relaxation.
3. A card may appear in many levels (pools are sampled with replacement across levels, never
   within a level).
4. Within one level, prefer not to repeat a card used in the previous 2 levels of the same
   session (soft constraint).

## Quality bar for catalog content
- Events must be **major, verifiable, and datable** — schoolbook-level facts, not trivia.
- Avoid events whose dating is seriously contested; when only approximate, say so via
  `precision`, never invent false exactness.
- The catalog shipped in this repo was authored with care, but **every entry must still be
  fact-checked by the Codex reviewer during asset generation** — see `spec/06-assets.md`.
  Corrections go through `docs/factcheck-report.md`, then the catalog is amended by task.
- Kids pool: no graphic violence, war horror, or death-centric framing; events chosen for
  visual recognisability and large temporal gaps.
