# Spec 00 — Overview (normative)

**Time Tiles** is a single-file, offline-capable browser game (Bunny is the in-game mascot, not
the title). Each level is a
classic **sliding-tile puzzle** (n-puzzle family: 8-puzzle on 3×3 … 35-puzzle on 6×6) where the
tiles are **illustrated historical-event cards**. The player slides tiles into the single empty
cell until all events sit in **chronological order** (reading order: left→right, top→bottom,
earliest first, empty cell ending bottom-right).

Inspiration: the card aesthetic and "order events in time" concept of *HistoryLine 1914-1918*;
the engineering conventions, difficulty banding, dict-based localisation, and deploy pipeline of
the sibling repos `bunnys-word-quest` and `bunnys-math-quest`.

## Product pillars
1. **It teaches real history.** Every card is a real, fact-checked event from the catalog in
   `data/events/`. Years are verified twice: at authoring time and again by the Codex reviewer
   during asset generation (`spec/06-assets.md`).
2. **It scales like a puzzle game.** A chaptered campaign with grids growing 3×3 → 6×6, difficulty
   driven by grid size, temporal proximity of events, and assist budgets. The campaign deals cards
   without repeats within a run, so its length tracks the catalog — currently a short interim that
   grows as content is added (`spec/02-progression.md`, T-072).
3. **Two themes, one engine.** **Standard** (all ages, sepia sketch art, full catalog) and
   **Kids** (separate kid-friendly card pool, friendlier presentation, capped difficulty).
   Theme is selected in the menu and is purely a content/presentation switch
   (`spec/05-ui-theming.md`).
4. **Three locales.** da-DK, en-US, de-DE. UI strings live in `dict-*.md`; event titles are
   localised inside the catalog. The **national history** category is locale-specific:
   Danish history for da-DK, German history for de-DE, anglophone (British/American/Canadian/
   Australian) history for en-US (`spec/03-content.md`).

## Modes
- **Campaign** — themed chapters, one pool each, no card repeated within a run (`spec/02-progression.md`).
- **Daily puzzle** — date-seeded 4×4, same board for everyone in a locale (`spec/04-modes.md`).
- **Free play** — player picks grid size, category, and difficulty; seeded random
  (`spec/04-modes.md`).

## Tech (binding)
- Single readable source `src/index.src.html`; built/obfuscated `index.html` via `build.mjs`
  (terser + javascript-obfuscator, same as bunnys-math-quest). Both committed.
- Vanilla JS, no framework, no runtime network calls. Works from `file://`.
- Engine (generator, solvability, ordering logic) is DOM-free between
  `@@ENGINE_START@@`/`@@ENGINE_END@@` anchors and unit-tested in Node.
- Card images: pre-generated 512px WebP in `assets/cards/` (down from the 1024px PNG
  masters in `assets/card-masters/`, T-094), listed in `assets/assets.json`
  (generated from the catalog — see `spec/06-assets.md`). At build time images are
  referenced as files next to `index.html` (same deploy-folder pattern as math quest assets);
  inlining as base64 is NOT required for v1 (≈220 images would bloat the file — load lazily
  per level, with a graceful placeholder if a file is missing).

## Spec map
| File | Contents |
|---|---|
| `01-gameplay.md` | Board rules, controls, win condition, feedback, hints, scoring |
| `02-progression.md` | Campaign structure, chapters, difficulty knobs, tutorial |
| `03-content.md` | Event catalog schema, categories, pool sizes, locale rules |
| `04-modes.md` | Daily puzzle, free play |
| `05-ui-theming.md` | Standard/Kids themes, bunny role, screens, accessibility |
| `06-assets.md` | Art pipeline, style, Codex fact-check duty, validation |
