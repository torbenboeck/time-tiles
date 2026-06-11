# Spec 06 — Asset pipeline & Codex fact-check duty (normative)

## Pipeline overview
1. `data/events/*.json` is the single source of truth (events + English `scene` prompts).
2. `node scripts/gen-asset-manifest.mjs` regenerates `art/assets.json` from the catalog plus the
   static asset list (bunny sprites, icons, logo). **Never hand-edit `art/assets.json`** — edit
   the catalog or the generator script and re-run.
3. `node scripts/gen-image.mjs --manifest art/assets.json` generates images (style from
   `art/style.md` is auto-prepended to every prompt). Idempotent: existing files are skipped;
   delete a PNG to regenerate it.
4. `node scripts/validate-assets.mjs` is the executable gate: every manifest entry has a file,
   correct dimensions, non-empty, plausible size.

## Image requirements (cards)
- `art/cards/<event-id>.png`, **1024×1024**, opaque background (the sketch IS the card face).
- **Quality bar (hard requirements, also encoded in `art/style.md`):**
  - The depicted event must be **recognisable as that specific event** to someone who knows it —
    not a generic battle/ship/building. Include the distinguishing visual anchors from the
    `scene` text (e.g. the lunar module + flag for the Moon landing, the specific silhouette of
    the Eiffel Tower under construction).
  - **Single focal subject, bold composition** — must read at 55 px tile size. No busy
    wide-angle scenes with many small figures as the focus.
  - **NO text, letters, numerals, or dates inside the image.** Titles and years are rendered by
    the game as overlays (`spec/05-ui-theming.md`). This is a validation criterion: reject and
    regenerate any image containing legible text.
  - Historically plausible costume/technology/setting for the event's date.
- Reference images: `art/reference/` may contain HistoryLine 1914-1918 card screenshots supplied
  by the user for style calibration. If present, study them before tuning `art/style.md`;
  if absent, `art/style.md` is self-sufficient. Never copy a reference composition 1:1.

## Codex fact-check duty (binding instruction to the Codex reviewer / image generator)
When Codex (or any agent) processes a card asset, it must — **before** generating the image:
1. **Verify the event**: does the catalog's `year` (with its `precision`) match the historical
   record? Is the `title` accurate in all three locales? Is the `scene` historically sound
   (right people, technology, place)?
2. **On discrepancy:** do NOT silently edit the catalog and do NOT generate the image. Append a
   row to `docs/factcheck-report.md`:
   `| <event-id> | <field> | <catalog value> | <correct value + brief evidence> | OPEN |`
   …and skip that asset. A follow-up task fixes the catalog (and the dicts/titles if needed),
   marks the row RESOLVED, and re-queues the image.
3. **On confirmation:** generate, then append the id to the verified list at the bottom of
   `docs/factcheck-report.md`.
The asset batch is only complete when `docs/factcheck-report.md` has **zero OPEN rows** and
`validate-assets.mjs` passes — both are verification criteria.

## Static (non-card) assets
- Bunny sprite sheet (menu idle, popup speaker pose, win celebration, kids-theme idle/hop) —
  same sheet conventions as math quest (measured frame x-centers documented next to the file).
- App icons (192/512/512-maskable/180), Bluestar logo variants, daily/free-play menu card art,
  parchment board background texture (tileable), settled-marker laurel (small, transparent).
- All listed in the static section of `scripts/gen-asset-manifest.mjs` with their own prompts.

## Budget & batching
- ~220 card images + ~12 static assets. Generate in category batches (world → science → art →
  national-* → kids), running the validator after each batch, committing per green batch so a
  failed batch never blocks the previous ones.
