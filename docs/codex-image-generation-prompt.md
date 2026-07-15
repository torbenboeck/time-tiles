# Codex prompt — generate all card & static images

Paste the prompt below into a Codex session that has this repository as its working folder.
(It is also reusable for partial re-runs: existing PNGs are skipped, so you can delete bad
images and run it again.)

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
3. Read `assets/assets.json` — the complete manifest. Every entry has `file` (output path) and
   `prompt` (content). Skip any entry whose file already exists, and skip every entry with
   `"provider": "manual"` (the Bluestar logos are pre-existing brand assets — never generate
   or restyle them).

FOR EVERY CARD IMAGE (`assets/cards/<event-id>.png`), per image:
1. **FACT-CHECK FIRST (binding):** verify the event and year stated in the prompt against the
   historical record, and cross-check the full entry in `data/events/*.json` (year, precision,
   da/en/de titles, scene plausibility). On ANY discrepancy: append an OPEN row to
   `docs/factcheck-report.md` (format in that file), SKIP this image, continue with the next.
   On confirmation: append the event id to the verified list in the same file.
2. **Generate** at 1024×1024, opaque background, prepending the entire `assets/style.md` to the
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
- After each batch: run `node scripts/validate-assets.mjs`, fix/regenerate anything it flags,
  then make one local git commit (`feat(assets): <category> batch`). Never push.

DONE WHEN: every non-manual manifest entry has a file on disk, `validate-assets.mjs` passes,
and `docs/factcheck-report.md` has zero OPEN rows (or each OPEN row has a matching skipped
image awaiting a catalog fix).
