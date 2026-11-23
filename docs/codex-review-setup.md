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

Fail-closed: PASS requires the reviewer to exit 0, exactly one line starting with
`VERDICT:`, that line being exactly `VERDICT: PASS`, and nothing after it. A missing,
duplicate or malformed verdict, text after PASS, a crashed reviewer, a bad `--base`, a failed
git capture, a file-mode reviewer that writes no final message (below) or a failed log
redaction ⇒ **FAIL**. The reviewer runs **read-only** — it reviews, it never edits.
`tests/codex-review.test.mjs` pins this with a fake reviewer
(`tests/fixtures/fake-reviewer.mjs`).

**Scratch files stay in the repo.** Everything the script writes while it runs (file lists,
reviewer stdout/stderr, the final-message file, the draft log) goes to a per-run directory under
the gitignored `tmp/review/`, never the OS temp directory. On exit, including every failure, it
is removed, then `tmp/review/` once empty. The tests use the same place. `REVIEW_LOG_DIR` (a
test hook) must resolve inside the repo; anything else is refused before anything is created.

**Redact, then publish.** The log is drafted and redacted in the run directory, and only then
moved to `docs/reviews/`. The reviewer's stderr tail is redacted the same way before it is
printed. If redaction fails, nothing is published or printed.

**Diagnosable failures.** When the reviewer exits non-zero, or a file-mode reviewer ends
without a final message, the last 20 lines of its stderr are printed to the terminal, redacted
and never in the log, so a usage-limit or authentication error shows.

**Large changes: per-file summaries.** Codex rejects input over 1,048,576 characters, and a
commit that deletes thousands of lines of old transcripts can exceed that alone. So the diff is
built per file, and a file whose own diff exceeds `REVIEW_MAX_FILE_DIFF` characters (default
100000) is sent as one line (`=== SUMMARISED: <path> (+N/-M, <reason>) ===`) instead of its
hunks. **Size is the only criterion:** a small deletion is a reviewable change and is sent in
full. The file's full patch is written to `tmp/review/summarised/<path>.patch` and the summary
line names it, so a reviewer with read access can open it (a deleted file is gone from the
working tree). The prompt explains these lines, and the log header lists every summarised file.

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

Then `/ship` step 4 just runs `bash scripts/codex-review.sh` (optionally `--base <ref>`).
The review is saved to `docs/reviews/<timestamp>.md` for auditability: a short header (base,
reviewer command, exit code, summarised files) plus the reviewer's **final message only**,
never its transcript.

- **File mode:** `codex exec` (the script adds `--output-last-message` itself), or any reviewer
  run with `REVIEW_OUTPUT=file`. Its stdout is a transcript and is **never read**. An empty or
  missing final-message file is FAIL whatever the exit code; the log gets the header plus a note.
- **Stdout mode:** every other reviewer (`claude -p` prints only its final message).

User-profile paths are redacted (`scripts/personal-paths.mjs`) before the log can be committed.
`scripts/codex-review.sh`, `scripts/personal-paths.mjs`, `tests/codex-review.test.mjs` and
`tests/fixtures/fake-reviewer.mjs` come from **bunnys-word-quest, the reference** for this
shared tooling. The one local change is the test's PATH filter for this repo's `node@16.20.2`
devDependency.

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
