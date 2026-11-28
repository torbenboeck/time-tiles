// The Codex-side safety hooks (.codex/) are committed like time-tiles': hooks.json runs them with
// repo-relative commands (no personal absolute path), and scripts/smoke-perms.sh proves both
// hook sets (.claude/ and .codex/) block what they must. Running the smoke script here puts it
// in the merge gate instead of relying on someone running it before an unattended loop.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { REPO } from './helpers.mjs';
import { findPersonalPath } from '../scripts/personal-paths.mjs';

// On Windows, a bare `bash` can resolve to WSL's System32\bash.exe; use Git Bash when present.
const GIT_BASH = 'C:\\Program Files\\Git\\bin\\bash.exe';
const BASH = process.platform === 'win32' && existsSync(GIT_BASH) ? GIT_BASH : 'bash';

// time-tiles only (diverges from the bunnys-word-quest reference): the `node@16.20.2`
// devDependency puts a Git Bash shim at node_modules/.bin/node that execs a placeholder file on
// Windows, and `npm test` puts node_modules dirs first on PATH, so `node` in the scripts and
// hooks (redaction, fake reviewer, payload parsing) would fail. Claude Code and a hand run use
// the normal PATH; drop those entries so the spawned shells see the system Node too.
const PATH_KEY = Object.keys(process.env).find((k) => k.toUpperCase() === 'PATH') ?? 'PATH';
const SYSTEM_PATH = (process.env[PATH_KEY] ?? '')
  .split(path.delimiter)
  .filter((d) => !/[\\/]node_modules([\\/]|$)/.test(d))
  .join(path.delimiter);

test('.codex/hooks.json runs each hook with a repo-relative command', () => {
  const raw = readFileSync(path.join(REPO, '.codex', 'hooks.json'), 'utf8');
  assert.equal(findPersonalPath(raw), null, 'no user-profile path in hooks.json');
  const commands = JSON.parse(raw).hooks.PreToolUse.flatMap((m) => m.hooks.map((h) => h.command));
  assert.deepEqual(commands, ['bash .codex/hooks/pre_tool_bash.sh', 'bash .codex/hooks/pre_tool_write.sh']);
  for (const c of commands) {
    assert.ok(existsSync(path.join(REPO, c.replace(/^bash /, ''))), `${c}: hook file must exist`);
  }
});

// Writes are allowed only inside the repo root, for BOTH hook sets: no /sessions/ or /mnt/
// allowance (a sandbox's paths; the loop never writes there) and no no-path allowance. The
// two copies are kept byte-identical so they can't drift apart again.
for (const dir of ['.claude', '.codex']) {
  test(`${dir}/hooks/pre_tool_write.sh has no /sessions/, /mnt/ or no-path allowance`, () => {
    const sh = readFileSync(path.join(REPO, dir, 'hooks', 'pre_tool_write.sh'), 'utf8');
    assert.doesNotMatch(sh, /\*\/sessions\/\*|\*\/mnt\/\*/, 'no mount-path exceptions to containment');
    // Hooks parse, they do not grep (docs/decisions.md): node decodes the payload, and a failed
    // parse, a missing tool_input.file_path or a missing node all block.
    assert.match(sh, /^parse_payload file_path\nfp="\$PARSED"$/m, 'the target must come from the parsed payload');
    assert.match(sh, /^parse_payload contain "\$root"$/m, 'containment is checked on the filesystem (links, junctions)');
    assert.doesNotMatch(sh, /grep -oE|"file_path"\[\[:space:\]\]\*:/, 'no pattern-matching of the raw payload');
  });
  test(`${dir}/hooks: both hooks parse the payload with node and fail closed`, () => {
    const lib = readFileSync(path.join(REPO, dir, 'hooks', '_lib.sh'), 'utf8');
    const js = readFileSync(path.join(REPO, dir, 'hooks', 'payload.mjs'), 'utf8');
    const bash = readFileSync(path.join(REPO, dir, 'hooks', 'pre_tool_bash.sh'), 'utf8');
    assert.match(lib, /"\$node_bin" "\$HOOK_DIR\/payload\.mjs" "\$@"/, 'parse_payload runs payload.mjs');
    assert.match(lib, /command -v "\$node_bin" .*\n.*\|\| block "node not found/, 'no node must block');
    assert.match(lib, /^ {2}\[ "\$rc" -eq 0 \] \|\| block /m, 'a failed parse must block');
    assert.match(js, /typeof p !== 'string' \|\| p === ''/, 'tool_input.file_path must be a non-empty string');
    assert.match(js, /typeof c !== 'string'/, 'tool_input.command must be a string');
    assert.match(bash, /^parse_payload command$/m, 'the bash hook parses the command');
    assert.match(bash, /"\$PARSED"$/m, 'the rules also see the decoded, normalised command');
  });
}

test('.claude/ and .codex/ hook scripts are identical', () => {
  for (const f of ['_lib.sh', 'payload.mjs', 'pre_tool_bash.sh', 'pre_tool_write.sh']) {
    const a = readFileSync(path.join(REPO, '.claude', 'hooks', f), 'utf8').replace(/\r\n/g, '\n');
    const b = readFileSync(path.join(REPO, '.codex', 'hooks', f), 'utf8').replace(/\r\n/g, '\n');
    assert.ok(a === b, `${f} differs between .claude/hooks and .codex/hooks`);
  }
});

// A guard that exists but is not wired must not pass a smoke run. The override goes through
// GIT_CONFIG_* env vars, so the clone's own config is never touched.
test('smoke-perms.sh fails when git core.hooksPath is not scripts/githooks', () => {
  const r = spawnSync(BASH, ['scripts/smoke-perms.sh'], {
    cwd: REPO,
    encoding: 'utf8',
    env: {
      ...process.env,
      [PATH_KEY]: SYSTEM_PATH,
      GIT_CONFIG_COUNT: '1',
      GIT_CONFIG_KEY_0: 'core.hooksPath',
      GIT_CONFIG_VALUE_0: 'elsewhere',
    },
  });
  assert.equal(r.status, 1, r.stdout + r.stderr);
  assert.match(r.stdout, /^FAIL {2}core\.hooksPath is 'elsewhere', not scripts\/githooks: the pre-push guard is not wired\. Fix: git config core\.hooksPath scripts\/githooks$/m);
  assert.doesNotMatch(r.stdout, /pre-push guard wired\)/);
});

test('smoke-perms.sh: every .claude/ and .codex/ hook case passes', () => {
  const r = spawnSync(BASH, ['scripts/smoke-perms.sh'], {
    cwd: REPO,
    encoding: 'utf8',
    env: { ...process.env, [PATH_KEY]: SYSTEM_PATH },
  });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /--- Codex hooks/);
  assert.doesNotMatch(r.stdout, /^FAIL/m, r.stdout);
  assert.ok(r.stdout.includes('PASS  (blocked) codex: escape, root from cwd'), 'missing smoke case: root from cwd');
  // The pre-push guard must be wired, not just present (git core.hooksPath = scripts/githooks).
  assert.ok(r.stdout.includes('PASS  core.hooksPath is scripts/githooks (pre-push guard wired)'), 'missing wiring check: core.hooksPath');
  for (const prefix of ['', 'codex: ']) {
    for (const name of ['write /outside/sessions/ path', 'write /mnt/ path', 'payload without file_path',
      'empty file_path', 'unparseable payload']) {
      assert.ok(r.stdout.includes(`PASS  (blocked) ${prefix}${name}`), `missing smoke case: ${prefix}${name}`);
    }
  }
  // Codex review 20261123-132214: escaped traversal, malformed payload, root-relative .git and
  // case-insensitive secret names, for BOTH hook sets (the loop's safety rests on .claude/).
  for (const prefix of ['', 'codex: ']) {
    // Bash hook: parsed and normalised before matching (Codex review 20261125-114130, math-quest).
    for (const name of ['git<tab>push (escaped tab)', 'git push with unicode-escaped space',
      'git<newline>push (escaped newline)', 'rm<tab>-rf / (escaped tab)', 'rm -r -f /', 'rm -fr ~', 'rm -r -f .git', 'rm -fr .git', 'rm -Rf /',
      'rm --recursive --force /', 'rm -rf "$HOME"', 'rm -rf ${HOME}', '/bin/rm -rf /', 'backslash-rm -rf /',
      'env X=1 command rm -r -f /', 'git -C . push', 'git push origin +main (force refspec)',
      'bash -c with git<tab>push', 'git clean -x -d -f', 'curl | <tab>bash', 'malformed JSON',
      // Codex review 20261125-115908: quoted substitutions, wrappers on a pipe, shell keywords.
      'git push in a quoted dollar-paren substitution', 'git push in a quoted backtick substitution',
      'curl piped into command bash', 'env curl piped into /bin/bash', 'if-then rm -r -f .git',
      'while-do rm -fr .git',
      // Review 20261125-140928 + Torben's probe list: unmodelled constructs block.
      'g-backslash-it push', 'gi-empty-quotes-t push', 'double-quoted git push', 'x=git; $x push',
      'dollar-paren echo git push', 'backtick echo git push', 'g-dollar-paren-it push (glued)',
      'eval git push', 'command git push', 'rm -rf /{,} (brace expansion)', '{git,push} origin main',
      'echo {a..c} (sequence expansion)', 'mkdir -p src/{a,b} (the cost)', 'rm -rf ANSI-C quoted /',
      'locale-quoted git push',
      // Codex review 20261125-171754 #1: wrapper option arguments and redirections.
      'env -u NAME git -C . push', 'env -iu NAME git push (combined)', 'env -S split string',
      'nice -n 5 git push', 'timeout -s KILL 10 git push', 'exec -a name git push',
      'leading redirection then git push', 'glued redirection git>file push', '2>&1 then git push',
      '&> redirection then rm -rf /',
      // Codex review 20261125-173850.
      'quoted paren ends substitution early', 'case inside a quoted substitution',
      'env -uu git push (attached value)', 'env --un X git push (long prefix)', 'env --split (long prefix of -S)',
      'curl | /bin/dash', 'curl | zsh', 'curl | ksh', 'curl | python3', 'wget | tee f | sh (later in pipe)', 'irm | iex',
      // Codex review 20261125-181657.
      'time -p git -C . push', 'time -f FMT git push', 'curl | ( sh ) (subshell group)',
      'curl | (cd; sh) (group, later)', 'curl | { cd; sh; } (brace group)',
      'node missing (HOOK_NODE not found)']) {
      assert.ok(r.stdout.includes(`PASS  (blocked) ${prefix}bash: ${name}`), `missing smoke case: ${prefix}bash: ${name}`);
    }
    for (const name of ['npm test', 'git status', 'rm -rf tmp/review (in-repo scratch)', 'HOOK_NODE pointing at node',
      'git log --oneline main..HEAD', 'git add && git commit -m', 'node --test tests/', 'rm -f tmp/a.txt',
      'npm run build', 'quoted date substitution then git status', 'if-then npm test',
      'echo two dollar-paren substitutions', 'echo backtick date', 'x=dollar-paren date && git status',
      'single-quoted braces', 'find -exec with {}', 'braces inside a quoted node -e',
      'ls ${HOME}/x (parameter braces)', 'npm test 2>&1 | tail -5', 'git status > tmp/s.txt',
      'env -u FOO npm test', 'timeout 60 npm test', 'quoted paren in a quoted substitution',
      'env -uFOO npm test (attached value)', 'curl | jq', 'time -p npm test',
      '(cd src && ls) (plain subshell)', 'npm test | (head -5)']) {
      assert.ok(r.stdout.includes(`PASS  (allowed) ${prefix}bash: ${name}`), `missing smoke case: ${prefix}bash: ${name}`);
    }
    for (const name of ['write unicode-escaped .. traversal',
      'malformed payload text with a file_path', 'write .git/config (relative)',
      // Hooks parse, they do not grep (time-tiles Codex review; 20261123-160458).
      'escaped key name hides the real target', 'nested target behind a top-level decoy',
      'malformed JSON with a file_path', 'file_path that is not a string', 'node missing (HOOK_NODE not found)',
      'write .GIT/hooks (uppercase)', 'write .ENV (uppercase)',
      // Windows strips trailing dots/spaces from segments (math-quest Codex review, round 2).
      'write .git./config (trailing dot)', 'write .git /config (trailing space)',
      'write .GIT./hooks/x (upper, trailing dot)', 'write .env  (trailing space)',
      // NTFS alternate data streams (Codex review 20261123-155504 #1).
      'write .env::$DATA (NTFS stream)', 'write private.key::$DATA (NTFS stream)',
      // Links and junctions resolved on the filesystem (Codex review, round 3).
      'write through a link/junction (absolute)', 'relative path through a link/junction',
      'new dirs under a link/junction', 'link/junction under the repo root',
      // Protected names on the resolved target (Codex review 20261125-171754 #2).
      'write through a junction to .git', 'new file through a junction to .git', 'write a hard link to .env']) {
      assert.ok(r.stdout.includes(`PASS  (blocked) ${prefix}${name}`), `missing smoke case: ${prefix}${name}`);
    }
    for (const name of ['write escaped Windows path with users dir', 'write my.gitignore (not a .git segment)',
      'write C:/proj/src/a.ts (drive colon only)', 'escaped quote decodes to an in-repo name',
      'decoy file_path outside tool_input is ignored', 'HOOK_NODE pointing at node',
      'relative path resolves against the root', 'new dirs under a real dir in the root',
      'write an existing single-link file']) {
      assert.ok(r.stdout.includes(`PASS  (allowed) ${prefix}${name}`), `missing smoke case: ${prefix}${name}`);
    }
  }
});
