# BOOTSTRAP — read this first

You are Claude Code in a project bootstrapped from **claude-fully-autonomous-template**.

This template runs **fully autonomously, local-only (no GitHub)**, gated by an
adversarial **Codex review on the codebase** and protected by **in-repo fail-closed
hooks**.

## Before doing any work
1. Read `CLAUDE.md` (the operating contract) and the project `spec/` if present.
2. If this looks like a fresh copy with EDIT-ME placeholders still in `CLAUDE.md`/
   `plan.md`/`tasks.md`/`verification.md`, tell the user the project spec/state files
   need filling in (from `templates/`) before autonomous work can start — and offer to
   help via `/plan`.
3. Before any **unattended** run, ensure the safety net is live:
   `bash scripts/smoke-perms.sh` must pass. Under `--dangerously-skip-permissions` only
   the PreToolUse hooks protect the repo.

## Building a game?
This template is a **generic, any-game generator** (2D or 3D, indie to AAA — engine-agnostic).
Two reads before you start: `docs/engine-selection.md` (pick an engine a Ralph loop can
verify headlessly) and `docs/asset-pipeline.md` (style lives in `assets/style.md`, assets in
`assets/assets.json`, gated by `scripts/validate-assets.mjs`). `docs/worked-example.md` shows
the whole flow end to end.

## The loop
`/plan` → `/ship <task>` or `/ralph` → `/verify` → `/deploy`. State lives in files and
git, not in context. If the spec is unclear or silent: **stop and ask, don't guess.**

## Safety reminders
- Local only: never add a remote or push.
- Stay in the repo: no out-of-repo writes, no secrets, no pipe-to-shell, no `sudo`.
- Never commit red or without a Codex `VERDICT: PASS`.
