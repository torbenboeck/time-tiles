# Handoff — Time Tiles (repo: bunnys-history-quest) — 2026-06-17

## What this project is
A sliding-tile (n-puzzle) chronological-ordering game: arrange illustrated history-event cards
in date order. Single-file vanilla HTML/JS. Localised da/en/de. Bluestar Games; **Bunny is the
mascot only** — the game is now named **"Time Tiles"** (brand kept untranslated in all 3 locales).
Built by an autonomous "Ralph" loop (`scripts/run-supervised.sh`) with a Claude-Code review gate.

## Status: ALL dev/content work is DONE and committed
Recent commits (newest first): watch fix → science art → T-054 series docs → T-053 logos →
T-052 rename to Time Tiles → T-050 kids themes. Done count ≈ 39 tasks. Specifically delivered:
- **Gender balance**: +54 woman-led events; collective/crowd cards cast mixed (no existing card regenerated).
- **Deep time**: new "nature" category + "Dawn of Time" opening chapter; engine year format for billions/millions.
- **Kids standalone game**: 4 themes (Natur & dyr, Opfindelser, Oldtid & eventyr, Rumfart), 87 kids events,
  colourful children's-book art style, menu **Voksen/Barn** choice.
- **Brand**: renamed to **Time Tiles**; adopted user's refreshed Bluestar dark logos (light variants deferred to T-051).
- **Series conventions** documented (docs/series-conventions.md).

## Ralph loop = IDLE / done (do NOT restart it)
The only OPEN tasks left are all **ON HOLD**, so restarting just idles again:
- **T-051** — folder reorg (art/→assets/, per-pool folders). ON HOLD: collides with live Codex art gen. Do it LAST.
- **T-019…T-024, T-028** — the old image batch + final DONE sweep. ON HOLD: art is generated out-of-loop by Codex.

## In flight: Codex art generation (separate Codex session, out of loop)
- **Done so far**: world (43) + all science (32). **Remaining adult**: art, national-da/de/en, the new
  woman-led cards, the 10 nature deep-time cards (all sepia, adult style). **Then**: a dedicated COLOURFUL
  kids run (kids-* only).
- **Mechanism**: Codex processes any PNG with text-chunk `bhq-placeholder=1`, skips `bhq-art=real`, resizes
  1254→1024 opaque, fact-checks first (discrepancy → OPEN row in `art/cards/_factcheck-codex.md` + skip),
  tags generated files `bhq-art=real`. **No git; writes only under `art/cards/`.**
- **Commit Codex art when Ralph is idle** (it is, now) — so you can commit at each checkpoint freely.

### Codex resume prompt (adult cards — paste as-is)
```
Resume generating card art with your built-in image generation. Continue with the art-* batch next.
- Process ONLY cards whose PNG at art/cards/<id>.png still carries bhq-placeholder=1 AND whose id does
  NOT start with "kids-". Skip any file already carrying bhq-art=real. After saving, embed bhq-art=real.
- Covers all remaining adult cards: art-*, national-da/de/en-*, nature-* (no people), and the new woman-led
  cards (art-026+, world-051+, national-*-026, science women). Woman-led events center the woman.
- Prepend art/style.md verbatim. Read per-card data from data/events/*.json. Output 1024x1024 OPAQUE PNG
  (generator emits ~1254; resize). NO text in the image. Sepia pen-and-ink engraving (adult pool).
- FACT-CHECK first; discrepancy → OPEN row in art/cards/_factcheck-codex.md + SKIP; else generate.
- No git. Write ONLY art/cards/*.png and art/cards/_factcheck-codex.md. validate-assets after each batch.
  STOP at safe checkpoints with a short summary. Do NOT commit — the user will.
```
(The dedicated **kids colourful prompt** is still to be written — ask the assistant for it after the
adult art is done. It must process only `kids-*` placeholders, same rules, colourful style from art/style.md.)

## Open issues / next steps (in order)
1. Finish adult art via the resume prompt above (art → national → women → nature). Commit at checkpoints.
2. **9 OPEN fact-check rows** to resolve (world-003/006/014/016/019; science-001/015/037/041): a small
   catalog-fix task confirms/corrects year/title, removes OPEN, then those last cards can generate.
3. Dedicated colourful **kids** art run.
4. Lift the **T-051** HOLD and run the folder reorg.
5. **Final deploy**: `node scripts/deploy.mjs` → `deploy/<version>/` (bumps version), then host it for the PWA.
   NOTE: a premature **v0.5.0** WIP was deployed earlier (old name + placeholders) — redo a clean deploy at the end.

## Coordination rules / gotchas
- **Local-only**: never add a remote or push (hook-enforced). Deploy is a local folder; hosting is the user's step.
- **One git writer at a time**: don't commit Codex art while Ralph runs (Ralph is idle now, so fine).
- **The assistant's sandbox view lags/corrupts** (git internals, kids.json, card counts often look wrong/invalid
  in its view) — **trust the host** (actual commits, green tests, Codex's own report) over the sandbox view.
- **Bluestar logos** in art/brand/ were intentionally refreshed by the user — this overrides the old
  "never regenerate logos" invariant; the current files are the approved set.
- **Folder rename** of the repo itself (bunnys-history-quest) is optional/cosmetic — do it later with the loop
  and Cowork fully closed; not required (players only see "Time Tiles").

## Scheduled task
`ralph-progress-check` runs every 10 min, now **strictly read-only** (only reads + reports; cannot build/
deploy/commit). Disable it once everything ships. (The `watch-progress.sh` dashboard was fixed to stop the
false "ESCALATION raised" alarm.)
