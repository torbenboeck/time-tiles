# Bunny's History Quest

A sliding-tile puzzle game (n-puzzle) where the tiles are illustrated historical-event cards
that must be arranged in chronological order. Spec in `spec/`, event catalog in `data/events/`,
operating contract in `CLAUDE.md`. Built autonomously on the harness described below.

**Quick start (autonomous build):**
1. (Optional) drop HistoryLine reference screenshots in `art/reference/`.
2. `bash scripts/smoke-perms.sh` — verify safety hooks.
3. `pwsh scripts/ralph.ps1` (or `bash scripts/ralph.sh`) — run the loop until
   `verification.md` ends with `DONE`.
4. Asset generation requires `OPENAI_API_KEY` for `scripts/gen-image.mjs`; Codex review via
   `export CODEX_REVIEW_CMD='codex exec --sandbox read-only -'`.

---

# Harness: claude-fully-autonomous-template

A **self-contained harness for running Claude Code fully autonomously** — spec-driven,
local-only (no GitHub), with adversarial Codex review **on the codebase**, Ralph-loop
batch execution, and **fail-closed safety hooks** that hold even under
`--dangerously-skip-permissions`.

It is the "free-range" sibling of the gated `claude-automation-template`: far fewer
guardrails on *what* the agent may do inside the repo, far stronger guarantees that it
**cannot escape the repo or do damage**. You bring a sharp spec; the agent builds it
with little or no human-in-the-loop.

> Worked example: a small card game (*War / Krig*) was an early build on this harness — a
> complete, one-shottable `spec/`. The harness itself is **game-agnostic** (see below); that's
> just one illustration.

### Built for games — any game, any engine

This is a **generic, genre-neutral game generator**: 2D or 3D, kids' educational titles
(e.g. *Bunny's Math Quest*) through to Steam/AAA-aspiring projects. Nothing here is tied
to a single look or engine. Three game-specific reads:

- **`docs/engine-selection.md`** — which engine shines for which game type, filtered by the
  one rule that matters for autonomy: *can a Ralph loop verify it headlessly?*
- **`docs/asset-pipeline.md`** — the 2D + 3D asset pipeline. Art direction lives in
  `art/style.md` (from your spec), the manifest in `art/assets.json`, generation is
  provider-pluggable (OpenAI Images default), and `scripts/validate-assets.mjs` is a hard
  PASS/FAIL gate.
- **`docs/worked-example.md`** — the whole spec → assets → engine → verify flow on one
  small game.

## The model in one picture

```
  ┌─ ONE-TIME, human-in-the-loop ──────────────────────────────┐
  │  interview → resolve every ambiguity → write the spec      │
  │  spec/  +  CLAUDE.md  +  plan.md  +  tasks.md  +  verification.md │
  └───────────────────────────┬────────────────────────────────┘
                              ▼
  ┌─ AUTONOMOUS, little/no human-in-the-loop ──────────────────┐
  │  run-supervised.sh  worker loops the tasks.md queue; Codex  │
  │      gates every task; a SUPERVISOR agent triages blockers  │
  │  watch-progress.sh  live read-only dashboard (2nd terminal) │
  │  policy: up to 5 review cycles · decide trivia (→decisions) │
  │      · defer non-critical (→backlog) · escalate only when   │
  │      genuinely stuck AND consequential                      │
  │  safety: in-repo PreToolUse hooks (fail-closed) + local git │
  └────────────────────────────────────────────────────────────┘
```

Low-interruption by design: the loop runs **up to 5 fix+re-review cycles** per task,
**decides** trivial/under-determined calls itself (logged to `docs/decisions.md`),
**defers** non-critical dead-ends to `docs/backlog.md` and keeps going, and only
**escalates** to you (`## NEEDS-HUMAN` in `docs/escalations.md`, with a terminal bell)
when it is genuinely blocked *and* the call is consequential/irreversible. Critical
correctness/safety is never deferred. See `docs/autonomous-best-practices.md` §8–9.

## Why "fully autonomous" needs more than permission rules

Autonomy means `claude --dangerously-skip-permissions`. Under that flag, the
`deny`/`ask` rules in `.claude/settings.json` are **bypassed** — only **PreToolUse
hooks** still fire. So this template ships its **own hooks** (`.claude/hooks/`) that
fail-closed and block destructive/exfiltrating/repo-escaping actions. They travel with
the repo (no global `~/.claude/` required). Prove they're live with
`bash scripts/smoke-perms.sh` before any unattended run. (See
`docs/autonomous-best-practices.md` and `docs/ralph-loop.md`.)

## Quick start

```bash
# 1. Copy this template into a new project folder (or start your spec here).
#    Fill in the project specifics from templates/:
#      CLAUDE.md  plan.md  tasks.md  verification.md  (+ your spec/ )

# 2. Initialise LOCAL git (rollback net; no remote — the hooks block pushes).
git init && git add -A && git commit -m "chore: bootstrap from fully-autonomous-template"

# 3. Wire your Codex reviewer (see docs/codex-review-setup.md):
export CODEX_REVIEW_CMD='codex exec --sandbox read-only -'   # adjust to your Codex CLI

# 4. SAFETY GATE — confirm the hooks block dangerous calls:
bash scripts/smoke-perms.sh

# 5a. HANDS-OFF (recommended): run the supervised loop in one terminal …
bash scripts/run-supervised.sh
#     … and watch what it's doing in a SECOND terminal:
bash scripts/watch-progress.sh

# 5b. Or drive it interactively in Claude Code:
#      /plan        refine plan.md + tasks.md
#      /ship <task> implement → Codex review → local commit  (single task, gated)
#      /ralph       autonomous batch over tasks.md (run in a separate terminal)
#      /verify      run acceptance criteria; writes DONE when all green
#      /status      progress snapshot
#      /deploy minor  build a runnable deploy/latest/ folder
```

## Running it hands-off & watching progress

```bash
# Terminal 1 — the autonomous build (worker + Codex gate + supervisor):
export CODEX_REVIEW_CMD='codex exec --sandbox read-only -'
bash scripts/run-supervised.sh        # or run-autonomous.sh for worker-only (no supervisor)

# Terminal 2 — live, read-only dashboard: tasks done/remaining, next task,
# DONE status, open escalations, recent commits, and the latest log tail:
bash scripts/watch-progress.sh        # refreshes every 5s; Ctrl-C to exit
```

Other ways to follow along (all read-only, safe while the loop runs):
`tail -f logs/*.log` · `git log --oneline` (one commit per task) · `/status` in Claude Code.
The loop logs everything to `logs/`, so you can read/copy from there without touching the
run. **Pause** by pressing Ctrl-C at a task boundary (state lives in files+git, so resuming
with `run-supervised.sh` continues where it left off). Don't run `git`/edit tracked files
while an iteration is live — do that only when paused.

### The audit trail (review these at the end)
- `docs/decisions.md` — calls the agent made itself (trivia, tooling artifacts).
- `docs/backlog.md` — non-critical items it deliberately deferred to keep moving.
- `docs/escalations.md` — what it sent to you (`## NEEDS-HUMAN`).
- `docs/reviews/<timestamp>.md` — every Codex verdict, for traceability.

## What's in here

```
.claude/
  settings.json            # STRICT sandbox deny/ask + PreToolUse hook wiring
  hooks/                   # fail-closed safety net (fires under --dangerously-skip-permissions)
    _lib.sh                #   shared helpers
    pre_tool_bash.sh       #   blocks destructive/exfil/escape Bash
    pre_tool_write.sh      #   blocks secret/.git/out-of-repo writes
  commands/
    ship.md                # implement → Codex review on codebase → LOCAL commit
    deploy.md              # build → runnable deploy/<version>/ folder (no PR)
    ralph.md               # start the autonomous loop (with a safety gate)
    verify.md              # run acceptance table; write the DONE exit signal
    plan.md                # create/refine plan.md + tasks.md
    status.md              # progress snapshot (tasks + verification + git)
scripts/
  run-supervised.sh        # HANDS-OFF runner: worker loop + Codex gate + supervisor triage
  run-autonomous.sh        # hands-off runner, worker-only (no supervisor)
  watch-progress.sh        # live read-only dashboard of what the loop is doing
  ralph.sh / ralph.ps1     # Ralph drivers (fresh context per iteration; resilient + escalation halt)
  codex-review.sh          # adversarial Codex review wrapper (tracked diff + untracked files)
  smoke-perms.sh / .ps1    # prove the hooks fail-closed before unattended runs
  gen-image.mjs / .sh/.ps1 # generic asset generator: manifest-driven, provider-pluggable (2D+3D)
  validate-assets.mjs      # executable PASS/FAIL gate for generated assets
docs/
  autonomous-best-practices.md   # the playbook, with sources (Anthropic, Ralph, SDD) + lessons
  spec-driven-development.md      # how to write a one-shottable spec
  engine-selection.md             # pick a game engine a Ralph loop can verify headlessly
  asset-pipeline.md               # the generic 2D+3D art pipeline + validation gate
  worked-example.md               # end-to-end: spec → assets → engine → verify
  codex-review-setup.md           # wiring + the deterministic VERDICT contract
  ship-deploy-workflow.md         # /ship + /deploy mechanics (no GitHub)
  ralph-loop.md                   # the loop, and the safety story in detail
  design-decisions.md             # why this template is the way it is
  decisions.md / backlog.md / escalations.md   # the run's audit trail (created during a run)
templates/                 # starters: CLAUDE.md, plan.md, tasks.md, verification.md, runtimes/*, art/*
AGENTS.md                  # guidance Codex reads when reviewing this repo
BOOTSTRAP.md               # what Claude reads first on a fresh copy
CLAUDE.md                  # the operating contract (edit the EDIT-ME bits per project)
```

## How it differs from `claude-automation-template`

| | gated `automation-template` | this `fully-autonomous-template` |
|---|---|---|
| Version control | GitHub + PRs + CI | **local git only**, no remote |
| Review | Codex on the **PR** | Codex **on the codebase** (working-tree diff) |
| `/ship` result | auto-merge PR on PASS | **local commit** on PASS |
| `/deploy` | release **PR** | runnable **folder** (`deploy/latest/`) |
| Safety net | **global** `~/.claude` hooks | **in-repo** hooks (portable, fail-closed) |
| Setup | `/init-project` interview + render | 