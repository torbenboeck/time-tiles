# Backlog — deferred, non-blocking items

Items the autonomous loop chose to DEFER rather than block on: non-critical, reversible
later without large blast-radius, and not blocking other tasks. Newest first. Each entry:
task id · the finding · why it was safe to defer · suggested fix. Review these with the
human at the end alongside docs/decisions.md.

(CRITICAL items — correctness, determinism, security, rules fidelity, invalid a11y
markup — are never deferred here; they are fixed or escalated.)

---

## B-019 — Bash hook · unmodelled shell spellings (residual class, open)

- **Finding (Codex reviews on bunnys-word-quest, 20261125-114130 to 20261125-181657):** each
  round found a new spelling that the Bash hook's normaliser (`.claude/hooks/payload.mjs`,
  `.codex/` copy) did not model, and so did not block. The hook is a tripwire, not a sandbox
  (DEC-129, Torben's decision of 2026-11-25); deliberate bypasses are contained by the pre-push
  hook, the `protect-main` ruleset and running the loop in a container/VM.
- **Stop rule:** a new bypass is a BLOCKER only if (a) it regresses a case in
  `scripts/smoke-perms.sh`, or (b) it is a spelling an agent would plausibly type by accident.
  Otherwise log it here (the command, the review that found it, the date) and move on.
- **Logged bypasses:** none open. The hooks are word-quest `a50928c`, which fixed the findings of
  20261125-181657 (`time -p`, a download piped into a group).
- **Suggested fix, if one becomes a blocker:** block the construct rather than model it, add the
  smoke case to both hook sets, change it in word-quest first and copy it here.

## B-018 — T-056 follow-up · nest authoring inputs under `assets/_src/` (series §3 full alignment)

- **Finding (T-056, DEC-115):** T-056 renamed `art/` → `assets/` but kept the authoring inputs
  (`assets.json`, `style.md`, `reference/`) flat at the tree root, excluded from deploy by the named
  `ART_AUTHORING` set. series-conventions §3 defines the full series-standard target as authoring nested
  under an explicit `assets/_src/` subfolder (deploy/SW-precache then simply exclude `_src/`).
- **Why deferred / safe:** purely cosmetic layout alignment — the running game never loads authoring
  inputs regardless of where they sit, so the current named exclusion already fulfils §3's "ship the tree
  minus authoring" intent. Not a determinism/solvability/catalog/a11y invariant; reversible.
- **Suggested fix:** `git mv assets/{assets.json,style.md,reference} assets/_src/`; repoint
  `gen-asset-manifest` output + `validate-assets` default + `gen-placeholders.py`/`gen-image.mjs` reads +
  the `assets/style.md` references; switch `deploy.mjs` to exclude the `_src/` dir instead of the three
  named entries; update spec/06 + series-conventions §3 notes. Guard with a deploy test that `_src/` is
  never shipped.

---

## B-017 — T-085 · No unconditional EXECUTABLE unit test for `scripts/crop-bunny-sheet.py`

- **Finding (adversarial review cycles 3–5, 2026-07-15):** the crop tool's promises — fixed-height
  output, tEXt-metadata preservation, `bhq-placeholder` skipping, marker-guarded idempotency,
  oversized-content rejection — are not exercised by an always-on test. `tests/bunny-sheet.test.mjs`
  asserts on the committed cropped PNG (the OUTCOME), not by running the script.
- **Why deferred / how handled now:** the script is **loop-side tooling** (like `enhance-cards.py`,
  `gen-placeholders.py`), not game runtime — not a determinism/solvability/catalog/a11y invariant, so
  non-critical. Its release-critical OUTCOMES **are** gated unconditionally in the node-only CI by the
  artifact test (crop marker present, `bhq-art=real` preserved, NOT a `bhq-placeholder`, and PNG ↔
  manifest `size` ↔ CSS `aspect-ratio` all consistent) — so a regression that reaches a committed
  sheet fails CI. A python-gated integration test was tried (cycle 3) but only SKIPS in the node-only
  CI (false confidence) and wrote fixtures outside the repo (invariant breach) — both were cycle-4
  findings, so it was removed. The behaviours were verified by hand at authoring time. Reversible;
  blocks nothing. Deferred at the 5-cycle review limit.
- **Suggested fix (human):** if executable coverage is wanted, add `python` + `pillow` to `ci.yml`
  (a deliberate, human-owned deviation from the series node-only CI, bunny-series-conventions §7),
  then reinstate an executable test that runs `crop-bunny-sheet.py` on synthetic fixtures written to
  the repo-local gitignored `tmp/` (never the system temp dir) and cleaned up after.

---

## B-016 — T-024 · Codex adversarial-review tool (`scripts/codex-review.sh`) can't run in this environment

- **Finding (2026-07-14, during T-024 close):** `bash scripts/codex-review.sh` produces no verdict.
  The configured model `gpt-5.6-sol` (`~/.codex/config.toml`) is rejected by `codex-cli 0.138.0`
  with *"requires a newer version of Codex"*, and every alternative model probed (`gpt-5.1-codex`,
  `gpt-5-codex`, `gpt-5.1`, `gpt-5.6`, `gpt-5.6-codex`, `gpt-5.1-codex-max`, `gpt-5-codex-max`,
  `gpt-5.6-codex-max`, `o4-mini`) is rejected on the ChatGPT-account auth with *"not supported when
  using Codex with a ChatGPT account"*. No CLI-version × account-supported model pair is available.
- **Why deferred / how handled now:** the review GATE was NOT skipped — DEC-063 defines it as an
  *adversarial Claude Code review*, so for T-024 an independent Claude subagent performed it
  (re-ran every verification command, VERDICT: PASS — see `docs/reviews/20260714-140000.md`). The
  loop must never use API keys, and upgrading the Codex CLI is a human/out-of-loop action, so this
  can't be self-fixed. Reversible; blocks nothing (the gate has a working fallback).
- **Suggested fix (human):** upgrade the Codex CLI to a build that supports `gpt-5.6-sol`, OR set
  `CODEX_REVIEW_CMD`/`~/.codex/config.toml` to a model the ChatGPT account + installed CLI both
  support. Until then the loop uses the Claude Code adversarial-review fallback for the gate.

---

## B-010 — T-042 · `tests/e2e-tiles.mjs` red since placeholder art landed (its "7 of 8 card images missing" premise is now stale)

- **Finding (probe 2026-06-15, discovered during T-034):** `node tests/e2e-tiles.mjs` times out at
  line 156, which `waitForFunction(() => imgs.length === 1 && imgs[0].complete …)` — it assumes
  exactly **one** `#board img.tile-art` loads and the other seven 404 and get removed (true while no
  real card art existed). DEC-065/T-042 (commit `cfd207a`) added swappable procedural placeholders at
  **every** card path, so all eight tiles now load art and the `=== 1` wait never settles. Confirmed
  **pre-existing and unrelated to T-034**: it fails identically against the committed `index.html`
  (before any T-034 edit), and T-034 touches only the Time-Duel pool locale + a free-play e2e step.
- **Why deferred (for T-034):** not a game defect — the board renders and plays with placeholder
  faces (e2e-mobile step 3 "placeholder fallback: parchment faces … plays across a move" is green);
  reversible test-only staleness; does not block T-034, whose own gate (unit `node --test` 170/170 +
  build + lint + e2e-play incl. the new step 20) is fully green. NOT deferrable-forever: it is
  `verification.md` criterion #11 and T-028's sweep will hit it.
- **Suggested fix (own task, or fold into T-028 alongside T-019…T-024 real art):** rework the
  anatomy test's art-loading waits for the placeholder reality — either drive it with a controlled
  fixture set (delete/empty the eight paths the seeded L1 board uses so the missing-art fallback path
  is still exercised), or assert "all tiles carry a loaded `tile-art` image" and move the
  missing-art-fallback assertion to a dedicated fixture. Re-check the same file's 6×6 art-count waits
  while there (same B-005 note that flagged the e2e art-count assumptions as art batches land).

## B-009 — T-027 · `node --test tests/` directory form broken under Node 22 (system Node upgraded 16→22)

- **Finding (probe 2026-06-15, T-027):** the project's normative test command `node --test tests/`
  (CLAUDE.md "Test command", `verification.md` criterion #2, `package.json` `test` script, DEC-002)
  now fails with `MODULE_NOT_FOUND` — Node 22 treats the bare `tests/` positional as a module
  entrypoint and tries to `require('…/tests')`. DEC-001/DEC-002 were written for Node 16.20.2 at
  `C:\Program Files\nodejs`, where the directory form discovered `*.test.mjs`; that path now
  resolves to **v22.13.0** (the system Node was upgraded — this is DEC-001's named "Node upgraded
  to ≥18/22" revisit trigger landing). The suite itself is fully green: `node --test tests/*.test.mjs`
  (shell-expanded paths) and `cd tests && node --test` both report **168 pass / 0 fail**.
- **Why deferred:** environmental, not a code/determinism/solvability defect; the tests pass under
  a working invocation, the game is unaffected, and the fix is reversible. Out of scope for a
  deploy-script task (would bundle a Node-runtime migration touching normative docs). NOT
  deferrable-forever: it blocks `verification.md` criterion #2 (and the `npm test` gate) — T-028's
  sweep will hit it.
- **Suggested fix (own task, or fold into T-028):** change the command to the Node-16-and-22-safe
  `node --test tests/*.test.mjs` in `package.json`, `CLAUDE.md`, and `verification.md` #2 (the shell
  expands the glob, so explicit file paths reach Node on both versions); update DEC-002 to record
  the Node-22 form. Also revisit DEC-001's playwright-core pin (≥18 now available) while there.
- **RESOLVED (T-027, DEC-002 revised):** the T-027 Codex review (20260615-101753) flagged this as
  blocking under "Never commit red", so the fix was applied in-PR rather than deferred.
  `package.json`, `verification.md` #2, and the CLAUDE.md test command now run
  `cd tests && node --test` (the sibling pattern) — the only form verified green across bash,
  cmd.exe, **and** `npm test` (168/168 each). The intermediate `node --test tests/*.test.mjs`
  passed under bash but still failed via `npm test`/cmd.exe (glob not expanded → 0 tests), so it
  was rejected. DEC-002 updated. The DEC-001 playwright-core pin revisit remains open (not blocking).

## B-008 — T-030 · reset-progress path has no e2e coverage
- **RESOLVED (2026-06-15, T-041 / DEC-074):** `tests/e2e-play.mjs` step 22 drives the real
  settings → reset-progress → confirm path against a session with accrued progress and asserts every
  `bhq-progress*`/`bhq-daily*` key is cleared while preference keys survive byte-unchanged.
- **PROMOTED (2026-06-15, DEC-064):** now tracked in the active queue as T-041.

- **Finding (reviews 20260612-113755 / 20260612-114427, non-blocking):** the settings
  overlay's reset-progress flow (confirm dialog → `clearProgress`) is the one path that
  mutates `localStorage` broadly, yet e2e 0c only exercises the sound/reduced-motion
  toggles.
- **Why deferred:** risk is low today — no `bhq-progress*`/`bhq-daily*` keys exist until
  T-012/T-014 land, and `clearProgress` is prefix-scoped and try-guarded; the assert is
  only meaningful once real progress exists.
- **Suggested fix:** in T-012, after the win-flow persistence assert, drive
  settings → reset-progress → confirm and assert progress keys are gone while
  `bhq-locale`/`bhq-theme`/`bhq-settings` survive.

## B-007 — T-011 · Time Duel / win-screen polish: pair-swap beat, dedicated stars aria string
- **PROMOTED (2026-06-15, DEC-064):** now tracked in the active queue as T-036.

- **Finding (review 20260612-003621, non-blocking):** (a) on a correct-but-not-won answer
  the next pair renders synchronously under the laurel flash — slightly abrupt pacing;
  (b) the `#winStars` aria-label reuses the `duel.progress` "{n} of {m}" string instead of
  a dedicated localised "x of 3 stars" phrase. (The same review's focus-trap note is
  already tracked as B-006, which names the Time-Duel modal.)
- **Why deferred:** both are presentation polish with no correctness or a11y-validity
  impact; the win choreography is T-012's scope and the localisation matrix is T-017's.
- **Suggested fix:** in T-012, give the correct-answer beat a ~300 ms hold before the swap
  (skipped under reduced motion); in T-017, add a `win.stars.aria` key ("{n} of {m} stars")
  to the three dicts.

## B-006 — T-010 · tutorial popup dialog: no focus trap, no `aria-describedby`
- **PROMOTED (2026-06-15, DEC-064):** now tracked in the active queue as T-033.
- **RESOLVED (T-033, DEC-066):** shared `trapTab` helper now traps Tab/Shift+Tab in the
  tutorial, win, and Time-Duel aria-modal dialogs (filtered to enabled+visible focusables);
  the tutorial dialog gained `aria-describedby="tutorialBody"`. e2e-play asserts focus never
  leaves the open tutorial dialog. (T-025's broader focus management for confirm/rules/settings
  remains its own scope; this fixes the three modals B-006 named.)

- **Finding (review 20260612-001245, non-blocking):** the `aria-modal="true"` tutorial
  dialog doesn't trap Tab — keyboard focus can reach board buttons behind the overlay
  (their clicks/keys are guarded by `tutorialOpen`, so nothing moves, but focus order is
  imperfect) — and the body text isn't linked via `aria-describedby`.
- **Why deferred:** input is functionally blocked while the popup is open (guards + e2e
  assert); the markup is incomplete, not contradictory; T-025 (accessibility pass) owns
  focus management and T-018 extends the popup card anyway.
- **Suggested fix:** in T-025, add a small focus trap shared with the win/Time-Duel modals
  and `aria-describedby="tutorialBody"` on the dialog.

## B-005 — T-009 · `bandFontCache` keyed on title text only; stale if T-013 switches levels in place
- **RESOLVED (2026-06-15, T-038 \ DEC-071):** `fitBandFont` now keys the cache on
  `span.textContent + '@' + tilePx`, so a tile-size change for an already-seen title no longer
  returns a stale fit. Forward guard for in-place level switching; adversarial review PASSed.
- **PROMOTED (2026-06-15, DEC-064):** now tracked in the active queue as T-038.

- **Finding (review 20260611-235703, non-blocking):** the title-band font cache and the
  `missingArt` set live for the page lifetime and the cache key is the title string alone.
  Correct today (one level per page load, tile size constant), but if T-013's level select
  swaps levels without a reload, a cached size computed for a different tile size would
  apply. Same review also notes the e2e missing-art waits assume no real card art exists
  yet (true until T-019+, DEC-024).
- **Why deferred:** cannot misbehave with the current one-level-per-load lifecycle;
  zero user impact now; trivially fixed at the point where the lifecycle changes.
- **Suggested fix:** in T-013, key the cache on `title + '@' + tilePx` (or reset both maps
  in `startLevel`); in T-019+/T-028, revisit the e2e art-count waits as batches land.

## B-004 — T-008 · dict `year.*` keys duplicate (and diverge from) the engine's `YEAR_L10N`

- **Finding (review 20260611-233101, non-blocking):** the dict files carry `year.*` strings
  the runtime never reads; the engine's `YEAR_L10N` is canonical per spec/03 §Year display
  rules, and the two already disagree on `year.mya`/`year.circa` phrasing.
- **Why deferred:** the dict keys are unused dead data; the shipped formatting comes from the
  engine and is spec-exact (pinned by tests in `tests/dicts.test.mjs`).
- **Suggested fix:** in T-017, either delete the dict `year.*` keys or make the engine read
  them — one source of truth before the localisation matrix lands.
- **RESOLVED (T-017, DEC-054):** the `year.*` keys were deleted from all three dicts; the
  engine is the single source of year localisation and `tests/dicts.test.mjs` now rejects
  any reappearing `year.*` dict key.

## B-003 — T-003 · catalog tests leave temp dirs behind
- **RESOLVED (2026-06-15, T-040 / DEC-073):** `tmpCatalogDir(t, files)` now registers
  `t.after(() => fs.rmSync(dir, {recursive:true,force:true}))`, so every loader-test fixture dir is
  removed when its test finishes. Verified net-zero new `bhq-catalog-*` temp dirs across a run.
- **PROMOTED (2026-06-15, DEC-064):** now tracked in the active queue as T-040.

- **Finding (review 20260611-220503, non-blocking):** `tests/catalog.test.mjs` creates
  fixture dirs via `fs.mkdtempSync` in the OS temp dir and never removes them.
- **Why deferred:** test hygiene only — a handful of tiny files per run in `%TMP%`, cleaned
  by the OS; no effect on correctness or the repo tree.
- **Suggested fix:** wrap fixtures in `t.after(() => fs.rmSync(dir, { recursive: true, force: true }))`
  next time the file is touched.

## B-001 — T-002 · `npm test` mutates the committed `index.html` (non-reproducible obfuscation)
- **RESOLVED (2026-06-15, T-039 / DEC-072):** a fixed obfuscator `seed` (0x42424851) makes the
  build byte-reproducible; two new `tests/build.test.mjs` tests assert two builds are byte-identical
  and that a rebuild leaves the on-disk `index.html` unmodified. `npm test` no longer dirties the tree.
- **PROMOTED (2026-06-15, DEC-064):** now tracked in the active queue as T-039.

- **Finding (review 20260611-215348, non-blocking):** `tests/build.test.mjs` shells out to
  `build.mjs`, overwriting `index.html`; `javascript-obfuscator` has no `seed` set, so output
  is not byte-reproducible and the working tree goes dirty after a test run.
- **Why deferred:** artifact-only, no correctness/determinism impact on the game itself
  (the determinism invariant concerns level generation, not build bytes); reversible any time.
- **Suggested fix:** set a fixed `seed` in the obfuscator options for reproducible builds,
  or have the test build to a temp path and compare structure instead of overwriting.

## B-002 — T-002 · `tests/helpers.mjs` exports `URL`, shadowing the global — RESOLVED (T-008)

- **Finding (review 20260611-215348, non-blocking):** the `URL` export shadows the global
  `URL` class for importers; harmless today (no consumers yet).
- **Resolution:** renamed to `BUILT_URL` in T-008 when the e2e became its first consumer,
  as suggested.

## B-003 — T-014 · `daily.streak` pluralization is awkward at n=1
- **PROMOTED (2026-06-15, DEC-064):** now tracked in the active queue as T-035.

- **Finding (review 20260612-172008, non-blocking):** the single `daily.streak` key renders
  "Streak: 1 days" / "Stime: 1 dage" / "Serie: 1 Tage" — grammatically off at n=1 in all
  three locales.
- **Why deferred:** copy-only, no functional impact; T-017 (localisation pass) is the
  natural home for a singular/plural key split across the dicts with its sync test.
- **Suggested fix:** add `daily.streak.one` (or a `{n}`-aware plural rule helper) in T-017
  and pick the form in `renderDailyCard`/`renderWin`.

## B-004 — T-015 · Time Duel pool follows the active UI locale, not the pinned config locale
- **PROMOTED (2026-06-15, DEC-064):** now tracked in the active queue as T-034.

- **Finding (review 20260612-174645, minor #1):** inside a free-play (and daily) game the
  Time Duel draws its pairs from the *active* locale's national pool, not the locale pinned
  in `config.locale` — a replay code played under a different UI locale gets duel pairs from
  the other national pool. The board itself is correctly pinned; only the duel side-pool drifts.
- **Why deferred:** byte-for-byte parity with the daily mode's pre-existing behavior, so it is
  not a regression; no determinism impact on the board or its solvability; user-visible only
  in the cross-locale-replay corner case.
- **Suggested fix:** thread `config.locale` into the duel's pool resolution alongside the
  board's, in one place for daily + free.

## B-005 — T-015 · Stale star string lingers in the hidden `#winStars` element on a free win
- **RESOLVED (2026-06-15, T-037 / DEC-070):** `renderWin` now clears `#winStars` textContent +
  aria-label on the non-starred (free-play) branch; e2e-play step 19 asserts it.
- **PROMOTED (2026-06-15, DEC-064):** now tracked in the active queue as T-037.

- **Finding (review 20260612-174645, minor #3):** a previous campaign win's star markup stays
  in `#winStars` while the free-play win screen hides it in favor of moves-vs-par; invisible
  and inert.
- **Why deferred:** zero user-visible or a11y effect (element is hidden); cosmetic DOM hygiene.
- **Suggested fix:** clear `#winStars` textContent whenever the win screen renders a non-starred
  mode, next time the win renderer is touched.

## B-006 — T-019…T-024 · Asset generation blocked: Codex workspace out of credits

- **Finding (probe 2026-06-13):** `codex exec` fails with "Your workspace is out of credits."
  T-019…T-024 require Codex's own built-in image generation (spec/06 hard rule: never the
  user's API keys), so the whole asset track is blocked by an external dependency. Quota
  resets 2026-07-06 02:17 per DEC-006/DEC-040.
- **Re-probe 2026-06-15 (morning):** still blocked — `codex exec` returns "Your workspace is out of
  credits. Add credits to continue." No change; remains deferred per DEC-006 (defer, don't halt).
- **UNBLOCKED 2026-06-15 (later, runtime-verified — DEC-075):** the prescribed unblock-probe now
  returns `OK`, and a workspace-write probe confirmed Codex can generate a raster PNG and persist it
  to disk (valid 256×256 RGBA written; a stray run even regenerated world-010/011/012 placeholders
  into real ~3.6 MB images, since reverted). Credits returned ~3 weeks early. The asset track
  (T-019…T-024) is no longer externally blocked; T-019 is being executed pilot-first per DEC-075.
- **Why deferred:** DEC-006 prescribes exactly this: "if the loop reaches them before Codex
  quota is back, the worker should treat them as blocked-by-external-dependency and defer
  per the backlog rule rather than halt." Not deferrable-forever: verification criteria
  #6–#9 stay red until the batches run; verification.md cannot reach DONE without them.
- **Suggested fix:** when Codex quota returns (or the user adds credits / re-auths per
  DEC-005), re-probe with `echo "Reply with exactly one line: OK" | codex exec --sandbox
  read-only -`, then run T-019…T-024 in queue order. tasks.md keeps them pending under a
  BLOCKED banner; remove the banner when unblocked.

## B-011 — T-041 (review 20260615-174105) · two OPEN fact-check items surfaced in the Codex side log
- **Finding:** `assets/cards/_factcheck-codex.md` (a Codex-side append-only fact-check log, untracked,
  pre-dating this task) carries two `OPEN` discrepancy rows not yet merged into the normative
  `docs/factcheck-report.md`: (1) **world-003** `scene` — naked Olympic runners is conventionally
  placed ~720 BC (Orsippus), not the 776 BC first-Olympics date, so depict the stadion runners
  clothed/non-explicit; (2) **world-006** `year/title` — "Building of the Great Wall begins" at
  c. 221 BC overstates Qin's role (Qin connected/extended pre-existing Warring-States walls rather
  than beginning the tradition). Both concern authoring data (the image `scene` prompt / title
  framing), not a shipped runtime year that breaks the game today.
- **Why deferred:** out of scope for a test-only reset-progress task; these are editorial
  catalog-framing calls tied to the Codex-blocked asset track (T-019…T-024, B-006), and the log
  itself states the user merges them later. Merging them now would flip verification criterion #7
  (no OPEN rows) red outside its proper sweep and bundle catalog edits into an unrelated commit.
- **Suggested fix:** when the asset/fact-check track resumes (Codex quota back, 2026-07-06), merge
  these two rows into `docs/factcheck-report.md` as OPEN per spec/06, adjust the world-003 `scene`
  prompt and reconsider world-006's title/precision, then clear the rows once resolved.

## B-012 — T-050 follow-up · wire the 4 kids themes into the game
- **Finding:** T-050 landed the kids `theme` data (catalog field, 4 themes, 87 events) and its
  data contract (`tests/kids-themes.test.mjs`), but nothing in the running game consumes it yet:
  no theme-selection screen, no localized theme display names in the dicts, and the build's
  `runtimeCatalog()` does not inline `theme`. The kids campaign still samples the whole kids pool.
- **Why deferred:** T-050's acceptance is content + metadata ("dict-sync + validate green; years
  strictly distinct within a theme; kids-pool isolation"); no task in the queue asks for the
  selection UI, and wiring it touches the splash→menu flow + several e2e files (DEC-083). It is
  non-critical, reversible, and does not block the held asset tasks.
- **Suggested fix (one task):** add a kids theme picker (icon-first, per spec/05), inline `theme`
  in `build.mjs` `runtimeCatalog()`, filter the kids board pool by the chosen theme, add localized
  `theme.kids.{nature,inventions,ancient,space}` dict keys (da/en/de, keep dict-sync), and tune
  per-theme sampler gaps — the **space** theme spans only ~96 years (1926–2022), so the kids
  ≥500y/cross-era gap (spec/02) must relax fully for dense themes; add a per-theme seeded
  solvability/board-fill test (4×4 from each theme).

## B-013 — T-053 follow-up · register + wire the light Bluestar logos when supplied
- **Finding:** T-053 expected 3 light-background Bluestar logos
  (`assets/brand/bluestar-logo-on-light{,-menu,-splash}.png`), but they do not exist in the repo
  (only the 3 dark logos, unchanged from commit `d2cc3c3`). They could not be registered (missing
  files fail `validate-assets`) nor generated (never-regenerate-logos invariant). See DEC-085.
- **Why deferred:** non-critical and reversible — no screen currently specifies a light-background
  logo placement (spec/05 §Branding), so nothing in the running game needs them today; the dark set
  is registered + wired and the gate is green. Does not block any other task.
- **Suggested fix (one short task, once the user supplies the PNGs):** add 3 `provider:"manual"`
  entries at the `RESERVED` comment in `scripts/gen-asset-manifest.mjs` (ids
  `bluestar-logo-on-light{,-menu,-splash}`), wire them at whatever light-background placement
  spec/05 defines (else leave registered/available), regenerate `assets/assets.json`, and confirm
  `validate-assets` green.

## B-014 — T-068 follow-up · linear-puzzle test-coverage gaps (non-blocking, from review 20260710-102333)
- **Finding:** The linear game type ships with an engine unit test + keyboard-path e2e
  (`tests/e2e-linear.mjs`), but two paths are not yet asserted:
  (1) the **drag/swipe swap** (touch `touchend` + pointer `pointerup` → `cellFromPoint` drop →
  `applySwap`) — only the keyboard swap is e2e-covered; both reuse `applySwap`, so risk is contained;
  (2) the **linear tutorial body** (`tutorial.2.body.linear`, shown only at level 2) rendering.
- **Why deferred:** non-critical and reversible — the release-blocking properties (determinism,
  solvability, per-(theme × type) progress isolation) ARE directly tested and green; these are
  coverage-completeness gaps, not correctness holes. Does not block any other task.
- **Suggested fix (one short task):** add an e2e that (a) performs a real touch/pointer drag of one
  card onto another and asserts the swap + move count, and (b) reaches a level-2 linear board and
  asserts `#tutorialBody` shows `tutorial.2.body.linear` (not the slide body).

## B-015 — T-068 follow-up · Daily/Free with "Linear" selected silently give a slide board
- **Finding:** Selecting the menu "Linear" type then launching **Daily** or **Free play** yields a
  slide board with no on-screen signal (deliberate — `genDailyLevel`/`genFreeLevel` don't thread
  `type`; only the campaign honours the game-type axis today). Documented in code + DEC-092.
- **Why deferred:** intentional provisional scope — free-play game-type pickers are the queued
  **T-079**; daily-linear is out of scope. Reversible, blocks nothing.
- **Suggested fix:** fold into T-079 (free-play type picker) and decide whether Daily gets a type
  axis or an explicit "Daily is always the slide puzzle" note; add the signal accordingly.
