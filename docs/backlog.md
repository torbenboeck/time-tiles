# Backlog — deferred, non-blocking items

Items the autonomous loop chose to DEFER rather than block on: non-critical, reversible
later without large blast-radius, and not blocking other tasks. Newest first. Each entry:
task id · the finding · why it was safe to defer · suggested fix. Review these with the
human at the end alongside docs/decisions.md.

(CRITICAL items — correctness, determinism, security, rules fidelity, invalid a11y
markup — are never deferred here; they are fixed or escalated.)

---

## B-004 — T-008 · dict `year.*` keys duplicate (and diverge from) the engine's `YEAR_L10N`

- **Finding (review 20260611-233101, non-blocking):** the dict files carry `year.*` strings
  the runtime never reads; the engine's `YEAR_L10N` is canonical per spec/03 §Year display
  rules, and the two already disagree on `year.mya`/`year.circa` phrasing.
- **Why deferred:** the dict keys are unused dead data; the shipped formatting comes from the
  engine and is spec-exact (pinned by tests in `tests/dicts.test.mjs`).
- **Suggested fix:** in T-017, either delete the dict `year.*` keys or make the engine read
  them — one source of truth before the localisation matrix lands.

## B-003 — T-003 · catalog tests leave temp dirs behind

- **Finding (review 20260611-220503, non-blocking):** `tests/catalog.test.mjs` creates
  fixture dirs via `fs.mkdtempSync` in the OS temp dir and never removes them.
- **Why deferred:** test hygiene only — a handful of tiny files per run in `%TMP%`, cleaned
  by the OS; no effect on correctness or the repo tree.
- **Suggested fix:** wrap fixtures in `t.after(() => fs.rmSync(dir, { recursive: true, force: true }))`
  next time the file is touched.

## B-001 — T-002 · `npm test` mutates the committed `index.html` (non-reproducible obfuscation)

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
