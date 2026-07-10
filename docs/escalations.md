# Escalations — Bunny's History Quest

Entries here halt the Ralph loop until a human resolves them (see CLAUDE.md,
Clarification & escalation policy).

## NEEDS-HUMAN: run the out-of-loop Codex image-generation pass for the 8 remaining `bhq-placeholder` assets (or confirm they are already delivered), then re-run the loop — until then every remaining task is blocked (2026-07-10)

**Why this halts, not a provisional decision.** The autonomous loop has completed all code
work it is permitted to do. All mechanical gates are green as of 2026-07-10:

- unit tests 16/16, build green (byte-reproducible `index.html` v0.9.4 + `manifest.webmanifest`
  + `sw.js`), lint 0 errors / 0 warnings (36 files), `validate-assets` 341/0/0, working tree clean.

Every remaining task in `tasks.md` depends on the **same external dependency** — the
out-of-loop Codex built-in image-generation track delivering real art for these **8 assets that
still carry the `bhq-placeholder=1` PNG marker**:

1. `art/bunny/bunny-spritesheet.png`   (static — bunny mascot)
2. `art/icons/icon-master.png`          (static — 1024px icon master; app icons are derived)
3. `art/ui/board-parchment.png`         (static — board texture)
4. `art/ui/menu-campaign.png`           (static — menu card)
5. `art/ui/menu-daily.png`              (static — menu card)
6. `art/ui/menu-freeplay.png`           (static — menu card)
7. `art/ui/settled-laurel.png`          (static — settled-tile laurel)
8. `art/cards/standard/national-da-010.png`  (card — re-flagged by T-076 for a corrected scene)

The loop **cannot** resolve any of them itself:

- **T-024** (`[~]`) — the 7 static illustrations (#1–7) require Codex's native out-of-loop
  image generation. The loop has no image-gen and must never use the user's API keys
  (`OPENAI_API_KEY`, `scripts/gen-image.mjs`) — hard invariant. Closing it now would be a
  false close (same honesty bar the card batches T-019–023 were held to).
- **T-028** (`[ ]`, first unchecked) — its explicit GUARD forbids writing `DONE` while ANY
  `bhq-placeholder` marker exists. 8 remain ⇒ `DONE` is blocked. (Note: `validate-assets`
  passes because it checks format only, not placeholder-ness — the guard is the real gate.)
- **T-056** (`[ ]`) — the `art/`→`assets/` rename is on a deliberate HOLD (reconfirmed one
  commit ago in T-057): it is a large-blast-radius refactor of the exact tree the out-of-loop
  Codex art track is still writing these 8 placeholders into (T-051 HOLD collision). Doing it
  now would break the art hand-off.

There is no responsible provisional decision: generating the art is forbidden, writing `DONE`
would be dishonest and violates the guard, and T-056 is a reconfirmed HOLD. This blocks **all**
remaining tasks — the loop's terminal state until the art lands.

**Resolution (human action):**
1. Run the out-of-loop Codex built-in image generation for the 8 assets above, from
   `art/assets.json` + `art/style.md` (adult = sepia pen-and-ink engraving for
   `national-da-010`; static illustrations per their manifest prompts). `national-da-010`'s
   scene was already corrected in the catalog by T-076 — regenerate to that scene.
2. Verify each on-style + on-subject (T-065 method) and confirm no baked-in text/logos.
3. Delete this escalation entry.
4. Re-run the loop. It will then: close T-024, run the full T-028 verification sweep
   (including the manual visual/deploy criteria #8/#9/#10 and the T-065 duplicate-hash +
   subject-correctness gate), and — if all green with zero placeholders — write `DONE`.
   T-056 stays deferred (its own HOLD) unless you lift it; it does not block `DONE`.
