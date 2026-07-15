# Codex prompt — generate all card & static images

Paste the prompt below into a Codex session that has this repository as its working folder.
(It is also reusable for partial re-runs: existing masters are skipped, so you can delete a bad
master and run it again.)

> **T-094 note:** the game now ships **512px WebP** under `assets/cards/`, converted by
> `scripts/pack-cards.py` from **1024px PNG masters** in `assets/card-masters/` (same per-pool
> substructure). Codex generates the **masters**; the packer produces the shipped WebP + the
> `assets/card-markers.json` provenance sidecar. So: write PNGs to `assets/card-masters/…`, and
> run `python scripts/pack-cards.py` before `validate-assets.mjs`.

---

You are the asset generator for **Bunny's History Quest** in this repository. Your job is to
produce ALL missing game images at the highest quality your image generation can deliver,
using ONLY your own built-in image-generation capability. **Hard rule: never use the user's
API keys — do not run `scripts/gen-image.mjs`, do not call `OPENAI_API_KEY` or any key-based
image API.**

PREPARATION (do this first, in order):
1. Read `assets/style.md` in full — it is the binding art direction. If `assets/reference/`
   contains HistoryLine screenshots, study them for line density, tonal range and mood
   (style calibration only — never copy a composition).
2. Read `spec/06-assets.md` (pipeline + your fact-check duty) and skim `spec/05-ui-theming.md`
   §Tile anatomy so you understand how the images are displayed (tiles down to ~55 px).
3. Read `assets/assets.json` — the complete manifest. Every entry has `file` (the shipped
   WebP path) and `prompt` (content). For CARD entries you generate the 1024px PNG **master**
   at the mirrored authoring path: `file` `assets/cards/<pool>/<id>.webp` → master
   `assets/card-masters/<pool>/<id>.png`. Skip any card whose **master** already exists, and
   skip every entry with `"provider": "manual"` (the Bluestar logos are pre-existing brand
   assets — never generate or restyle them). Static (non-card) assets keep their manifest path.

FOR EVERY CARD IMAGE (master `assets/card-masters/<pool>/<event-id>.png`), per image:
1. **FACT-CHECK FIRST (binding):** verify the event and year stated in the prompt against the
   historical record, and cross-check the full entry in `data/events/*.json` (year, precision,
   da/en/de titles, scene plausibility). On ANY discrepancy: append an OPEN row to
   `docs/factcheck-report.md` (format in that file), SKIP this image, continue with the next.
   On confirmation: append the event id to the verified list in the same file.
2. **Generate** the master at 1024×1024, opaque background, saved to the `assets/card-masters/`
   path, prepending the entire `assets/style.md` to the
   per-asset prompt. The style is non-negotiable: fine pen-and-ink sepia engraving
   (HistoryLine register) for standard pools; the gentler watercolour-tinted variant for
   `kids-*` ids, exactly as style.md specifies.
3. **Self-review before saving — the quality gate. Reject and regenerate (up to 3 attempts) if
   ANY of these fail:**
   - **Recognisability:** someone who knows the event can identify THIS specific event — the
     distinguishing anchors from the prompt are present and prominent (the right landmark,
     vehicle, person, document, pose). Generic battle/ship/building = reject.
   - **Readability at tile size:** mentally shrink to 55 px — one bold focal subject with a
     clear silhouette must survive. Busy wide shots with many small figures = reject.
   - **NO text of any kind:** no letters, numerals, dates, captions, signatures, watermarks.
     A single legible glyph = reject.
   - **Craft:** correct anatomy, perspective and period detail; confident hatching; no AI
     artefacts (mangled hands, melted faces, garbled rigging). Museum-quality or reject.
   - **Historical plausibility:** costume, technology and setting match the event's date.
   If still failing after 3 attempts, log it to `docs/backlog.md` with the failure mode and
   move on — do not lower the bar to "good enough".

ORDER & BATCHING:
- Work in category batches: `world` → `science` → `art` → `national-da` → `national-de` →
  `national-en` → `kids` → static assets (bunny sheet, parchment, laurel, menu cards, icon
  master — same quality gate, transparent background where the manifest says so).
- After each batch: run `python scripts/pack-cards.py` (rebuild the shipped WebP + marker
  sidecar from the masters), then `node scripts/validate-assets.mjs`, fix/regenerate anything
  it flags, then make one local git commit (`feat(assets): <category> batch`). Never push.

DONE WHEN: every card has a master under `assets/card-masters/` and every non-manual manifest
entry has its file on disk, `python scripts/pack-cards.py` + `validate-assets.mjs` pass, and
`docs/factcheck-report.md` has zero OPEN rows (or each OPEN row has a matching skipped
image awaiting a catalog fix).
