# Verification — Bunny's History Quest

Acceptance criteria for what "done" means. `/verify` runs each `Check`, updates `Status` and `Last output`, and appends a Run summary block.

**The DONE signal**: when every criterion is passing, the **last non-empty line** of this file is the literal string `DONE` (no punctuation, no whitespace). Ralph reads this to know the loop is finished.

## Acceptance criteria

| # | Criterion | Check | Status | Last output |
|---|---|---|---|---|
| 1 | Catalog valid: 220 events, schema OK, unique ids, titles ≤55 chars ×3 locales | `node scripts/gen-asset-manifest.mjs` |   |   |
| 2 | Unit tests green (engine, sampler, solvability ×1000 seeds/grid, dicts sync, year formatting) | `cd tests && node --test` |   |   |
| 3 | Build green: src → obfuscated index.html with intact anchors | `node build.mjs` |   |   |
| 4 | E2E: campaign play, tutorial popups, win flow, daily, free play, kids theme, keyboard, mobile 360px | `node tests/e2e-play.mjs` |   |   |
| 5 | Every generated board is solvable (parity check across seeds) — covered in #2 but called out as release-blocking | `node --test tests/shuffle.test.mjs` |   |   |
| 6 | All card + static assets exist and validate | `node scripts/validate-assets.mjs` |   |   |
| 7 | Fact-check clean: no OPEN rows in docs/factcheck-report.md | `node -e "const s=require('fs').readFileSync('docs/factcheck-report.md','utf8'); if(/\|\s*OPEN\s*\|/.test(s)) {console.error('OPEN rows remain'); process.exit(1)} console.log('clean')"` |   |   |
| 8 | No legible text inside card images (spot-check per batch) | `manual` |   |   |
| 9 | Card art recognisable at 55 px tile size (spot-check per batch) | `manual` |   |   |
| 10 | Deploy folder runs from file:// double-click | `manual` |   |   |
| 11 | Tile anatomy per spec/05: art layer + fallback, full-title band ≥10px, cartouche, settled laurel — at 3×3 and 6×6 / 360px | `node tests/e2e-tiles.mjs` |   |   |
| 12 | Kids theme: theme switch, pool isolation both ways, 4×4 cap, timeline strip rules, easier duel (3 correct, no reset), kids skin | `node tests/e2e-kids.mjs` |   |   |
| 13 | Startup flow per spec/05 screens 1+1b: splash first paint ~2200ms every start, reduced-motion safe, early skip, startup rules with persistent localised opt-out (survives reset progress), BHQ_SKIP_SPLASH hook | `node tests/e2e-startup.mjs` |   |   |
| 14 | Accessibility per spec/05: keyboard-only solve, polite move live region (localised, atomic), labelled board group, focus on board at boot, reduced motion both ways | `node tests/e2e-a11y.mjs` |   |   |
| 15 | Lint green (T-031): determinism ban in the engine region, unused bindings, promise hygiene across hand-written Node modules | `npm run lint` |   |   |
| 16 | Linear puzzle (T-068): menu-selectable game type, deterministic no-blank board, keyboard swap-to-sort with laurels, win recorded to a separate per-(theme × type) store | `node tests/e2e-linear.mjs` |   |   |
| 17 | Settings laurel toggles (T-078): two independent show-laurel toggles (slide + linear), default on, persist across reload, gate the settled laurel per game type | `node tests/e2e-settings.mjs` |   |   |

_(Add criteria as features land. Prefer executable `Check` cells — wrap the command in backticks. Use `manual` only when there's no other choice.)_

## Schema rules

- `Check` cell is either an **executable command** wrapped in backticks, or the literal token `manual`.
- `Status` is empty / ✅ / ❌ / ⏸ (skipped).
- `Last output` is the first 80 chars of the check's combined stdout+stderr, with `…` if truncated.
- `Criterion` and `Check` are authored by humans — `/verify` never modifies them.

## Run summary

_(appended by /verify on each run)_
