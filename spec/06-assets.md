# Spec 06 — Asset pipeline & Codex fact-check duty (normative)

## Pipeline overview
1. `data/events/*.json` is the single source of truth (events + English `scene` prompts).
2. `node scripts/gen-asset-manifest.mjs` regenerates `assets/assets.json` from the catalog plus the
   static asset list (bunny sprites, icons, logo). **Never hand-edit `assets/assets.json`** — edit
   the catalog or the generator script and re-run.
3. **Image generation is done by Codex itself** using its own built-in image-generation
   capability: Codex reads `assets/assets.json`, prepends `assets/style.md` to each prompt, and
   writes the PNGs to the manifest paths. Idempotent: skip entries whose file already exists;
   delete a PNG to regenerate it. **Hard rule: do NOT use the user's API keys** — never call
   the OpenAI Images API via `scripts/gen-image.mjs`/`OPENAI_API_KEY` or any other key-based
   endpoint for asset generation. `scripts/gen-image.mjs` remains in the repo as harness
   legacy only; using it requires the user's explicit go-ahead.
4. `node scripts/validate-assets.mjs` is the executable gate: every manifest entry has a file,
   correct dimensions, non-empty, plausible size.

## Image requirements (cards)
- Per-pool card folders (T-051 / D10): `assets/cards/standard/<event-id>.png` for the Standard
  deck, `assets/cards/kids/<theme>/<event-id>.png` for the Kids deck. **1024×1024**, opaque
  background (the sketch IS the card face). The manifest `file` field (from `cardImgPath()`)
  is authoritative — Codex writes each PNG to the path the manifest gives.
- **Quality bar (hard requirements, also encoded in `assets/style.md`):**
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
- Reference images: `assets/reference/` may contain HistoryLine 1914-1918 card screenshots supplied
  by the user for style calibration. If present, study them before tuning `assets/style.md`;
  if absent, `assets/style.md` is self-sufficient. Never copy a reference composition 1:1.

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
- App icons (192/512/512-maskable/180), daily/free-play menu card art, parchment board
  background texture (tileable), settled-marker laurel (small, transparent).
- All listed in the static section of `scripts/gen-asset-manifest.mjs` with their own prompts.
- **Bluestar Games logos** (`assets/brand/bluestar-logo-on-dark{,-menu,-splash}.png`) are
  user-supplied brand assets — listed in the manifest as `provider: "manual"`, validated for
  existence, **never generated or restyled by the loop**. The user may deliberately refresh
  this set (the 2026-06-17 refresh is approved, T-053); the files in `assets/brand/` are then the
  approved set and must not be flagged or reverted in review. **Light-background variants**
  (`bluestar-logo-on-light{,-menu,-splash}.png`) are reserved for a future light-background
  placement: register them `provider:"manual"` and wire them only once the user supplies the
  PNGs — registering missing files would fail `validate-assets`.
- HUD button icons (home, restart, rules book, light bulb) are **inline SVG in the source
  HTML** (math quest pattern) — not image assets.

## Budget & batching
- ~220 card images + ~12 static assets. Generate in category batches (world → science → art →
  national-* → kids), running the validator after each batch, committing per green batch so a
  failed batch never blocks the previous ones.
