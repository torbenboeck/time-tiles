# CLAUDE.md — operating contract (Bunny's History Quest)

PROJECT: **Bunny's History Quest** — a sliding-tile puzzle game (n-puzzle family: 8/15/24/35-puzzle)
where the tiles are illustrated historical-event cards that must be arranged in chronological order.
Single-file vanilla HTML/JS (same stack and conventions as sibling repos `bunnys-word-quest` and
`bunnys-math-quest`). Two play themes: **Standard** (all ages, HistoryLine-style sepia sketches) and
**Kids** (separate kid-friendly card pool). Localised to da-DK, en-US, de-DE with a locale-specific
"national history" category. Campaign of ~100 levels in themed chapters scaling 3×3 → 6×6, plus
Daily puzzle and Free play modes.

## Source of truth
The specification in `spec/` (start at `spec/00-overview.md`) is normative. **If code and spec
disagree, the spec wins.** The event catalog in `data/events/*.json` is normative game content —
do not invent events; extend only via the catalog (years must be fact-checked, see
`spec/06-assets.md`). An explicit `[OPEN]` marker is a deliberate user call — surface those.
For ordinary spec silence or an apparent contradiction you hit mid-build, follow the
**Clarification & escalation policy** below (decide provisionally first — don't halt by default).

## Working mode (autonomous, local-only)
State lives in **files and git**, not in context. Each Ralph iteration starts fresh.
- `plan.md` — phases & build order.
- `tasks.md` — the work queue: pick the first `- [ ]`, complete it, move it to `## Done`
  (apply the idempotency rule). IDs `T-NNN`, never reused.
- `verification.md` — acceptance criteria; when all green, the file's last non-empty
  line is the literal `DONE` (the Ralph exit signal).
- **Continuous deploy — `deploy/` is UNTRACKED build output (user call 2026-07-15; REVERSES the
  2026-06-18 "deploys are checked in" instruction after it broke CI: 31 checked-in versions =
  23.4 GB checkout > the runner's disk):** after EVERY task that lands (review PASS + local
  commit), immediately run the `/deploy` mechanics (`docs/ship-deploy-workflow.md`) in the same
  iteration: bump **patch** (bugfix) / **minor** (feature) in `package.json`, rebuild
  (`npm run build`; prebuild = the unit suite, never bypass), then `node scripts/deploy.mjs` — it
  copies the runnable set (`index.html` + `dict-*.md` + `manifest.webmanifest` + `sw.js` + the
  `assets/` tree **minus the authoring inputs** `assets.json`/`style.md`/`reference`/`card-masters`/`card-markers.json`) into
  `deploy/<version>/`, writes `version.txt`, and re-points `deploy/latest/` as a **plain copy**
  (never a symlink/junction). **`deploy/` is gitignored — NEVER `git add` it, never force-add
  around the ignore, and never propose re-tracking it in review.** Commit only `package.json` +
  `index.html` + whatever source the task touched — never `git add -A`. The human play-tests
  `deploy/latest/index.html`; any historical build is reproducible via `git checkout <tag>` +
  `node scripts/deploy.mjs` (deterministic pipeline). This supersedes both the old "ship never
  auto-triggers deploy" note AND the 2026-06-18 checked-in-deploys call. (Cloudflare Pages serves
  the committed **repo root** per series-conventions §7; `deploy/` is the local-only play-test
  snapshot.)

Commands: `/ship <task>` (implement → self-verify green → **Claude Code adversarial review on
the codebase** (DEC-063) → **local commit** on PASS), `/deploy <bump>` (build → runnable
`deploy/<version>/`), `/verify`, `/status`, `/ralph`, `/plan`.

## Non-negotiable invariants (forbidden patterns — STOP and ASK if blocked)
- **Loop commits locally; pushing is HUMAN-ONLY.** The autonomous loop commits locally and
  **never pushes**. A git remote MAY exist (GitHub **private** backup + CI), but `git push` is a
  human action, gated by the `scripts/githooks/pre-push` guard (requires `ALLOW_PUSH=1`; activate
  on a clone with `git config core.hooksPath scripts/githooks`). Commit locally; rollback via
  `git revert`. CI (`.github/workflows/ci.yml`) is verify-only — it never deploys; hosting
  (Cloudflare, like the sibling games) is a separate manual step. The loop never sets
  `ALLOW_PUSH`, not even to get past a failing push.
- **No force-push, no rewriting `main`'s history.** Never `git push --force`,
  `--force-with-lease` or a `+refspec`, and never rewrite history that `main` contains (no
  rebase, amend, reset or filter-branch across it), including on the human-gated push. Undo
  with `git revert`. History on an unpushed feature branch may be reworked when the human
  asks.
- **No deploy outside the landing sequence.** `node scripts/deploy.mjs` (or `/deploy`) runs
  only as the last step of a landed task — review `VERDICT: PASS`, then the local commit, then
  the deploy (see *Continuous deploy* above). Never ad hoc, and never before a green review.
- **Stay in the repo.** No writes outside the project root; no reads/writes of secrets
  (`.env`, keys); no pipe-to-shell, no `sudo`, no destructive `rm`/reset. (Hooks enforce
  this and fail-closed.)
- **Never commit red.** Tests + lint/build must be green before review, and
  review must return `VERDICT: PASS`, before any commit.
- **Up to 5 fix+re-review cycles** per task; decide trivial/aesthetic calls yourself (log to `docs/decisions.md`), defer non-critical dead-ends to `docs/backlog.md` and continue, and follow the **Clarification & escalation policy** below — prefer a logged provisional decision over halting.
- **Determinism.** All level generation is seeded (campaign: level number + salt; daily: date;
  free play: user seed). Same seed ⇒ same board, always. Generator code must be DOM-free and
  unit-testable in Node.
- **Solvability.** Every generated board MUST be a solvable n-puzzle permutation (shuffle by
  random walk from the solved state, or enforce the parity invariant). An unsolvable board is a
  release-blocking bug; unit tests must assert solvability across seeds.
- **Catalog integrity.** Event years/titles come only from `data/events/*.json`. Never hardcode
  events in game code. The catalog schema is defined in `spec/03-content.md`.
- **No baked-in text in card images.** All card text (title, year) is rendered by the game as an
  HTML overlay from the localized catalog. Images are pure illustration.
- **Kids theme isolation.** The Kids theme draws ONLY from the `kids` category pool. Standard
  theme never shows kids-pool cards.
- **No user API keys for image generation.** Codex generates card/static images ITSELF
  (built-in image generation) from `assets/assets.json` + `assets/style.md`. Never call key-based
  image APIs (`scripts/gen-image.mjs`, `OPENAI_API_KEY`, etc.) — see `spec/06-assets.md`.
- **Bluestar branding.** Logos in `assets/brand/` are user-supplied brand assets: splash + menu
  footer placement per `spec/05-ui-theming.md`; the loop never regenerates or restyles them.
  The user may deliberately refresh this set (e.g. the 2026-06-17 logo refresh, T-053) — when
  they do, treat the files in `assets/brand/` as the approved set and do NOT flag or revert them in
  review. Light-background variants (`bluestar-logo-on-light{,-menu,-splash}.png`) are reserved
  for any light-background placement; register them `provider:"manual"` and wire them only once
  the user supplies the PNGs (else validate-assets fails on the missing files).
- **Icon-first UI.** Buttons are inline-SVG icons with aria-labels (math quest pattern), not
  text captions — see `spec/05-ui-theming.md`.

## Clarification & escalation policy (provisional-decision-first)
When the spec is silent, or two passages appear to conflict, **do not halt by default**:
1. **Decide it yourself when you responsibly can.** If you can state a defensible, spec-consistent
   default — including a clear recommendation between options — TAKE IT. Record it in
   `docs/decisions.md` tagged `[PROVISIONAL]`/`[REVISIT]` (the choice, the rationale, the rejected
   alternative, how to reverse it) and **continue**. Most "spec is unclear" moments are this.
2. **Escalate** (`## NEEDS-HUMAN: …` in `docs/escalations.md`, which halts the loop) **only when
   BOTH:** (a) you genuinely cannot choose responsibly — the options diverge in *user-facing product
   direction or values*, the user's call, not a code detail; **AND** (b) the choice is hard to
   reverse / high blast-radius, or it blocks all remaining work.
3. **An upcoming freeze or ordering dependency is NOT, by itself, a reason to halt.** Make the
   provisional call now, proceed, and tag it `[REVISIT]`; reversing a freshly-frozen artifact early
   is cheap. Escalate only if un-freezing later would be genuinely expensive.
Explicit `[OPEN]` spec markers are the exception — those are deliberate user calls; surface them.
When in doubt, prefer a logged provisional decision over a human halt.

## Conventions
- Code, identifiers, comments, filenames, technical docs: **English**.
- Comment the **why**, not the **what**.
- User-facing strings: localised to **da-DK, en-US, de-DE** via `dict-*.md` files (same pattern
  as bunnys-math-quest: markdown tables, inlined into the HTML at build time). Event titles are
  localised in the catalog itself, not in dicts.
- Plan-first for anything touching >2 files or core abstractions; small edits don't need it.

## Clarification behavior
**Interactive sessions** (a human is present): if requirements are unclear, ask 1–8 focused
questions before proceeding; don't make unfounded assumptions. **Autonomous loop** (no human in
the turn): follow the Clarification & escalation policy above — make a logged provisional decision
and keep going; reserve halting for genuine user product/values calls that are costly to reverse.

## Discovery hints
- Spec & decisions → `spec/`.
- Event catalog (normative content) → `data/events/*.json`; schema in `spec/03-content.md`.
- Autonomy rules & safety → `docs/ralph-loop.md`, `docs/autonomous-best-practices.md`.
- Ship/deploy mechanics → `docs/ship-deploy-workflow.md`, `docs/codex-review-setup.md`.
- **CI/CD + hosting standard (normative across the series) → `../bunny-series-conventions.md` §7**:
  Node 22 everywhere (`.nvmrc` + CI `node-version: 22`); verify-only `ci.yml` (lint → build[prebuild=
  unit suite] → index.html check → Playwright-core-pinned Chromium → e2e → verification.md DONE gate);
  hosting = **Cloudflare Pages** (production branch `main`, output = repo root) — no `netlify.toml`,
  no `.nojekyll`, no GitHub Pages; custom headers only via Cloudflare `_headers`. GitHub setup steps →
  `docs/github-setup.md`.
- Build/test/run → `README.md` (+ `## Runtime` below).
- Art/asset generation + validation gate → `docs/asset-pipeline.md` (style in `assets/style.md`,
  manifest in `assets/assets.json` — REGENERATED from the catalog by
  `node scripts/gen-asset-manifest.mjs`, do not hand-edit). Codex fact-check duty: `spec/06-assets.md`.
- Sibling repos for proven patterns (read-only inspiration, do not copy blindly):
  `../bunnys-word-quest` (catalog + assets.json pipeline), `../bunnys-math-quest`
  (campaign difficulty bands, dict structure, tutorial popups, menu/HUD icon patterns,
  Bluestar logo placement, deploy scripts).

## Runtime
### Vanilla HTML (single-file)
- Source of record: `src/index.src.html` (readable). Built artifact: `index.html`
  (terser + obfuscator via `build.mjs`, same pipeline as bunnys-math-quest). Commit both.
- Engine code DOM-free between `<!-- @@ENGINE_START@@ -->` / `<!-- @@ENGINE_END@@ -->` anchors so
  tests can extract it.
- No CDN, no fetch at runtime — single-file means single-file. `localStorage` for progress only.
- **Test command:** `cd tests && node --test` (unit: generator, solvability, catalog, dict sync).
- **E2E:** Playwright scripts in `tests/` (`e2e-*.mjs`), pattern as in bunnys-math-quest.
- **Lint (merge gate, T-031):** `npm run lint` (ESLint 8 flat config via `scripts/lint.mjs`).
  Mechanically enforces the determinism invariant — no wall-clock / `Math.random` in the
  extracted engine region — plus unused bindings and promise hygiene on the Node modules.
  Part of self-verify: tests + build + lint must be green before review/commit.
- **Build:** `node build.mjs`. **Deploy:** `node scripts/deploy.mjs` → 