# Adversarial review — on the codebase, no PR

> **Active reviewer: Claude Code (`claude -p`), permanently — DEC-063 (2026-06-15).**
> `scripts/run-supervised.sh` unsets `REVIEW_CMD` (so the review script uses its read-only `claude -p` default) and ignores any inherited
> value, so reviews run on Claude Code by default and do NOT auto-revert to Codex. The wrapper
> `scripts/codex-review.sh` is backend-agnostic; the Codex wiring below is kept as an optional
> alternative (e.g. for a fully independent reviewer when you have Codex quota).

This template runs **Codex as an adversarial reviewer directly against the
codebase** (working tree / local diff), not against a GitHub pull request. The
review is the gate in `/ship`: a deterministic `VERDICT: PASS` is required before
any local commit.

## Why review the codebase instead of a PR

- No GitHub in this template (by design — local-only to start).
- The valuable property of PR review is an **independent reviewer in a fresh
  context** that sees only the change and the criteria. You get that from Codex
  reading the local diff just as well as from a PR — without the remote.

## The contract `/ship` relies on

The reviewer must end its reply with **exactly one** final line:

```
VERDICT: PASS
```

or

```
VERDICT: FAIL
1. <blocking item>
2. <blocking item>
```

Missing or ambiguous verdict ⇒ treated as **FAIL**. The reviewer runs **read-only**
— it reviews, it never edits.

## Wiring an alternative reviewer (e.g. Codex) — optional

`scripts/codex-review.sh` is a thin wrapper. It builds the prompt + captures the
diff, then pipes both on stdin to whatever you put in `REVIEW_CMD`, and parses
the final `VERDICT:` line. Set it to however you invoke Codex, e.g.:

```bash
# OpenAI Codex CLI — read the prompt from stdin (the trailing `-`).
# `codex exec` is non-interactive and read-only by default; --sandbox is explicit.
export REVIEW_CMD='codex exec --sandbox read-only -'
# If your codex version rejects --sandbox, the minimal form also works (read-only is default):
#   export REVIEW_CMD='codex exec -'
# (Older docs showed --ask-for-approval never; some versions reject it on `exec`. Omit it.)
```
Quick check it works (should print a VERDICT line):
```bash
echo "Reply with exactly one line: VERDICT: PASS" | codex exec --sandbox read-only -
```
Prerequisite: `codex` installed and authenticated (`codex login`, or `OPENAI_API_KEY` set).
Check your version's exact flags with `codex exec --help`.

Then `/ship` step 4 just runs `bash scripts/codex-review.sh`. The review is saved to
`docs/reviews/<timestamp>.md` for auditability.

> If you instead have a global Claude Code slash command like
> `/codex:adversarial-review`, you can use that directly with the same
> deterministic-verdict instruction, pointed at the working tree. The wrapper exists
> so the flow works even without that global command.

## What to tell the reviewer to focus on

Point Codex at correctness hot-spots and the project's stated invariants
(`CLAUDE.md`, `spec/`). Ask it to take the **strictest reasonable reading** of any
ambiguous invariant, verify that **tests actually cover** the change, and look for
regressions, security holes, and edge cases. Prefer **positive** invariant
formulations in your spec so the strict reading and the intended reading coincide.

## Escalation rules (in `/ship`)

- One auto-fix + re-review cycle per set of findings; then escalate.
- A new, distinct issue on re-review resets the cycle (cap: 3 distinct issues).
- A **spec/design** question (not a bug) ⇒ pause and ask the user.
- A **user contradiction** across turns ⇒ surface and ask which supersedes.
