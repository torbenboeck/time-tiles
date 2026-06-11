# Plan — Bunny's History Quest

## Goal

A polished single-file sliding-tile puzzle game where tiles are illustrated historical-event
cards arranged into chronological order. 100-level campaign (3×3 → 6×6) in themed chapters,
Daily puzzle, Free play; Standard + Kids themes; da/en/de locales. Spec in `spec/` is normative.

## Scope

- **In scope:** everything in `spec/00-overview.md` … `spec/06-assets.md`.
- **Out of scope (v1):** server features, accounts, leaderboards, per-event fact lines on the
  win screen (backlog), content filters by tag (tags are authored, filter UI deferred),
  additional locales.
- **Hard constraints:** determinism, guaranteed solvability, catalog as single source of truth,
  no text baked into card images, kids-pool isolation, icon-first UI, Bluestar branding,
  Codex-native image generation (never the user's API keys), local-only git. See `CLAUDE.md`.

## Phases

1. **Phase 1 — Bootstrap.** Repo scaffolding (done in interactive session), Node test harness
   runs green, build pipeline (`src/index.src.html` → `index.html`) producing a hello-board.
2. **Phase 2 — Engine vertical slice.** DOM-free engine: catalog loader, seeded sampler,
   solvable shuffler, move logic, solved-detection. Unit tests incl. 1000-seed solvability per
   grid size. One playable 3×3 level end-to-end with placeholder art.
3. **Phase 3 — Campaign & modes.** 100-level config, chapters, tutorial popups (levels 1–3
   visible years + mandatory "years disappear" popup), Time Duel help minigame, icon HUD +
   menu screen with Bluestar branding, stars, win/timeline recap,
   Daily, Free play, localStorage progress per theme.
4. **Phase 4 — Theming & localisation.** Standard/Kids skins, bunny host integration, full
   dict coverage + sync test, year-display formatting (BC/circa/century/mya).
5. **Phase 5 — Assets.** Codex generates cards per category batch from art/assets.json
   (fact-check duty per `spec/06-assets.md`, never the user's API keys), validate via
   `validate-assets.mjs`, static assets, icons, PWA manifest.
6. **Phase 6 — Acceptance.** E2E (Playwright) for play/mobile/modes, performance at 6×6 on a
   360 px viewport, polish, until `verification.md` ends with `DONE`.

## Risks

- **Image quality/recognisability at tile size** — mitigated by style.md composition rules +
  reject/regenerate loop; validate visually per batch.
- **Hidden-year frustration** — mitigated by settled-marker feedback, the Time Duel help
  (earned year-reveal), tutorial framing.
- **Catalog factual errors** — mitigated by the Codex fact-check gate and
  `docs/factcheck-report.md` workflow.
- **220-image generation cost/time** — batch per category, idempotent skips, commit per batch.

## Open questions

- `[OPEN]` Should the win-screen timeline recap include a one-line fact per event (extra ~220×3
  localised strings)? Deferred to backlog; decide after Phase 3.
