#!/usr/bin/env bash
# Private Claude profile: keep Ralph/vibe sessions off the work gateway (work config
# lives in ~/.claude; private auth+settings in .claude-private). Respects an explicit
# pre-set CLAUDE_CONFIG_DIR. USERPROFILE wins on Git Bash so claude.exe gets a Windows path.
export CLAUDE_CONFIG_DIR="${CLAUDE_CONFIG_DIR:-${USERPROFILE:-$HOME}/.claude-private}"
# run-supervised.sh — super-autonomous build for Bunny's History Quest.
# A worker Claude does one task per iteration (review-gated by Claude Code, DEC-063); a SUPERVISOR Claude triages any
# escalation and unblocks with minimal human involvement. Project invariants are read from
# CLAUDE.md + spec/ (NOT hardcoded here) so this stays correct as the spec evolves — the
# prompt below only RESTATES the headline invariants to keep the worker honest.
#
# Policy (low-interruption): up to 5 fix+re-review cycles per task; decide trivial/under-spec
# calls yourself (log to docs/decisions.md); defer non-critical dead-ends to docs/backlog.md
# and keep going; escalate to the human ONLY when genuinely stuck AND consequential.
#
# Usage:   bash scripts/run-supervised.sh   (review gate is pinned to Claude Code below — DEC-063)
# Watch:   bash scripts/watch-progress.sh   (second terminal)
set -uo pipefail
cd "$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

# REVIEW GATE = Claude Code, permanently (DEC-063, user decision 2026-06-15).
# The adversarial reviewer is `claude -p`, by standing decision — NOT a stopgap. We ignore any
# inherited `CODEX_REVIEW_CMD` (e.g. a profile-level `export ...=codex ...` left over from the
# word-quest setup) so reviews never silently route back to Codex. This pin does NOT auto-revert
# on 2026-07-06; to return reviews to Codex, change the line below and log a superseding decision.
# (codex-review.sh is backend-agnostic: it pipes prompt+diff on stdin and parses the VERDICT line.)
# Unset, not set: codex-review.sh then uses its default, `claude -p` with mutating tools
# disallowed, so the reviewer stays read-only. (Legacy CODEX_REVIEW_CMD is ignored by it.)
unset REVIEW_CMD
echo "Review gate (Claude Code, DEC-063): claude -p, read-only (codex-review.sh default)"
command -v claude >/dev/null 2>&1 || { echo "ERROR: 'claude' CLI not on PATH."; exit 1; }

MAX_SUPERVISOR_ROUNDS="${MAX_SUPERVISOR_ROUNDS:-12}"
export MAX_ITERATIONS="${MAX_ITERATIONS:-150}"

# --- worker prompt: one task per iteration, Codex-gated, low-interruption policy ---
export LOOP_PROMPT='Read CLAUDE.md and spec/ (the spec is normative — if it disagrees with code, the spec wins; if a point is unclear or silent, follow CLAUDE.md'\''s provisional-decision-first policy: log a [PROVISIONAL] decision in docs/decisions.md and continue — see SPEC SILENCE below; the spec has no [OPEN] markers, and plan.md'\''s single [OPEN] question is deliberately deferred backlog, not a blocker). Pick the first unchecked task in tasks.md. Implement it fully, honoring the non-negotiable invariants stated in CLAUDE.md and spec/ — in particular: determinism (campaign levels are a pure function of (levelNo, salt); daily of (date, locale); free play of its seed; no wall-clock in generation); SOLVABILITY (every generated board is a solvable n-puzzle permutation — seeded random-walk shuffle plus a parity check, unit-tested across >=1000 seeds per grid size; an unsolvable board is release-blocking); catalog integrity (events/years/titles come ONLY from data/events/*.json, never hardcoded; strictly distinct years within a level); NO baked-in text in card images (title/year are HTML overlays); kids-pool isolation (Standard never shows kids cards and vice versa); trilingual da-DK/en-US/de-DE dict-sync stays structurally identical; icon-first UI (inline-SVG buttons with aria-labels, no text captions); Bluestar logos in assets/brand/ are never regenerated or restyled; image generation is done by Codex ITSELF from assets/assets.json + assets/style.md — NEVER via the user'\''s API keys (no scripts/gen-image.mjs, no OPENAI_API_KEY); mobile-first; local-only. Self-verify GREEN: tests + build (and lint/typecheck if present). Never proceed red. Then run the adversarial Claude Code review (DEC-063): bash scripts/codex-review.sh.

REVIEW POLICY (minimize human interruptions):
- You may run UP TO 5 fix+re-review cycles for this task. After each FAIL, fix what you can and re-review.
- CLASSIFY every finding. CRITICAL = correctness, determinism, security, SOLVABILITY, spec/rules fidelity, catalog/data integrity (wrong years, invented events, kids-pool leakage), dict-sync breakage across the three locales, baked-in text in card images, use of the user'\''s API keys for image generation, or invalid/contradictory accessibility markup. CRITICAL findings are ALWAYS blocking: fix them, never defer, never waive.
- TRIVIAL / LOW-STAKES findings the spec under-determines (exact colour shade, copy wording, minor layout, naming): do NOT escalate. Pick the reasonable on-spec option yourself; if it is a judgment call you MAY ask Codex to choose and follow its pick. Record a one-line rationale in docs/decisions.md and proceed.
- If after up to 5 cycles a finding still cannot reach PASS, judge whether it is DEFERRABLE: non-critical, does not break the playable game, reversible later without large blast-radius, and does not block other tasks. If deferrable: append it to docs/backlog.md (task id, finding, why deferred, suggested fix); and if everything CRITICAL is green, commit the task (note the deferred item in the commit message), move it to ## Done, and CONTINUE to the next task.
- SPEC SILENCE OR CONTRADICTION (the common trap — do NOT halt by default): if the spec is silent or two passages appear to conflict but you can state a defensible, spec-consistent default (including a clear recommendation between options), TAKE IT. Record it in docs/decisions.md tagged [PROVISIONAL]/[REVISIT] (the choice, the rationale, the rejected alternative, how to reverse it) and CONTINUE. An upcoming freeze, or a later task baking the choice in, is NOT a reason to halt — make the call now and tag [REVISIT]; reversing a freshly-frozen artifact early is cheap.
- FACT-CHECK DISCREPANCIES (catalog events): follow spec/06-assets.md — log an OPEN row in docs/factcheck-report.md, skip that asset, and continue with the rest of the batch; fixing the catalog is a follow-up task, not a halt.
- ESCALATE to a human (append a "## NEEDS-HUMAN: <crisp either/or>" entry to docs/escalations.md and stop) ONLY if BOTH: you genuinely cannot choose responsibly (the options diverge in user-facing product direction or values — the user'\''s call, not a code detail) AND the choice is hard to reverse / high blast-radius or blocks all remaining tasks. When unsure between provisional-decide and ESCALATE, prefer provisional-decide and keep going.

On PASS: make one local commit, apply the tasks.md idempotency rule, move the task to ## Done. Never weaken tests, hooks, .claude/settings, or the Claude Code review gate to make something pass. Local git only — never add a remote or push. When all tasks are done and the last non-empty line of verification.md is DONE, stop. State lives in files; do not rely on memory from previous turns.'

# --- supervisor/arbiter prompt: resolve or defer; escalate only when stuck AND consequential ---
RESOLVER_PROMPT='You are the SUPERVISOR/ARBITER for an autonomous build of Bunny'\''s History Quest. The worker recorded a blocker in docs/escalations.md (the newest open entry has a "## " heading). Read it, the cited docs/reviews/ file(s), CLAUDE.md, the relevant spec/, and the git diff. Unblock the build with MINIMAL human involvement.

RESOLVE-YOURSELF whenever possible: tooling artifacts, review false positives, clear correctness fixes, and trivial/aesthetic/ambiguous-but-reversible choices the spec under-determines (pick the reasonable on-spec option; you may rely on the Claude Code review as the gate). Apply the minimal change, record the decision + rationale in docs/decisions.md, and DELETE the resolved entry from docs/escalations.md so the build continues.

DEFER when a finding is non-critical, does not break the playable game, is reversible later without large blast-radius, and does not block other tasks: move it to docs/backlog.md (with context + suggested fix), record the call in docs/decisions.md, DELETE the escalations entry, and let the loop continue.

ESCALATE-TO-HUMAN (rewrite that entry heading to start with "## NEEDS-HUMAN:" and stop) ONLY if it is genuinely blocking AND either deciding now is hard to reverse / high blast-radius, OR it blocks all other remaining tasks. When unsure, prefer DEFER.

CRITICAL correctness/determinism/security/SOLVABILITY/catalog-integrity (wrong years, invented events, kids-pool leakage)/dict-sync/baked-text-in-images/user-API-key-usage and invalid-a11y-markup are NEVER deferred. Never weaken tests, hooks, .claude/settings, or the review gate. Stay in the repo; local git only; never push. Make no changes beyond resolving the escalation.'

open_escalation() { [ -f docs/escalations.md ] && grep -qE '^## ' docs/escalations.md; }
needs_human()     { [ -f docs/escalations.md ] && grep -qE '^## NEEDS-HUMAN' docs/escalations.md; }
is_done()         { [ "$(awk 'NF{l=$0} END{print l}' verification.md 2>/dev/null)" = "DONE" ]; }

ts="$(date +%Y%m%d-%H%M%S)"; log="logs/supervised-$ts.log"; mkdir -p logs docs
echo "== Supervised autonomous build — Bunny's History Quest (low-interruption policy) =="
echo "Log: $log   (follow: tail -f $log  |  dashboard: bash scripts/watch-progress.sh)"
bash scripts/smoke-perms.sh || { echo "Smoke test failed — aborting."; exit 1; }

{
for round in $(seq 1 "$MAX_SUPERVISOR_ROUNDS"); do
  echo ""; echo "############ supervised round $round / $MAX_SUPERVISOR_ROUNDS ############"
  bash scripts/ralph.sh
  rc=$?
  if is_done; then echo ">> BUILD COMPLETE — verification.md ends with DONE."; exit 0; fi
  if open_escalation; then
    if needs_human; then
      echo ">> NEEDS-HUMAN escalation — stopping for your decision. See docs/escalations.md."; printf '\a'; exit 3
    fi
    echo ">> Escalation detected — invoking supervisor to triage..."
    claude --dangerously-skip-permissions -p "$RESOLVER_PROMPT" || echo "WARN: supervisor invocation exited non-zero."
    if needs_human; then
      echo ">> Supervisor escalated to you (NEEDS-HUMAN). Stopping. See docs/escalations.md."; printf '\a'; exit 3
    elif open_escalation; then
      echo ">> Supervisor left an unresolved entry — stopping for safety. See docs/escalations.md."; printf '\a'; exit 3
    else
      echo ">> Supervisor resolved/deferred it (see docs/decisions.md + docs/backlog.md). Resuming worker..."; continue
    fi
  fi
  echo ">> Worker stopped (rc=$rc) without DONE and without an open escalation — see the log above."; exit "$rc"
done
echo ">> Hit MAX_SUPERVISOR_ROUNDS ($MAX_SUPERVISOR_ROUNDS) — stopping so this can't ping-pong forever."; exit 4
} 2>&1 | tee "$log"
