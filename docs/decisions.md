# Decisions log — Bunny's History Quest

Provisional/trivial calls made by the autonomous loop, per the Clarification & escalation
policy in `CLAUDE.md`. Tags: `[PROVISIONAL]` (defensible default taken, reversible),
`[REVISIT]` (re-examine when the named trigger lands).

---

## DEC-001 [PROVISIONAL][REVISIT] — Pin `playwright-core@~1.44` to match Node 16 runtime (T-001)

- **Choice:** declare `playwright-core` (the import the sibling repos' e2e scripts use) pinned
  to `~1.44.0` — the last minor that supports Node 16 — because this machine runs Node 16.20.2
  (`C:\Program Files\nodejs`). Playwright ≥1.45 requires Node ≥18 and would break at runtime.
- **Rejected alternative:** depend on latest `playwright`/`@playwright/test` (needs a Node
  upgrade the loop must not perform — system-level change outside the repo), or omit playwright
  entirely (task T-001 explicitly lists it).
- **How to reverse:** when Node is upgraded to ≥18/22, bump to latest `playwright-core` (or
  `@playwright/test`) in `package.json` and `npm install`. No code depends on 1.44-only APIs.
- **Revisit trigger:** T-008 (first e2e) — also decide browser provisioning there (playwright-core
  ships no browsers; sibling repos use a CI-installed Chromium).

## DEC-002 [PROVISIONAL] — Test invocation is `node --test tests/` from repo root (T-001)

- **Choice:** `package.json` `test` script runs `node --test tests/` from the repo root, exactly
  matching the check in `verification.md` criterion #2. Test files are named `*.test.mjs` so the
  Node 16 test-runner directory discovery finds them.
- **Rejected alternative:** sibling bunnys-math-quest's `cd tests && node --test` pattern — works,
  but diverges from this project's normative verification command.
- **How to reverse:** trivial script edit if a later task needs the sibling pattern.

## DEC-003 [PROVISIONAL] — Engine anchors are JS line comments inside the single <script> (T-002)

- **Choice:** the engine anchors are written `// @@ENGINE_START@@` / `// @@ENGINE_END@@` as JS
  line comments inside the page's single `<script>` block — the proven bunnys-word-quest pattern
  (`tests/helpers.mjs` extracts by the marker token). `spec/00-overview.md` (normative) names only
  the marker tokens; CLAUDE.md depicts them as HTML comments (`<!-- @@ENGINE_START@@ -->`), which
  would force a second `<script>` block and complicate the proven single-script build pipeline.
- **Rejected alternative:** HTML-comment anchors around a dedicated engine `<script>` block —
  satisfies CLAUDE.md's literal depiction but diverges from both siblings and makes build.mjs
  handle multiple script blocks for no functional gain.
- **How to reverse:** move the markers and update `tests/helpers.mjs` + `build.mjs` anchor
  validation; extraction is token-based, so the change is mechanical.

## DEC-004 [PROVISIONAL] — "Intact anchors" (verification #3) means build-time validation in src (T-002)

- **Choice:** `build.mjs` validates that the source `<script>` contains exactly one ordered
  anchor pair and fails the build otherwise. The anchors do NOT survive into the obfuscated
  `index.html` (terser strips comments) — tests extract the engine from the readable source,
  e2e drives the built artifact via the reserved window API, so nothing needs the markers in
  the shipped file.
- **Rejected alternative:** preserving the anchor comments through obfuscation — would leak
  source structure into the shipped artifact and serves no consumer.
- **How to reverse:** emit the markers around the obfuscated block in `build.mjs` if a later
  task needs them in the artifact.

## DEC-005 — Codex review gate restored via ChatGPT-subscription login (user decision)

- **Context:** NEEDS-HUMAN escalation 2026-06-11: `codex exec` failed with "Your workspace is
  out of credits", blocking the VERDICT gate after T-002's implementation.
- **User's call:** re-authenticate the Codex CLI with `codex login` against a ChatGPT
  Plus/Pro subscription account (quota follows the subscription; no API credits needed).
  `CODEX_REVIEW_CMD` unchanged. The escalation entry is cleared; the loop resumes at T-002's
  review step.

## DEC-006 — Review gate rewired to Claude until Codex quota returns (user decision)

- **Context:** Codex monthly limit on the user's Business plan is at 0% and resets
  2026-07-06 02:17 — the VERDICT gate cannot run on Codex until then (or until credits
  are purchased). Supersedes the resolution path in DEC-005.
- **User's call:** point `CODEX_REVIEW_CMD` at the Claude CLI for the build phase:
  `export CODEX_REVIEW_CMD='claude -p --model opus'`
  (plain `claude -p` if opus is unavailable on the plan). `scripts/codex-review.sh` is
  backend-agnostic — it pipes prompt+diff via stdin and parses the final `VERDICT:` line,
  so no script changes are needed.
- **Caveat (accepted):** reviewer independence is weaker (Claude reviewing Claude's work,
  mitigated by using a different/stronger model in a fresh context). Restore the Codex
  reviewer when quota returns.
- **Image generation is unaffected as policy:** T-019…T-024 still require Codex's built-in
  image generation (never the user's API keys). Those tasks sit at the end of the queue;
  if the loop reaches them before Codex quota is back, the worker should treat them as
  blocked-by-external-dependency and defer per the backlog rule rather than halt.

## DEC-007 [PROVISIONAL] — Catalog validator is Node-side (`scripts/lib/catalog.mjs`), not engine-region (T-003)

- **Choice:** the loader+validator lives in a Node module `scripts/lib/catalog.mjs`, shared by
  tests, `gen-asset-manifest.mjs`, and (later) the build-time catalog inliner. The in-page
  engine never validates: the catalog is verified at build/test time and inlined as trusted
  data — runtime has no file IO anyway (single-file, no fetch, spec/00). Validator strictness
  beyond the spec's letter, all defensible readings of "all fields required": unknown
  top-level fields and unknown title locales are rejected (typo guard), tags must be
  lowercase `[a-z0-9-]` and unique per event, `precision:"mya"` requires year ≤ −1,000,000
  (spec/03 reserves mya for deep time), and an event whose `category` differs from its
  filename is a hard error (spec/03 file table: filename = category id).
- **Rejected alternative:** putting the validator inside the `@@ENGINE_START@@` region —
  testable via `extractEngine()` but dead weight in the shipped artifact and would force the
  engine to know spec pool/file structure it never needs at runtime.
- **How to reverse:** the validator is pure (`validateEvents(events)` → error strings); moving
  it into the engine region later is a copy-paste plus helper re-export, no API change.

## DEC-008 [PROVISIONAL] — T5 "≥ 30% of pairs within 25 years" means chronologically ADJACENT pairs (T-004)

- **Choice:** the T5 clustering constraint in `spec/02-progression.md` is implemented over
  chronologically adjacent pairs of the sampled set (sorted by year, the `count−1` consecutive
  gaps), not over all `count·(count−1)/2` pairs. Sampler reports `closeAdjacentFraction`.
- **Rationale:** the all-pairs reading is mathematically unattainable at 6×6 — with minGap 3, a
  25-year window holds ≤ 9 events (≤ 36 close pairs per cluster); 35 cards partitioned into such
  clusters max out at ~136 close pairs, below the 179 needed for 30% of 595. Adjacent-pair
  closeness is also the metric that actually drives difficulty (confusable neighbours in the
  solved order). Constants stay tunable in `PROXIMITY_TIERS`.
- **Rejected alternative:** all-pairs fraction (unattainable, see above); pairs-within-window of
  each event (equivalent to adjacency in effect, harder to reason about).
- **How to reverse:** the fraction is computed in one place at the end of `sampleEvents`; change
  the counting loop and the T5 test fixture.

## DEC-009 [PROVISIONAL] — Kids-T1 "cross-era" = the two events have different kids `sub` eras (T-004)

- **Choice:** `spec/02` T1 kids alternative "gap ≥ 500 years **or cross-era**" is implemented as:
  a pair whose year gap is below the tier minimum still passes when both events carry a non-null
  `sub` and the values differ (`pairOk` with `crossEraOk`). Years must still be strictly distinct
  — that rule is never relaxed.
- **Rationale:** the kids pool's `sub` field (`deep-time | ancient | exploration | machines |
  modern`, spec/03) is the only era taxonomy in the data; "cross-era" can only sensibly refer to
  it. Keeps kids boards fillable without relaxation even where modern-era kids events sit < 500
  years apart.
- **Rejected alternative:** a hardcoded year-band era table (new invented data — violates
  catalog-integrity spirit); ignoring the clause (starves the sampler into relaxation, weakening
  the intended kid-friendly far-apart feel).
- **How to reverse:** drop the `crossEraOk` flag from `PROXIMITY_TIERS.T1.kids` — the sampler
  then relies on gap relaxation alone. One-line config change.
