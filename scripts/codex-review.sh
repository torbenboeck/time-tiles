#!/usr/bin/env bash
# codex-review.sh — adversarial review DIRECTLY ON THE CODEBASE (no PR).
# Captures the change set (tracked diff + UNTRACKED new files, since git diff omits
# those) and pipes it to a reviewer CLI, enforcing a deterministic VERDICT.
#
# Default reviewer: Claude Code headless (`claude -p`), read-only via --disallowedTools.
# Override with REVIEW_CMD, e.g. to use OpenAI Codex:
#   export REVIEW_CMD='codex exec --sandbox read-only -'
# The legacy CODEX_REVIEW_CMD is deliberately IGNORED: it lingers in shell profiles
# from the Codex era and would silently re-route the gate to a dead reviewer.
#
# Usage:   bash scripts/codex-review.sh [--base <git-ref>]
# Output:  docs/reviews/<timestamp>.md (header + the reviewer's FINAL message only);
#          prints the final VERDICT line. Exit 0 = PASS, 1 = FAIL (or any error).
# FAIL-CLOSED: a bad --base, a failed git capture, a reviewer that exits non-zero, a
# missing/duplicate/non-exact verdict, a file-mode reviewer without a final-message file,
# or a failed log redaction all end in FAIL.
# Env:     REVIEW_OUTPUT=file        treat a non-Codex reviewer as file mode (see step 3)
#          REVIEW_MAX_FILE_DIFF=<n>  per-file diff size (chars) above which a file is
#                                    summarised instead of sent (default 100000)
#          REVIEW_LOG_DIR=<dir>      overrides docs/reviews (tests/codex-review.test.mjs)
# Scratch: tmp/review/ (gitignored, inside the repo), removed on exit.
# Reference copy: this repo is the reference for the review tooling shared with Bunny's
# Math Quest (scripts/codex-review.sh, scripts/personal-paths.mjs, tests/codex-review.test.mjs).
# See docs/codex-review-setup.md.

set -uo pipefail
cd "$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)" || exit 1

fail() { # fail <reason>: one place that prints the FAIL verdict and exits 1.
  echo "ERROR: $1" 1>&2
  echo "VERDICT: FAIL  ($1)"
  exit 1
}

# 0) Arguments: only `--base <ref>`. Anything else is an error, not silently ignored.
BASE=""
while [ $# -gt 0 ]; do
  case "$1" in
    --base)
      [ $# -ge 2 ] && [ -n "$2" ] || fail "--base needs a git ref"
      BASE="$2"; shift 2 ;;
    *) fail "unknown argument: $1 (usage: codex-review.sh [--base <git-ref>])" ;;
  esac
done
if [ -n "$BASE" ] && ! git rev-parse --verify --quiet "${BASE}^{commit}" >/dev/null; then
  fail "--base '$BASE' is not a valid commit"
fi

LOG_DIR="${REVIEW_LOG_DIR:-docs/reviews}"
# in_repo DIR: exit 0 only if DIR resolves strictly INSIDE the repo ON THE FILESYSTEM. The
# nearest existing ancestor goes through realpath (links and junctions followed), the
# not-yet-existing tail is appended, and the repo root gets the same treatment. Text-only
# containment let a REVIEW_LOG_DIR or tmp/review under an in-repo junction publish outside the
# repo (Codex review 20261125-171754 #3). Anything unresolvable counts as outside.
in_repo() {
  node -e '
const fs = require("fs"), p = require("path");
const real = (abs) => {
  let a = abs; const tail = [];
  for (;;) {
    try { fs.lstatSync(a); break; } catch (e) {
      if (e.code !== "ENOENT" && e.code !== "ENOTDIR") process.exit(1);
      const up = p.dirname(a); if (up === a) process.exit(1);
      tail.unshift(p.basename(a)); a = up;
    }
  }
  try { return p.join(fs.realpathSync.native(a), ...tail); } catch { process.exit(1); }
};
const rel = p.relative(real(process.cwd()), real(p.resolve(process.argv[1])));
process.exit(rel !== "" && !rel.startsWith("..") && !p.isAbsolute(rel) ? 0 : 1);
' "$1"
}

# The log directory must resolve INSIDE the repo (CLAUDE.md: no out-of-repo writes), checked
# before anything is created and again once it exists. REVIEW_LOG_DIR exists for the tests; an
# absolute path elsewhere, a ../ escape or a path through a link out of the repo is refused.
in_repo "$LOG_DIR" || fail "REVIEW_LOG_DIR must be a directory inside the repository (got '$LOG_DIR')"
mkdir -p "$LOG_DIR" || fail "cannot create $LOG_DIR"
in_repo "$LOG_DIR" || fail "REVIEW_LOG_DIR must be a directory inside the repository (got '$LOG_DIR')"
ts="$(date +%Y%m%d-%H%M%S)"
out="${LOG_DIR}/${ts}.md"

# Scratch space stays INSIDE the repo (CLAUDE.md: no out-of-repo writes), under the gitignored
# tmp/review/. One mktemp dir per run, so concurrent runs never share files. On exit the run dir
# is removed, then tmp/review/ itself once it is empty. Paths are relative to the repo root
# (the cd above), which every reviewer and child process also runs from.
REVIEW_TMP_ROOT="tmp/review"
# Unredacted scratch output lands here, so it gets the same filesystem check (a junction at tmp/
# or tmp/review would send it out of the repo), before and after creating it.
in_repo "$REVIEW_TMP_ROOT" || fail "$REVIEW_TMP_ROOT must resolve inside the repository (a link or junction out of it?)"
mkdir -p "$REVIEW_TMP_ROOT" || fail "cannot create $REVIEW_TMP_ROOT"
in_repo "$REVIEW_TMP_ROOT" || fail "$REVIEW_TMP_ROOT must resolve inside the repository (a link or junction out of it?)"
tmpdir="$(mktemp -d "$REVIEW_TMP_ROOT/run.XXXXXX")" || fail "mktemp failed in $REVIEW_TMP_ROOT"
# Full patches of summarised files go to tmp/review/summarised/<path>.patch, so a reviewer with
# read access can open what the prompt leaves out (a deleted file cannot be read from the working
# tree, and claude -p has no Bash for git show). The path is fixed, so the directory doubles as a
# lock: if it already exists, another run is using it (or a killed run left it behind), and this
# run stops rather than mix or delete that run's patches. It is removed on exit, after publishing.
SUM_DIR="$REVIEW_TMP_ROOT/summarised"
sum_owned=0
trap '[ "$sum_owned" -eq 1 ] && rm -rf "$SUM_DIR"; rm -rf "$tmpdir"; rmdir "$REVIEW_TMP_ROOT" 2>/dev/null' EXIT
mkdir "$SUM_DIR" 2>/dev/null || fail "$SUM_DIR already exists: another review is running, or a killed run left it (remove it once no review is running)"
sum_owned=1

# 1) Tracked changes vs base (or vs HEAD, or everything if there is no commit yet).
#    A failed capture aborts: reviewing an empty diff would approve nothing at all.
#    Built PER FILE so a huge file cannot blow the reviewer's input limit (Codex: 1,048,576
#    characters). A file whose own diff exceeds REVIEW_MAX_FILE_DIFF characters is sent as a
#    one-line summary (path, +N/-M, reason) instead of its hunks; the log header lists every
#    summarised file. The size is the ONLY criterion: a small deletion (one removed check, a
#    small deleted file) is a reviewable change and stays visible (Codex review 20261123-131733).
#    --no-renames keeps one path per record; -z keeps non-ASCII names real (see step 2).
MAX_FILE_DIFF="${REVIEW_MAX_FILE_DIFF:-100000}"
case "$MAX_FILE_DIFF" in ''|*[!0-9]*) fail "REVIEW_MAX_FILE_DIFF must be a whole number of characters" ;; esac
summarised=""
if [ -n "$BASE" ] || git rev-parse --verify --quiet HEAD >/dev/null; then
  ref="${BASE:-HEAD}"
  git diff --no-renames --numstat -z "$ref" > "$tmpdir/numstat" || fail "git diff $ref failed"
  base_diff=""
  while IFS= read -r -d '' rec; do
    plus="${rec%%$'\t'*}"; rest="${rec#*$'\t'}"
    minus="${rest%%$'\t'*}"; f="${rest#*$'\t'}"
    file_diff="$(git diff --no-renames "$ref" -- ":(literal)$f")" || fail "git diff $ref -- $f failed"
    reason=""
    if [ "${#file_diff}" -gt "$MAX_FILE_DIFF" ]; then
      reason="diff ${#file_diff} chars > ${MAX_FILE_DIFF}"
    fi
    if [ -n "$reason" ]; then
      line="$f (+${plus}/-${minus}, ${reason})"
      patch="$SUM_DIR/$f.patch"
      mkdir -p "$(dirname "$patch")" || fail "cannot create the directory for $patch"
      printf '%s\n' "$file_diff" > "$patch" || fail "cannot write $patch"
      base_diff+=$'\n'"=== SUMMARISED: ${line}; full patch: ${patch} ==="
      summarised+="${summarised:+; }${line}"
    else
      base_diff+=$'\n'"${file_diff}"
    fi
  done < "$tmpdir/numstat"
else
  base_diff="$(git diff && git diff --cached)" || fail "git diff failed"
fi

# 2) Include UNTRACKED files — git diff omits them, but scaffolding creates new files,
#    and reviewing without them produces false "missing/incomplete" findings.
#    Skip review logs, run logs, lockfiles, and anything large/binary.
#    NUL-delimited (-z): without it git C-quotes non-ASCII names ("\303\246ndring.md"), the
#    quoted string isn't a real path, and the file would silently drop out of the review.
#    Any file that can't be read is a FAIL, never "omitted".
git ls-files -z --others --exclude-standard > "$tmpdir/untracked" || fail "git ls-files failed"
untracked=""
while IFS= read -r -d '' f; do
  case "$f" in
    docs/reviews/*|logs/*|tmp/review/*|*.lock|*.log) continue ;;
  esac
  [ -r "$f" ] || fail "cannot read untracked file: $f"
  sz=$(wc -c < "$f") || fail "cannot size untracked file: $f"
  sz="${sz//[[:space:]]/}"
  if [ "$sz" -eq 0 ]; then
    untracked+=$'\n'"=== NEW FILE (empty): $f ==="
  elif [ "$sz" -gt 200000 ]; then
    untracked+=$'\n'"=== NEW FILE (skipped, ${sz} bytes): $f ==="
  elif LC_ALL=C grep -qI . "$f"; then
    body="$(sed 's/^/+/' "$f")" || fail "cannot read untracked file: $f"
    untracked+=$'\n'"=== NEW FILE: $f ==="$'\n'"$body"
  else
    untracked+=$'\n'"=== NEW BINARY FILE (omitted): $f ==="
  fi
done < "$tmpdir/untracked"

DIFF="${base_diff}${untracked}"
[ -z "$DIFF" ] && DIFF="$(git status --porcelain; echo '(no diff captured; review the working tree files directly)')"

# 3) Adversarial review prompt (deterministic verdict required).
read -r -d '' PROMPT <<'PROMPT_EOF'
You are a strict, adversarial code reviewer. Review the change below against the
project's CLAUDE.md and any spec/ for MERGE-READINESS on the local main line.
Verify: correctness, that tests actually cover the change, no regressions, no
security or edge-case holes, and that project invariants (see CLAUDE.md) hold.
Prefer the strictest reasonable reading of any ambiguous invariant.
NOTE: the change set below includes both tracked diffs AND the full content of new
(untracked) files, shown under "=== NEW FILE: <path> ===". Treat those new files as
part of the change — do NOT flag them as missing.
A line "=== SUMMARISED: <path> (+N/-M, <reason>); full patch: <patch path> ===" stands for a
file whose diff was left out because it is too large to send. The file IS part of the change.
Its complete diff is in <patch path> (relative to the repository root): read it there,
including for deleted files, which are no longer in the working tree.
Your reply must contain EXACTLY ONE verdict line, and nothing may follow it except
the numbered list of a FAIL:
  "VERDICT: PASS"  as the very last line, if there are no blocking or major issues;
  "VERDICT: FAIL"  followed by a numbered list of the blocking items, otherwise.
--- CHANGE UNDER REVIEW ---
PROMPT_EOF

# Reviewer command: REVIEW_CMD if set, else Claude Code headless. The reviewer must
# stay read-only — for claude -p that is enforced by denying all mutating tools
# (Read/Grep stay available for context). Legacy CODEX_REVIEW_CMD is ignored (see header).
DEFAULT_REVIEW_CMD='claude -p --disallowedTools "Write,Edit,NotebookEdit,Bash,Task"'
REVIEW_CMD="${REVIEW_CMD:-$DEFAULT_REVIEW_CMD}"

if ! command -v "${REVIEW_CMD%% *}" >/dev/null 2>&1; then
  fail "reviewer CLI '${REVIEW_CMD%% *}' not found (see docs/codex-review-setup.md)"
fi

# The reviewer's FINAL message is what gets judged and saved — never its transcript
# (Codex prints loaded skills, instruction files and every command it ran: private, and
# the repo is public). Reviewers that can write it to a file get REVIEW_LAST_MESSAGE_FILE.
# FILE MODE: `codex exec` (wired to it via --output-last-message), or any reviewer run with
# REVIEW_OUTPUT=file. A file-mode reviewer's stdout IS its transcript, so it is never read:
# an empty or missing final-message file is a FAIL, whatever the exit code, and nothing of
# stdout reaches the log. Other reviewers (claude -p) print only the final message on stdout;
# for them stdout is used when the file stays empty.
export REVIEW_LAST_MESSAGE_FILE="$tmpdir/last-message.md"
: > "$REVIEW_LAST_MESSAGE_FILE"
cmd="$REVIEW_CMD"
file_mode=0
[ "${REVIEW_OUTPUT:-}" = "file" ] && file_mode=1
case "$cmd" in
  "codex exec"|"codex exec "*)
    cmd="codex exec --output-last-message \"\$REVIEW_LAST_MESSAGE_FILE\"${cmd#codex exec}"
    file_mode=1 ;;
esac

printf '%s\n%s\n' "$PROMPT" "$DIFF" | eval "$cmd" > "$tmpdir/stdout" 2> "$tmpdir/stderr"
rc=$?
no_final=0
if [ -s "$REVIEW_LAST_MESSAGE_FILE" ]; then
  REVIEW="$(cat "$REVIEW_LAST_MESSAGE_FILE")"
elif [ "$file_mode" -eq 1 ]; then
  no_final=1
  REVIEW="(no final message: the reviewer wrote no final-message file; its stdout transcript was discarded)"
else
  REVIEW="$(cat "$tmpdir/stdout")"
fi
REVIEW="${REVIEW//$'\r'/}"

# Redact-then-publish: everything that leaves the scratch dir (the log published to
# docs/reviews/, the stderr tail printed on the terminal) is first redacted IN tmp/review/,
# and only published if that succeeded. On any failure the EXIT trap deletes the scratch dir,
# so no unredacted copy survives anywhere.
redact() { node scripts/personal-paths.mjs "$1" >/dev/null 2>&1; }

# Diagnosable failure: the reviewer's last 20 stderr lines, redacted, on the TERMINAL only
# (never in the log), so a usage-limit or auth error is visible instead of a bare FAIL.
show_stderr_tail() {
  tail -n 20 "$tmpdir/stderr" > "$tmpdir/stderr-tail" 2>/dev/null || : > "$tmpdir/stderr-tail"
  if ! redact "$tmpdir/stderr-tail"; then
    echo "(reviewer stderr not shown: personal-path redaction failed)" 1>&2
    return 0
  fi
  { echo "--- reviewer stderr (last 20 lines, profile paths redacted) ---"
    cat "$tmpdir/stderr-tail"; echo "---"; } 1>&2
}

# 4) Draft header + final message in the scratch dir, redact it there, then publish it.
draft="$tmpdir/log.md"
{
  printf '# Adversarial review — %s\n\n' "$ts"
  printf -- '- base: `%s`\n' "${BASE:-HEAD (uncommitted changes)}"
  printf -- '- reviewer: `%s` (exit %s)\n' "$REVIEW_CMD" "$rc"
  printf -- '- summarised (diff not sent): %s\n' "${summarised:-none}"
  printf -- '- saved: reviewer final message only\n\n'
  printf '%s\n' "$REVIEW"
} > "$draft" || fail "cannot write $draft"
redact "$draft" || fail "personal-path redaction failed; nothing published to $LOG_DIR"
mv "$draft" "$out" || fail "cannot write $out"
echo "Saved review to $out"

if [ "$no_final" -eq 1 ]; then
  show_stderr_tail
  fail "file-mode reviewer wrote no final message (exit $rc); stdout discarded"
fi

# 5) Verdict. PASS only if ALL hold: reviewer exited 0; exactly one line starts with
#    "VERDICT:"; it is exactly "VERDICT: PASS" or "VERDICT: FAIL"; and a PASS is the
#    last non-empty line. Everything else (no verdict, two verdicts, "PASS with …",
#    text after PASS, a crashed reviewer) is FAIL.
if [ "$rc" -ne 0 ]; then
  show_stderr_tail
  fail "reviewer exited $rc"
fi
verdicts="$(printf '%s\n' "$REVIEW" | grep -E '^[[:space:]]*VERDICT:' || true)"
n=0; [ -n "$verdicts" ] && n="$(printf '%s\n' "$verdicts" | wc -l | tr -d ' ')"
[ "$n" -eq 1 ] || fail "expected exactly one VERDICT line, found $n"
verdict="$(printf '%s' "$verdicts" | sed -E 's/^[[:space:]]+//; s/[[:space:]]+$//')"
last="$(printf '%s\n' "$REVIEW" | sed -E 's/[[:space:]]+$//' | grep -v '^$' | tail -n1)"
case "$verdict" in
  "VERDICT: PASS")
    [ "$last" = "VERDICT: PASS" ] || fail "text after VERDICT: PASS"
    echo "VERDICT: PASS"; exit 0 ;;
  "VERDICT: FAIL")
    echo "VERDICT: FAIL"; exit 1 ;;
  *) fail "malformed verdict line: $verdict" ;;
esac
