# Tasks — Bunny's History Quest

State lives in this file. Ralph picks the first `- [ ]` line, completes it fully, marks `- [x]`, and at the end of the iteration moves the `- [x]` line down into the `## Done` section. Don't store progress notes in Claude's context.

## Conventions

- `- [ ]` pending, `- [x]` done, `- [~]` in-progress (rare; Ralph normally completes in one shot).
- Task IDs are `T-NNN`, monotonically increasing, **never reused**.
- Tasks are imperative outcomes: "Add X endpoint", "Make Y deterministic"; not "Look into Z".
- A task is done when its acceptance line (after `--`) is verifiable.

## Idempotency rule (critical for Ralph)

A task ID must appear **exactly once across `## Tasks` + `## Done` combined**. Before marking a task done, Ralph must:

1. Search both sections for the T-ID.
2. If the T-ID exists in `## Done` already (e.g. a previous iteration moved it but then crashed before removing from Tasks), delete the duplicate in `## Tasks` instead of marking and re-moving.
3. Otherwise: mark `- [x]` in place, then move the line to `## Done`.

This prevents the failure mode where an iteration marks a task done, fails before the move, and the next iteration sees both an unchecked entry and a Done entry.

## Tasks

- [ ] T-048 -- Kids art style -> colorful per docs/balance-and-deep-time-workorder.md D9: update the kids sub-style in art/style.md to bright full-color children's-book illustration (gouache/watercolour, friendly); adult sepia engraving unchanged -- rule present; no already-generated card regenerated
- [ ] T-049 -- Menu Voksen/Barn choice + kids standalone wiring: spec/05 (menu start choice), spec/02 (kids theme progression), pool/level logic, localized labels da/en/de -- kids-pool isolation preserved; determinism + solvability green across seeds; e2e covers choosing Barn and playing a kids level
- [ ] T-050 -- Build the 4 kids themes per docs/kids-game-content.md (Natur & dyr, Opfindelser, Oldtid & eventyr, Rumfart): redistribute existing kids-001..035 into themes; author the new kid events (da/en/de titles + kid-friendly scenes, all datable) to ~20-24/theme; regenerate manifest; placeholders -- dict-sync + validate-assets green; years strictly distinct within a theme; kids-pool isolation preserved
_(T-051 is ON HOLD until the user confirms ALL card art is generated and committed: it moves image files and rewrites manifest paths, which collides head-on with the live Codex generation. DEFER it — do not run it, do not escalate — until the HOLD is removed.)_
- [ ] T-051 -- Folder reorg per D10: per-pool art folders (e.g. art/cards/standard/, art/cards/kids/<theme>/); update the manifest generator paths + in-game image refs + validate-assets to match; nothing deleted (Codex places/moves files) -- validate-assets green; game still loads all art

_(Art for the new cards (woman-led = center the woman; deep-time = no people) is generated OUT OF LOOP by the separate Codex session — NOT a worker task. T-019…T-024 + T-028 remain ON HOLD below.)_

_(T-019…T-024 + T-028 are ON HOLD — user decision 2026-06-15, supersedes the DEC-075 unblock. Real card art is being generated OUT OF LOOP by a separate Codex session (fact-check findings go to `art/cards/_factcheck-codex.md`); temporary placeholders are kept until it finishes. The worker MUST DEFER these tasks: do NOT generate art, do NOT escalate — just idle. Resume only when the user confirms real art is in, merges `art/cards/_factcheck-codex.md` into `docs/factcheck-report.md`, and removes this HOLD. (A superseding DEC should be logged host-side; the assistant left `docs/decisions.md` untouched to avoid clobbering DEC-068…075 from its stale view.))_

- [ ] T-019 -- Generate card assets batch: world (50) — Codex generates images ITSELF from art/assets.json + art/style.md (NEVER via the user's API keys, see `spec/06-assets.md`) with fact-check duty -- validate-assets green for batch, factcheck-report has no OPEN rows
- [ ] T-020 -- Generate card assets batch: science (35) -- same gates as T-019
- [ ] T-021 -- Generate card assets batch: art (25) -- same gates as T-019
- [ ] T-022 -- Generate card assets batch: national-da + national-de + national-en (75) -- same gates as T-019
- [ ] T-023 -- Generate card assets batch: kids (35) -- same gates as T-019
- [ ] T-024 -- Generate static assets (bunny sheet, parchment, laurel, menu cards, icon master; Bluestar logos are pre-existing in art/brand — never regenerate) + derive app icons + PWA manifest -- validate-assets green, installable
- [ ] T-028 -- Full verification sweep; update `verification.md` statuses; write `DONE` when all green -- verification.md ends with DONE (GUARD: no asset may still carry the `bhq-placeholder` PNG marker — real Codex art must have replaced every placeholder before DONE)

_(add tasks below as `/plan` refines, or by hand for ad-hoc work)_

## Done

_(completed tasks accumulate below for traceability; Ralph moves `- [x]` lines down here at the end of each iteration -- after applying the idempotency rule above)_

- [x] T-000 -- Interactive bootstrap: template adapted, spec/ written, catalog (220 events) authored, art pipeline + manifest generator, dicts, plan/tasks/verification seeded
- [x] T-001 -- Set up Node test harness + package.json (terser, obfuscator, playwright dev-deps) -- `node --test tests/` exits 0 with a trivial passing test
- [x] T-002 -- Build pipeline: `src/index.src.html` with @@ENGINE@@ anchors → `build.mjs` → obfuscated `index.html` -- build runs green, index.html opens to a placeholder page
- [x] T-003 -- Catalog loader + validator: merge `data/events/*.json`, schema-check per `spec/03-content.md` -- unit test rejects bad fixtures, accepts real catalog (220 events)
- [x] T-004 -- Seeded RNG + event sampler (distinct years, proximity tiers, stepwise relaxation) -- unit tests for determinism and tier behaviour
- [x] T-005 -- n-puzzle engine: state, moves, row/col multi-slide, solved detection -- unit tests cover all move cases on 3×3..6×6
- [x] T-006 -- Solvable shuffler (seeded random walk, no immediate undo, min-distance reject) + parity checker -- 1000-seed solvability test green for each grid size
- [x] T-007 -- Campaign level config per `spec/02-progression.md` (bands, chapters, knobs) -- `genCampaignLevel(n, salt)` deterministic, unit-tested for L1, L4, L16, L41, L71, L100
- [x] T-008 -- Playable 3×3 vertical slice in the page: render board, tap-to-slide, win detection, placeholder card faces (title-only tiles) -- e2e smoke completes a scripted solve
- [x] T-009 -- Tile renderer: image + title overlay band + year cartouche + settled-marker per `spec/05-ui-theming.md` -- visual check at 3×3 and 6×6 / 360px
- [x] T-010 -- Tutorial popups L1–3 (visible years; mandatory "years disappear from level 4" popup) -- e2e asserts popup sequence and year visibility flip at L4
- [x] T-011 -- Time Duel help minigame (light-bulb HUD button → modal, 5/3 correct pairwise placements, 5s year-reveal reward) + star scoring per `spec/01-gameplay.md` -- unit tests for pair sampling/gap rules and star thresholds; e2e wins a duel and sees the reveal
- [x] T-012 -- Win sequence: year reveal → timeline recap → stars → next level; campaign progress in localStorage per theme -- e2e covers win flow and persistence
- [x] T-029 -- Icon HUD bar per `spec/05-ui-theming.md` (inline-SVG home/restart/rules/light-bulb, 44×44, aria-labels, confirm dialogs, rules overlay) -- e2e exercises all four buttons
- [x] T-030 -- Menu screen per math quest pattern: splash with Bluestar logo, icon-led mode cards, settings/theme/locale icon row, Bluestar menu-footer logo -- visual check vs bunnys-math-quest menu
- [x] T-013 -- Chapter/level select screens with linear unlock and progress rings -- e2e navigates menu → chapter → level → game
- [x] T-014 -- Daily puzzle mode per `spec/04-modes.md` (date+locale seed, streak, share string) -- unit test: same date+locale ⇒ same board; different locale ⇒ different
- [x] T-015 -- Free play mode (grid/category/difficulty pickers, replay seed codes) -- e2e creates and replays a board from its code
- [x] T-016 -- Kids theme: kids-pool campaign, 4×4 cap, easier Time Duel (3 correct, no reset), timeline strip, brighter skin -- e2e switches theme and verifies pool isolation
- [x] T-032 -- Splash + startup-rules flow per spec/05 §Screens 1+1b: splash (Bluestar logo) ~2200 ms on every start and FIRST visible paint (no board/menu flash — known bunnys-word-quest bug), early-dismissible, reduced-motion safe; after splash the rules overlay auto-opens with a localised "don't show again" checkbox persisted as a setting (survives reset progress); rules still reachable via book icon (no checkbox there) -- e2e: cold load paints splash before any board/menu element; rules auto-open, checkbox opt-out honoured across reload; dict sync green in all three locales
- [x] T-017 -- Localisation: dict loader, sync test (identical keys da/en/de), year formatting incl. BC/circa/century/mya -- unit tests per locale
- [x] T-018 -- Bunny integration per `spec/05-ui-theming.md` (menu idle, popup speaker, win celebration; prominent in Kids) -- visual check both themes
- [x] T-025 -- Accessibility pass per `spec/05-ui-theming.md` (keyboard play, focus, live region, reduced motion) -- e2e keyboard-solves a level
- [x] T-026 -- Performance/polish: 6×6 on 360px viewport, lazy image loading with placeholder fallback -- e2e mobile run green
- [x] T-027 -- Deploy script + version bump (pattern from bunnys-math-quest) -- `node scripts/deploy.mjs` produces runnable `deploy/<version>/` (also fixed the Node-22-red test command → `cd tests && node --test`, resolving B-009 / DEC-002)
- [x] T-031 -- ESLint (flat config, ESLint 8.57 / Node-16 floor) wired into the merge gate: bans nondeterminism tokens in the extracted engine region, promise hygiene + unused bindings on Node modules; self-test proves the ban fires -- `npm run lint` green and part of self-verify (DEC-061/062)
- [x] T-033 -- Tutorial popup: shared Tab focus trap (`trapTab`, applied to the tutorial, win, and Time-Duel aria-modal dialogs) + `aria-describedby="tutorialBody"` on the tutorial dialog (backlog B-006) -- e2e-play asserts Tab/Shift+Tab keep focus inside the open tutorial dialog and the dialog exposes `aria-describedby`; win modal also gains its first keydown branch (DEC-066: trap Tab, no Escape binding)
- [x] T-034 -- Time Duel: thread `config.locale` into the duel pool resolution so the pool follows the pinned config locale, not the active UI locale (backlog B-004) -- `startDuel` now resolves `themePool(...)` from `game.config.locale || locale` (same as the board's `buildGame`), fixing daily + free in one line; campaign (no config.locale) still uses the UI globe. e2e-play step 20 plays a da-pinned replay code under the en UI globe and pins the duel stream to the da pool. Daily-parity decision logged (DEC-067: pre-fix UI-locale behavior was NOT correct). Pre-existing e2e-tiles red noted as B-010.
- [x] T-036 -- Win/Time-Duel polish: ~300 ms correct-answer hold before the pair swap (`DUEL_SWAP_MS`, gated by a `duelSwapping` flag, skipped under reduced motion via new shared `prefersReducedMotion()`) + dedicated `win.stars.aria` "{n} of {m} stars" key in all three dicts, used at the win screen + level-select node (kept `win.stars` for the chapter star-total label). `bhqTest.duelSwapping()` hook lets e2e wait out the hold; e2e-play step 11 asserts the hold engages, step 21 asserts reduced motion skips it, step 6 asserts the stars aria. dict-sync green (DEC-069, B-007)
- [x] T-035 -- Localisation: fix `daily.streak` pluralization at n=1 — added `daily.streak.one` singular sibling in all three dicts + `fmtN(key,n,vars)` selector (prefers `.one` at n===1, else base/plural). Both call sites (win panel, menu card) converted; dicts.test.mjs gains a per-locale n=1/n=2 rendering test + the keys in the dynamic-families allowlist; e2e-play step 18 expects the singular for a streak of 1 (DEC-068, B-003) -- n=1 renders grammatically in da/en/de; dict-sync test green
- [x] T-037 -- Win screen: clear `#winStars` textContent + aria-label whenever a non-starred (free-play) win renders, so no stale star markup lingers in the hidden element (backlog B-005). Free play is the only non-starred mode — daily keeps its stars (spec/04). e2e-play step 19 asserts `#winStars` is cleared after the free win, following the session's earlier starred campaign + kids-daily wins (load-bearing). DEC-070
- [x] T-042 -- Temporary swappable placeholder art for all 227 non-manual assets (procedural, no API keys, NO baked-in text, tagged PNG `bhq-placeholder=1`) so the board is playable and `validate-ass
- [x] T-044 -- Deep-time year format: new `deep-time` precision token in the engine formatter (`formatDeepTime`), catalog validator (`PRECISIONS` + shared deep-time magnitude guard with `mya`), and spec/03 — auto-selects billions (`|year|>=1e9`) vs millions, one decimal with trailing `.0` dropped, locale decimal comma in da/de ("c. 13.8 billion years ago" / "ca. 13,8 mia. år siden" / "vor ca. 13,8 Mrd. Jahren"; "c. 540 million years ago"). Engine stays DOM-free/deterministic; `mya` unchanged. Year l10n stays in the engine (DEC-054), so no dict keys added — dict-sync stays green. 11 formatYear matrix rows + validator accept/reject rows added -- node --test 13/13, build, lint green; adversarial review PASS (DEC-078)
- [x] T-045 -- New "nature" (Deep Time) category + "Dawn of Time" opening chapter: prepended Ch1 (nature pool) → 11 chapters / 110 levels, grid bands shifted +10 (spec/02), nature added to spec/03 file table + `CATEGORIES`, localized category name (en "Deep Time" / da "Naturhistorie" / de "Naturgeschichte") + chapter.1 "Dawn of Time"/"Tidernes morgen"/"Anbeginn der Zeit"; 10 nature events (nature-001..010, deep-time precision, no-people scenes, distinct years) in data/events/nature.json; nature isolated to its own chapter (excluded from mixed/themePool/free play so deep-time years can't corrupt normal-era boards); regenerated manifest (284), 10 placeholders (281 existing untouched), nature palette; deep-time/mya manifest prompt phrasing fixed; campaign/catalog/build/dicts tests + e2e (kids 41→51, mobile/tiles 71→81) updated -- node --test 13/13, build, lint, validate-assets (294), e2e play/kids/startup/a11y/mobile green; kids-pool isolation preserved; solvability across seeds green. Adversarial review PASS (DEC-079; fixed `menu.campaign.desc` 100→110 ×3 locales on first cycle). Pre-existing e2e-tiles red deferred (B-010).
- [x] T-046 -- Add the 5 kids deep-time events (kids-041..045: Big Bang, first sea life, giant dinosaurs, first mammals, first people make fire) to data/events/kids.json with da/en/de titles + no-people scenes; deep-time/mya precision (year ≤ -1,000,000); regenerated manifest (289 cards, +5 kids prompts with binding fact-check-first instruction); 5 tagged `bhq-placeholder` PNGs (kids-041..045.png); test counts bumped 284→289 / kids 40→45 in catalog.test + build.test -- node --test 13/13, build, lint, validate-assets (299) green; kids-pool isolation preserved (category `kids`, standard pools untouched); no new dict keys (reuses `category.kids` + `deep-time` sub, year l10n in engine). Adversarial review PASS (DEC-080). Bundled forward-planning docs (kids-standalone D7–D10, T-048..051 queue, docs/kids-game-content.md) landed alongside — additive docs, review-cleared. Pre-existing e2e-tiles red deferred (B-010).
- [x] T-047 -- art/style.md: added a "Collective / crowd scenes are gender-mixed" rule under Consistency rules — group events (elections, parliaments, councils, treaty signings, UN, assemblies, congregations, marches, courts, crowds) show a realistic mix of women and men, never all-male; a card centred on one specific documented person still depicts that person; governs new + not-yet-generated cards only, already-generated cards left as drawn and NOT regenerated (D3) -- rule present in art/style.md; build/lint/tests 13/13/validate-assets(299) green; manifest unaffected (style.md is prepended at gen time, not embedded); adversarial review PASS
- [x] T-043 -- Add the 54 woman-led catalog events per `docs/balance-and-deep-time-workorder.md` (science-036..050, art-026..036, world-051..061, national-da-026..030, national-de-026..031, national-en-026, kids-036..040) to data/events/*.json with da/en/de titles + woman-centered scenes; regenerated art/assets.json; placeholders for the 54 new cards only (46 real cards preserved; gen-placeholders.py now non-destructive) -- node --test 13/13, build, lint, validate-assets (284) green; years strictly distinct among new events per category (3 canonical collisions with existing tolerated per sampler, DEC-077); existing events untouched. Adversarial review PASS.
