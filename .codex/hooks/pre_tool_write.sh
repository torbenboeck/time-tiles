#!/usr/bin/env bash
# pre_tool_write.sh — PreToolUse hook for Write/Edit/MultiEdit. Fail-closed.
# Keeps writes inside the repo and away from secrets / VCS internals.
# IMPORTANT: secret/.git checks run against the extracted file_path ONLY — never the
# file CONTENT — so ordinary source (e.g. `e.key`, `import.meta.env`) is not flagged.
HOOK_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
. "$HOOK_DIR/_lib.sh"

payload="$(read_stdin)"
root="$(project_root)"

# Hooks PARSE the payload, they do not grep it (docs/decisions.md). Pattern matching raw JSON
# kept missing encodings: a key spelled with a unicode escape, a decoy "file_path" outside
# tool_input, text that is not JSON at all (Codex reviews 20261123-132214, 20261123-160458,
# time-tiles). parse_payload (_lib.sh) runs payload.mjs, which requires tool_input.file_path as
# a non-empty string and prints it DECODED; every check below runs on that value. No node:
# blocked (fail closed).
parse_payload file_path
fp="$PARSED"

# Normalise for matching: map the decoded path's Windows backslash separators to '/' and
# squeeze runs of '/', so the containment comparison against the project root also works
# on Windows harnesses.
# A leading double separator is a UNC/network target, NOT an escaping artefact
# (drive paths start with a drive letter, POSIX paths with a single '/') — refuse
# it BEFORE squeezing, which would otherwise erase the distinction.
fpu="$(printf '%s' "$fp" | tr '\\' '/')"
case "$fpu" in
  //*) block "UNC/network write path ($fp) — never in-repo" ;;
esac
fpn="$(printf '%s' "$fpu" | tr -s '/')"

# NTFS alternate data streams: '.env::$DATA' and 'private.key::$DATA' write the file's own
# contents, and 'a.ts:x' a hidden stream, while their text ends in neither a secret suffix nor
# a .git segment (Codex review 20261123-155504 #1). A colon is legal only as the drive letter
# (C:/...) at the very start; refuse any other, BEFORE the suffix tests.
fpd="$fpn"
case "$fpd" in [A-Za-z]:*) fpd="${fpd#??}" ;; esac
case "$fpd" in
  *:*) block "colon in write path ($fp): NTFS alternate data streams are refused" ;;
esac

# Windows strips trailing dots and spaces from every path segment, so '.git./config',
# '.git /config' and '.env ' resolve to the protected files while their text matches none
# of the patterns below (math-quest Codex review, round 2). Refuse any segment that ends
# in a dot or a space, BEFORE the .git and secret checks. This also refuses '.' and '..'.
case "$fpn" in
  *./*|*' '/*|*.|*' ') block "path segment ending in a dot or a space ($fp): Windows would strip it" ;;
esac

# Secret files / VCS internals — matched on the PATH only, CASE-INSENSITIVELY (Windows and
# macOS filesystems are case-insensitive), with .git matched as a whole path segment,
# including at the start of a relative path (.git/config) (Codex review 20261123-132214 #2).
fpl="$(printf '%s' "$fpn" | tr '[:upper:]' '[:lower:]')"
case "$fpl" in
  *.env|*.env.*|*.pem|*.key|*id_rsa*) block "writing a secret file ($fp)" ;;
  .git|.git/*|*/.git|*/.git/*)       block "writing inside .git internals ($fp)" ;;
esac

# '..' segments would defeat the prefix containment check below — refuse outright.
case "$fpn" in
  */../*|*/..|../*|..) block "path traversal ('..') in write path ($fp)" ;;
esac

# Containment: an absolute path must live inside the repo. No other exceptions: a path that
# merely CONTAINS /sessions/ or /mnt/ (e.g. /outside/sessions/x) used to pass, which let any
# out-of-repo write through. Matched on the normalised path so backslash-led (UNC) forms
# count as absolute too.
case "$fpn" in
  /*|[A-Za-z]:*)
    rootn="$(printf '%s' "$root" | tr '\\' '/' | tr -s '/')"
    case "$fpn" in
      "$rootn"/*|"$rootn") : ;;
      *) block "write to '$fp' is outside the project root ($root)" ;;
    esac
    ;;
esac

# The checks above read the TEXT. A link or junction inside the repo can still point out of it
# (Codex review, round 3), and a relative path is relative to the project root, not to the
# hook's working directory. payload.mjs resolves the target against the root, realpaths its
# nearest existing ancestor (links and junctions followed) and blocks unless the result is
# inside the realpathed root. Anything it cannot resolve blocks.
parse_payload contain "$root"

allow
