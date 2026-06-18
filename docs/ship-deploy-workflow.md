# Ship / Deploy workflow (no GitHub)

Two complementary slash commands drive autonomous change and runnable releases —
both **local-only**, no PRs, no remote.

## Quick reference

| Command | Purpose | Commits? | Codex gate? | When |
|---|---|---|---|---|
| `/ship <task>` | implement → self-verify green → **Codex review on the codebase** → **local commit** | yes (local, on PASS) | yes | normal feature/bugfix work |
| `/deploy <bump>` | bump version → rebuild → versioned **runnable folder** under `deploy/<version>/` | **yes — checked in, explicit paths** | no | after EVERY task that lands (continuous deploy) |

`/ship` is the autonomous reviewer-gated committer. `/deploy` is the mechanical
release-folder builder. Full mechanics live in `.claude/commands/ship.md` and
`.claude/commands/deploy.md`.

## How this differs from a GitHub flow

- **No PRs.** The adversarial review runs against the **working tree / local diff**
  (`scripts/codex-review.sh`), not a pull request. See `codex-review-setup.md` /
  `codex-review-setup.md`.
- **Loop commits locally; push is human-only.** PASS → a **local commit** on `main`. A
  **private** GitHub remote MAY exist (backup + CI); the `scripts/githooks/pre-push` guard blocks
  `git push` unless a human sets `ALLOW_PUSH=1`. The loop never pushes. Rollback is
  `git revert <sha>` or `git restore`. (Series-conventions §7; hosting = Cloudflare Pages.)
- **Deploy = a folder that is CHECKED IN.** `/deploy` produces `deploy/<version>/` and re-points
  `deploy/latest/` (plain copy, never a junction/symlink), and the loop **commits it** with
  explicit paths after every task that lands. Open `deploy/latest/index.html` to play-test.

## Hard rules (apply to both)

1. **Suite must be green** before Codex review (`/ship`) or before building the
   deploy artifact (`/deploy`). Never bypass.
2. **Loop never pushes** — push is human-only (`ALLOW_PUSH=1`); never rewrite history. A private
   remote may exist for backup + CI (§7).
3. **Codex is read-only** — it reviews, it never edits.
4. **Up to 5 fix+re-review cycles** per task; decide trivial/aesthetic calls (log `docs/decisions.md`), defer non-critical dead-ends (`docs/backlog.md`) and continue, escalate only when stuck AND consequential.
5. **Spec/design questions** raised during review → pause and ask; never decide unilaterally.
6. **User-input contradictions** across turns → surface and ask which supersedes.
7. **Invariant formulation** → prefer positive ("a route exists with property P") over
   negative ("remove X → still solvable").
8. **Explicit paths only** when committing the deploy (always, per the continuous-deploy rule):
   `deploy/<version>/`, `deploy/latest/`, `package.json`, `index.html` — never `git add -A`.

## Lessons baked in (from the gated template this evolved from)

- **New-bug-resets-cycle:** a re-review that FAILs on a *different* issue is a fresh
  cycle, not a third round on the same problem. Cap at 3 *distinct* issues, then escalate.
- **Spec/design questions belong to the user:** don't burn the auto-fix cycle picking a
  side of a spec/code conflict the user hasn't signed off on.
- **User contradictions are the #1 long-loop failure mode:** surface "earlier you said
  X, now Y — which wins?" rather than silently merging.
- **Invariant formulation determines reviewer behaviour:** strict reviewers read the
  weakest negative form; write positive invariants.
- **Symlink hazard (deploy):** if `deploy/latest` is a junction/symlink, ensure it's not
  staged as mode `120000`. Prefer a plain copy to avoid the hazard entirely.

## How `/ship` composes with `/ralph`

Both are autonomous; they don't run together. `/ralph` batches a `tasks.md` queue
(one task per fresh-context iteration) — best for many small tasks. `/ship` takes a
single task through the full self-verify + Codex-review + commit cycle — best when you
want adversarial review on that change. Run `/ralph` for the bulk, `/ship` for
review-worthy integration points.

## Disabling

These are inert markdown until you type the slash command. Delete
`.claude/commands/ship.md` / `deploy.md` to remove them; no other cleanup needed.
