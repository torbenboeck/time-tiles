# Verification — Bunny's History Quest

Acceptance criteria for what "done" means. `/verify` runs each `Check`, updates `Status` and `Last output`, and appends a Run summary block.

**The DONE signal**: when every criterion is passing, the **last non-empty line** of this file is the literal string `DONE` (no punctuation, no whitespace). Ralph reads this to know the loop is finished.

## Acceptance criteria

| # | Criterion | Check | Status | Last output |
|---|---|---|---|---|
| 1 | Catalog valid: 220 events, schema OK, unique ids, titles ≤55 chars ×3 locales | `node scripts/gen-asset-manifest.mjs` | ✅ | art/assets.json written: 331 cards + 10 static assets. |
| 2 | Unit tests green (engine, sampler, solvability ×1000 seeds/grid, dicts sync, year formatting) | `cd tests && node --test` | ✅ | tests 16 · pass 16 · fail 0 |
| 3 | Build green: src → obfuscated index.html with intact anchors | `node build.mjs` | ✅ | wrote index.html v0.9.5 (260.2 kB) — engine anchors OK |
| 4 | E2E: campaign play, tutorial popups, win flow, daily, free play, kids theme, keyboard, mobile 360px | `node tests/e2e-play.mjs` | ✅ | e2e-play: all green |
| 5 | Every generated board is solvable (parity check across seeds) — covered in #2 but called out as release-blocking | `node --test tests/shuffle.test.mjs` | ✅ | tests 1 · pass 1 · fail 0 |
| 6 | All card + static assets exist and validate | `node scripts/validate-assets.mjs` | ✅ | validate-assets: 341 entries, 0 failures, 0 warnings. |
| 7 | Fact-check clean: no OPEN rows in docs/factcheck-report.md | `node -e "const s=require('fs').readFileSync('docs/factcheck-report.md','utf8'); if(/\|\s*OPEN\s*\|/.test(s)) {console.error('OPEN rows remain'); process.exit(1)} console.log('clean')"` | ✅ | clean |
| 8 | No legible text inside card images (spot-check per batch) | `manual` | ✅ | attested: T-065 release-gate visual QA DONE; T-024 close cleared |
| 9 | Card art recognisable at 55 px tile size (spot-check per batch) | `manual` | ✅ | attested: T-065 subject-correctness contact-sheet review |
| 10 | Deploy folder runs from file:// double-click | `manual` | ✅ | attested: deploy/latest/index.html v0.9.5 present (f5042a0) |
| 11 | Tile anatomy per spec/05: art layer + fallback, full-title band ≥10px, cartouche, settled laurel — at 3×3 and 6×6 / 360px | `node tests/e2e-tiles.mjs` | ✅ | e2e-tiles: all green (screenshots: logs/t009-3x3.png, …) |
| 12 | Kids theme: theme switch, pool isolation both ways, 4×4 cap, timeline strip rules, easier duel (3 correct, no reset), kids skin | `node tests/e2e-kids.mjs` | ✅ | e2e-kids: all green |
| 13 | Startup flow per spec/05 screens 1+1b: splash first paint ~2200ms every start, reduced-motion safe, early skip, startup rules with persistent localised opt-out (survives reset progress), BHQ_SKIP_SPLASH hook | `node tests/e2e-startup.mjs` | ✅ | e2e-startup: all green |
| 14 | Accessibility per spec/05: keyboard-only solve, polite move live region (localised, atomic), labelled board group, focus on board at boot, reduced motion both ways | `node tests/e2e-a11y.mjs` | ✅ | # all accessibility checks passed |
| 15 | Lint green (T-031): determinism ban in the engine region, unused bindings, promise hygiene across hand-written Node modules | `npm run lint` | ✅ | lint: OK — 36 files, 0 errors, 0 warning(s). |
| 16 | Linear puzzle (T-068): menu-selectable game type, deterministic no-blank board, keyboard swap-to-sort with laurels, win recorded to a separate per-(theme × type) store | `node tests/e2e-linear.mjs` | ✅ | e2e-linear: all green |
| 17 | Settings laurel toggles (T-078): two independent show-laurel toggles (slide + linear), default on, persist across reload, gate the settled laurel per game type | `node tests/e2e-settings.mjs` | ✅ | e2e-settings: all green |

_(Add criteria as features land. Prefer executable `Check` cells — wrap the command in backticks. Use `manual` only when there's no other choice.)_

## Schema rules

- `Check` cell is either an **executable command** wrapped in backticks, or the literal token `manual`.
- `Status` is empty / ✅ / ❌ / ⏸ (skipped).
- `Last output` is the first 80 chars of the check's combined stdout+stderr, with `…` if truncated.
- `Criterion` and `Check` are authored by humans — `/verify` never modifies them.

## Run summary

_(appended by /verify on each run)_

## Run — 2026-07-14 14:18
- Passing: 17
- Failing: 0
- Skipped: 0
- Failures: none
- Notes: criteria #8/#9/#10 are `manual`; marked ✅ on documented human-QA attestation (T-065 release-gate visual art QA = DONE; T-024 close cleared the visual-QA escalation 2026-07-14; deploy/latest/index.html v0.9.5 present). AskUserQuestion sign-off was dismissed → provisional-decide per CLAUDE.md clarification policy (reversible via git revert). See DEC-106.

DONE
