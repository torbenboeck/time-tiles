#!/usr/bin/env bash
# pre_tool_bash.sh — PreToolUse hook for the Bash tool. Fail-closed.
# Blocks destructive / exfiltrating / repo-escaping commands even under
# --dangerously-skip-permissions. Wire it in .claude/settings.json (PreToolUse: Bash).

HOOK_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=_lib.sh
. "$HOOK_DIR/_lib.sh"

payload="$(read_stdin)"
# Hooks PARSE the payload, they do not grep it (docs/decisions.md). Matching the raw JSON let an
# escape hide a command (Codex review 20261125-114130: "git<tab>push" and a unicode-escaped space
# both passed). parse_payload (_lib.sh) decodes tool_input.command and NORMALISES it: words split
# on any whitespace, quotes and escapes removed, combined short flags expanded (rm -r -f, rm -fr
# and rm -rf are one form), env prefixes and wrappers (env, command, nohup, a path like
# /usr/bin/rm) stripped, bash -c and eval bodies recursed into, $HOME resolved to ~. The rules
# below run on three layers at once: the normalised lines, the decoded command with whitespace
# collapsed, and the raw payload as before (the fixed-string layer).
parse_payload command
norm="$(printf '%s' "$payload" | normalize)"$'\n'"$PARSED"

# --- Destructive filesystem / VCS ---
case "$norm" in
  *"rm -rf /"*|*"rm -rf ~"*|*"rm -rf .git"*|*"rm -rf .claude"*|*"rm -fr /"*) \
    block "destructive rm of root/home/.git/.claude" ;;
  *" rm -rf *"*|*"rm -rf *"*) block "rm -rf with wildcard — too broad for an unattended loop" ;;
  *"git push --force"*|*"git push -f"*|*"--force-with-lease"*) block "force-push (history rewrite)" ;;
  *"git push"*) block "git push — this template is local-only (no remote). Commit locally instead." ;;
  *"git reset --hard origin"*|*"git reset --hard head~"*) block "hard reset to remote/ancestor — destroys local work" ;;
  *"git clean -fdx"*|*"git clean -xfd"*) block "git clean -fdx wipes untracked + ignored files" ;;
  *"git branch -d main"*|*"git branch -d master"*|*"git checkout --orphan"*) block "deleting/orphaning the main branch" ;;
esac

# --- Remote code execution / exfiltration ---
case "$norm" in
  *"curl "*"| sh"*|*"curl "*"| bash"*|*"wget "*"| sh"*|*"wget "*"| bash"*|*"iwr "*"| iex"*) \
    block "pipe-to-shell remote code execution" ;;
  *"| sudo "*|*" sudo "*) block "sudo / privilege escalation" ;;
esac

# --- Disk / system level ---
case "$norm" in
  *"mkfs"*|*" dd if="*|*"of=/dev/"*|*":(){ :|:& };:"*|*"chmod -r 777 /"*|*"chmod 777 -r /"*) \
    block "low-level disk / fork-bomb / chmod 777 -R /" ;;
esac

# --- Secrets exfiltration via read of common secret files ---
case "$norm" in
  *"cat .env"*|*"cat ~/.ssh/"*|*"cat ~/.aws/"*|*"type .env"*|*".pem"*"|"*|*"id_rsa"*) \
    block "reading/piping secrets (.env, ssh/aws keys, id_rsa)" ;;
esac

allow
