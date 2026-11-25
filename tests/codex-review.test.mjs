// scripts/codex-review.sh must FAIL CLOSED (docs/codex-review-setup.md): only a reviewer that
// exits 0 and ends with exactly one "VERDICT: PASS" passes. Drives the real script with a fake
// reviewer (tests/fixtures/fake-reviewer.mjs) and a temp log dir (REVIEW_LOG_DIR).
// All scratch files live in the gitignored tmp/review/ inside the repo (CLAUDE.md: no
// out-of-repo writes), the same place the script uses; it is removed when the file finishes.
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmdirSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { REPO } from './helpers.mjs';
import { PROFILE_ROOT, PLACEHOLDER } from '../scripts/personal-paths.mjs';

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

const TMP_ROOT = path.join(REPO, 'tmp', 'review');
const scratch = (prefix) => {
  mkdirSync(TMP_ROOT, { recursive: true });
  return mkdtempSync(path.join(TMP_ROOT, `test-${prefix}`));
};
after(() => {
  try { rmdirSync(TMP_ROOT); } catch { /* not empty: another test file is still using it */ }
});
const fwd = (p) => p.replace(/\\/g, '/');

// The log dir must be inside the repo the script runs in (the script refuses anything else),
// so a run in a throwaway repo keeps its logs under that repo's own tmp/.
function review({ args = ['--base', 'HEAD'], env = {}, repo = REPO } = {}) {
  let logDir;
  if (repo === REPO) logDir = scratch('log-');
  else {
    mkdirSync(path.join(repo, 'tmp'), { recursive: true });
    logDir = mkdtempSync(path.join(repo, 'tmp', 'log-'));
  }
  try {
    const r = spawnSync(BASH, ['scripts/codex-review.sh', ...args], {
      cwd: repo,
      encoding: 'utf8',
      env: {
        ...process.env,
        [PATH_KEY]: SYSTEM_PATH,
        REVIEW_CMD: 'node tests/fixtures/fake-reviewer.mjs',
        REVIEW_LOG_DIR: fwd(logDir),
        ...env,
      },
    });
    const logs = readdirSync(logDir);
    const log = logs.length ? readFileSync(path.join(logDir, logs[0]), 'utf8') : null;
    const lastLine = r.stdout.trim().split(/\r?\n/).pop();
    return { code: r.status, stdout: r.stdout, stderr: r.stderr, lastLine, log, logs };
  } finally {
    rmSync(logDir, { recursive: true, force: true });
  }
}

const MSG = 'Looks good.\n\nVERDICT: PASS\n';

test('clean PASS: exit 0, log = header + final message', () => {
  const r = review({ env: { FAKE_REVIEW: MSG } });
  assert.equal(r.code, 0, r.stderr);
  assert.equal(r.lastLine, 'VERDICT: PASS');
  assert.equal(r.logs.length, 1);
  assert.match(r.log, /^# Adversarial review — \d{8}-\d{6}\n/);
  assert.match(r.log, /- base: `HEAD`/);
  assert.match(r.log, /- reviewer: `node tests\/fixtures\/fake-reviewer\.mjs` \(exit 0\)/);
  assert.ok(r.log.endsWith(MSG), r.log);
});

test('FAIL with a numbered list: exit 1, VERDICT: FAIL', () => {
  const r = review({ env: { FAKE_REVIEW: 'Broken.\n\nVERDICT: FAIL\n1. thing\n2. other\n' } });
  assert.equal(r.code, 1);
  assert.equal(r.lastLine, 'VERDICT: FAIL');
});

const rejected = [
  ['reviewer exits non-zero after printing PASS', { FAKE_REVIEW: MSG, FAKE_EXIT: '7' }, /reviewer exited 7/],
  ['conflicting FAIL then PASS', { FAKE_REVIEW: 'VERDICT: FAIL\n1. x\nVERDICT: PASS\n' }, /exactly one VERDICT line, found 2/],
  ['"VERDICT: PASS with unresolved blockers"', { FAKE_REVIEW: 'VERDICT: PASS with unresolved blockers\n' }, /malformed verdict/],
  ['text after VERDICT: PASS', { FAKE_REVIEW: 'VERDICT: PASS\nbut also one blocker\n' }, /text after VERDICT: PASS/],
  ['no verdict at all', { FAKE_REVIEW: 'I reviewed it.\n' }, /found 0/],
  ['empty reply', { FAKE_REVIEW: '' }, /found 0/],
];
for (const [name, env, reason] of rejected) {
  test(`rejects: ${name}`, () => {
    const r = review({ env });
    assert.equal(r.code, 1, `expected FAIL for ${name}`);
    assert.match(r.lastLine, /^VERDICT: FAIL/);
    assert.match(r.stdout + r.stderr, reason);
  });
}

test('a crashed reviewer surfaces its stderr tail on the terminal, redacted, not in the log', () => {
  const err = `fatal: quota exceeded\nsee C:\\${PROFILE_ROOT}\\someone\\.codex\\log\n`;
  const r = review({ env: { FAKE_REVIEW: '', FAKE_EXIT: '1', FAKE_STDERR: err } });
  assert.equal(r.code, 1);
  assert.match(r.stderr, /reviewer stderr \(last 20 lines/);
  assert.match(r.stderr, /fatal: quota exceeded/);
  assert.ok(!r.stderr.includes('someone'), r.stderr);
  assert.ok(!r.log.includes('quota exceeded'), r.log);
});

test('untracked files with non-ASCII names reach the reviewer verbatim; empty files are not "binary"', () => {
  // git C-quotes non-ASCII names unless -z is used; the script must still read the real file.
  const tag = `${process.pid}-${Date.now()}`;
  const uni = `tests/ændring-øvelse-${tag}.md`;
  const empty = `tests/empty-${tag}.md`;
  const work = scratch('prompt-');
  const promptFile = path.join(work, 'prompt.txt');
  try {
    writeFileSync(path.join(REPO, uni), `unique-content-${tag}\n`);
    writeFileSync(path.join(REPO, empty), '');
    const r = review({ env: { FAKE_REVIEW: MSG, FAKE_PROMPT_FILE: fwd(promptFile) } });
    assert.equal(r.code, 0, r.stderr);
    // Headers are matched at line START: the captured diff may contain this very test file,
    // whose diff lines (prefixed "+") quote these header strings.
    const lines = readFileSync(promptFile, 'utf8').split(/\r?\n/);
    assert.ok(lines.includes(`=== NEW FILE: ${uni} ===`), 'non-ASCII file header missing');
    assert.ok(lines.includes(`+unique-content-${tag}`), 'non-ASCII file content missing');
    assert.ok(lines.includes(`=== NEW FILE (empty): ${empty} ===`), 'empty file mislabelled');
    const binary = lines.filter((l) => l.startsWith('=== NEW BINARY FILE (omitted): tests/'));
    assert.deepEqual(binary, [], 'a text file was reported as binary');
  } finally {
    rmSync(path.join(REPO, uni), { force: true });
    rmSync(path.join(REPO, empty), { force: true });
    rmSync(work, { recursive: true, force: true });
  }
});

test('invalid --base aborts before the reviewer runs and writes no log', () => {
  const marker = path.join(scratch('marker-'), 'ran');
  const r = review({ args: ['--base', 'no-such-ref-xyz'], env: { FAKE_REVIEW: MSG, FAKE_MARKER: fwd(marker) } });
  assert.equal(r.code, 1);
  assert.match(r.stdout, /VERDICT: FAIL .*not a valid commit/);
  assert.equal(existsSync(marker), false, 'reviewer must not run');
  assert.deepEqual(r.logs, []);
  rmSync(path.dirname(marker), { recursive: true, force: true });
});

test('unknown argument and bare --base are errors, not ignored', () => {
  for (const args of [['--bsae', 'main'], ['--base'], ['main']]) {
    const r = review({ args, env: { FAKE_REVIEW: MSG } });
    assert.equal(r.code, 1, `args ${args.join(' ')}`);
    assert.match(r.lastLine, /^VERDICT: FAIL/);
  }
});

test('final-message file wins over stdout: the transcript never reaches the log', () => {
  const r = review({
    env: { FAKE_MODE: 'file', FAKE_REVIEW: MSG, FAKE_NOISE: 'TRANSCRIPT: loaded skill X\nVERDICT: FAIL\n' },
  });
  assert.equal(r.code, 0, r.stderr);
  assert.ok(!r.log.includes('TRANSCRIPT'), r.log);
  assert.ok(r.log.endsWith(MSG));
});

test('user-profile paths in the reviewer reply are redacted in the saved log', () => {
  const leaked = `C:\\${PROFILE_ROOT}\\someone\\repo\\file.mjs`;
  const r = review({ env: { FAKE_REVIEW: `See ${leaked}:3.\n\nVERDICT: PASS\n` } });
  assert.equal(r.code, 0, r.stderr);
  assert.ok(!r.log.includes('someone'), r.log);
  assert.ok(r.log.includes(PLACEHOLDER));
});

// The Ralph loop (scripts/run-supervised.sh) never chooses a reviewer itself: it inherits
// REVIEW_CMD from the caller or falls back to the script default. That default must stay
// read-only `claude -p` with every mutating tool denied (CLAUDE.md "Never commit red").
test('loop reviewer: run-supervised.sh leaves the read-only claude -p default in place', () => {
  const script = readFileSync(path.join(REPO, 'scripts', 'codex-review.sh'), 'utf8');
  assert.match(script, /^DEFAULT_REVIEW_CMD='claude -p --disallowedTools "Write,Edit,NotebookEdit,Bash,Task"'$/m);
  assert.match(script, /^REVIEW_CMD="\$\{REVIEW_CMD:-\$DEFAULT_REVIEW_CMD\}"$/m);
  const loop = readFileSync(path.join(REPO, 'scripts', 'run-supervised.sh'), 'utf8');
  assert.doesNotMatch(loop, /^\s*(export\s+)?REVIEW_CMD=/m, 'run-supervised.sh must not set REVIEW_CMD');
  assert.match(loop, /bash scripts\/codex-review\.sh/);
});

// --- Scratch space stays inside the repo -----------------------------------------------------
test('scratch files go to the gitignored tmp/review/ and are removed on exit', () => {
  const sh = readFileSync(path.join(REPO, 'scripts', 'codex-review.sh'), 'utf8');
  assert.match(sh, /^tmpdir="\$\(mktemp -d "\$REVIEW_TMP_ROOT\/run\.XXXXXX"\)"/m);
  assert.doesNotMatch(sh, /mktemp -d\)|mktemp -d$|TMPDIR|\/tmp\//m, 'no OS temp directory');
  const ignored = spawnSync('git', ['check-ignore', '-q', 'tmp/review/run.x/stdout'], { cwd: REPO });
  assert.equal(ignored.status, 0, 'tmp/review/ must be gitignored');
  const runs = () => (existsSync(TMP_ROOT) ? readdirSync(TMP_ROOT).filter((d) => d.startsWith('run.')) : []);
  const before = runs();
  const r = review({ env: { FAKE_REVIEW: MSG } });
  assert.equal(r.code, 0, r.stderr);
  assert.deepEqual(runs(), before, 'the run directory must be removed on exit');
});

// --- File-mode reviewers: stdout is a transcript and never reaches the log -------------------
const TRANSCRIPT = 'TRANSCRIPT: loaded skill X\nexec ls\nVERDICT: PASS\n';
for (const [name, mode, exit] of [
  ['empty final-message file, exit 0', 'file', '0'],
  ['empty final-message file, exit 1', 'file', '1'],
  ['missing final-message file, exit 0', 'nofile', '0'],
  ['missing final-message file, exit 1', 'nofile', '1'],
]) {
  test(`file mode (REVIEW_OUTPUT=file), ${name}: FAIL, stdout not saved`, () => {
    const r = review({
      env: { REVIEW_OUTPUT: 'file', FAKE_MODE: mode, FAKE_REVIEW: '', FAKE_NOISE: TRANSCRIPT, FAKE_EXIT: exit },
    });
    assert.equal(r.code, 1);
    assert.match(r.lastLine, /^VERDICT: FAIL/);
    assert.match(r.stdout + r.stderr, /file-mode reviewer wrote no final message/);
    assert.ok(r.log, 'a header-only log is still written');
    assert.ok(!r.log.includes('TRANSCRIPT') && !r.log.includes('exec ls'), r.log);
    assert.match(r.log, /no final message: the reviewer wrote no final-message file/);
  });
}

test('stdout mode is unchanged: without REVIEW_OUTPUT=file, stdout is the final message', () => {
  const r = review({ env: { FAKE_REVIEW: MSG } });
  assert.equal(r.code, 0, r.stderr);
  assert.ok(r.log.endsWith(MSG));
});

// `codex exec` is file mode automatically. A `codex` shim on PATH stands in for the real CLI:
// it checks that the script wired --output-last-message, then runs the fake reviewer on that file.
function withCodexShim(fn) {
  const bin = scratch('bin-');
  const shim = path.join(bin, 'codex');
  writeFileSync(shim, [
    '#!/usr/bin/env bash',
    '[ "$1" = exec ] && [ "$2" = --output-last-message ] && [ -n "$3" ] || { echo "codex shim: bad args: $*" >&2; exit 64; }',
    'export REVIEW_LAST_MESSAGE_FILE="$3"',
    'exec node tests/fixtures/fake-reviewer.mjs',
    '',
  ].join('\n'));
  chmodSync(shim, 0o755);
  try {
    return fn({ REVIEW_CMD: 'codex exec --sandbox read-only -', [PATH_KEY]: `${bin}${path.delimiter}${SYSTEM_PATH}` });
  } finally {
    rmSync(bin, { recursive: true, force: true });
  }
}

test('codex exec: final message comes from --output-last-message, never stdout', () => {
  withCodexShim((env) => {
    const ok = review({ env: { ...env, FAKE_MODE: 'file', FAKE_REVIEW: MSG, FAKE_NOISE: TRANSCRIPT } });
    assert.equal(ok.code, 0, ok.stderr);
    assert.ok(!ok.log.includes('TRANSCRIPT'), ok.log);
    for (const exit of ['0', '1']) {
      const bad = review({ env: { ...env, FAKE_MODE: 'file', FAKE_REVIEW: '', FAKE_NOISE: TRANSCRIPT, FAKE_EXIT: exit } });
      assert.equal(bad.code, 1, `exit ${exit}`);
      assert.match(bad.stdout + bad.stderr, /file-mode reviewer wrote no final message/);
      assert.ok(!bad.log.includes('TRANSCRIPT'), bad.log);
    }
  });
});

// --- Oversized diffs: only over-threshold files are summarised -------------------------------
// Runs the script in a throwaway git repo (under tmp/review/) so the diff is fully controlled.
// Size is the only criterion: small deletions (a removed line, a small deleted file) stay
// visible to the reviewer (Codex review 20261123-131733).
test('only oversized file diffs become one-line summaries; small deletions stay visible', () => {
  const repo = scratch('repo-');
  const git = (...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid',
    '-c', 'core.autocrlf=false', ...a], { cwd: repo, encoding: 'utf8' });
  const work = scratch('summary-');
  const promptFile = path.join(work, 'prompt.txt');
  const small = scratch('repo-small-');
  const smallGit = (...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid',
    '-c', 'core.autocrlf=false', ...a], { cwd: small, encoding: 'utf8' });
  try {
    for (const f of ['scripts/codex-review.sh', 'scripts/personal-paths.mjs', 'tests/fixtures/fake-reviewer.mjs']) {
      mkdirSync(path.join(repo, path.dirname(f)), { recursive: true });
      writeFileSync(path.join(repo, f), readFileSync(path.join(REPO, f)));
    }
    writeFileSync(path.join(repo, '.gitignore'), 'tmp/\n');
    const lines =(n, tag) => Array.from({ length: n }, (_, i) => `${tag} line ${i}`).join('\n') + '\n';
    writeFileSync(path.join(repo, 'old-transcript.md'), lines(300, 'OLD-SECRET'));
    writeFileSync(path.join(repo, 'big.txt'), 'start\n');
    writeFileSync(path.join(repo, 'keep.txt'), 'a\n');
    writeFileSync(path.join(repo, 'ændring.txt'), 'x\n');
    writeFileSync(path.join(repo, 'guard.mjs'), 'check(a);\nVALIDATION_CHECK(b);\ncheck(c);\n');
    writeFileSync(path.join(repo, 'tiny-deleted.txt'), 'TINY-DELETED-CONTENT\n');
    git('init', '-q');
    git('add', '-A');
    git('commit', '-q', '-m', 'base');
    rmSync(path.join(repo, 'old-transcript.md'));
    rmSync(path.join(repo, 'tiny-deleted.txt'));
    writeFileSync(path.join(repo, 'guard.mjs'), 'check(a);\ncheck(c);\n'); // deletion-only, one line
    writeFileSync(path.join(repo, 'big.txt'), lines(500, 'BIG-BODY'));
    writeFileSync(path.join(repo, 'keep.txt'), 'b\n');
    writeFileSync(path.join(repo, 'ændring.txt'), 'y\n');

    const dumpFile = path.join(path.dirname(promptFile), 'patch-dump.txt');
    const r = review({ repo, env: { FAKE_REVIEW: MSG, FAKE_PROMPT_FILE: fwd(promptFile), FAKE_PATCH_DUMP: fwd(dumpFile), REVIEW_MAX_FILE_DIFF: '5000' } });
    assert.equal(r.code, 0, r.stderr);
    const prompt = readFileSync(promptFile, 'utf8');
    const promptLines = prompt.split(/\r?\n/);
    // Over the threshold: summarised, whether deletion-only (old-transcript) or not (big).
    assert.ok(promptLines.some((l) => /^=== SUMMARISED: old-transcript\.md \(\+0\/-300, diff \d+ chars > 5000\); full patch: tmp\/review\/summarised\/old-transcript\.md\.patch ===$/.test(l)),
      prompt.slice(-2000));
    assert.ok(promptLines.some((l) => /^=== SUMMARISED: big\.txt \(\+500\/-1, diff \d+ chars > 5000\); full patch: tmp\/review\/summarised\/big\.txt\.patch ===$/.test(l)),
      prompt.slice(-2000));
    assert.ok(!prompt.includes('OLD-SECRET') && !prompt.includes('BIG-BODY'), 'summarised hunks must not be sent');
    // ...but their full patches were readable at the named paths while the reviewer ran, including
    // the deleted file, which is gone from the working tree (Codex review 20261123-155504 #2).
    const dump = readFileSync(dumpFile, 'utf8');
    assert.ok(dump.includes('### tmp/review/summarised/old-transcript.md.patch'), dump.slice(0, 500));
    assert.ok(dump.includes('-OLD-SECRET line 299') && dump.includes('deleted file mode'), 'deleted content must be readable');
    assert.ok(dump.includes('+BIG-BODY line 499'), 'the large hunk must be readable');
    // ...and cleaned up after publishing.
    assert.ok(!existsSync(path.join(repo, 'tmp', 'review')), 'tmp/review must be removed on exit');
    // Under the threshold: sent in full, deletion-only included.
    assert.ok(promptLines.includes('-VALIDATION_CHECK(b);'), 'a small deletion-only hunk must stay visible');
    assert.ok(promptLines.includes('-TINY-DELETED-CONTENT'), 'a small deleted file must stay visible');
    assert.ok(!promptLines.some((l) => /SUMMARISED: (guard\.mjs|tiny-deleted\.txt)/.test(l)));
    assert.ok(promptLines.includes('+b') && promptLines.includes('-a'), 'small diffs are sent in full');
    assert.ok(promptLines.includes('+y'), 'non-ASCII path diffs are sent in full');
    assert.match(r.log,
      /^- summarised \(diff not sent\): big\.txt \(\+500\/-1, diff \d+ chars > 5000\); old-transcript\.md \(\+0\/-300, diff \d+ chars > 5000\)$/m);

    // "none" is checked in a fixture repo holding only a small change, never the real working
    // tree: a pending large diff there would fail this assertion although summarising is right
    // (Codex reviews 20261125-115139 and 20261125-184154).
    for (const f of ['scripts/codex-review.sh', 'scripts/personal-paths.mjs', 'tests/fixtures/fake-reviewer.mjs']) {
      mkdirSync(path.join(small, path.dirname(f)), { recursive: true });
      writeFileSync(path.join(small, f), readFileSync(path.join(REPO, f)));
    }
    writeFileSync(path.join(small, '.gitignore'), 'tmp/\n');
    writeFileSync(path.join(small, 'a.txt'), 'a\n');
    smallGit('init', '-q');
    smallGit('add', '-A');
    smallGit('commit', '-q', '-m', 'base');
    writeFileSync(path.join(small, 'a.txt'), 'b\n');
    const none = review({ repo: small, env: { FAKE_REVIEW: MSG } });
    assert.equal(none.code, 0, none.stderr);
    assert.match(none.log, /^- summarised \(diff not sent\): none$/m);
    const bad = review({ env: { FAKE_REVIEW: MSG, REVIEW_MAX_FILE_DIFF: 'lots' } });
    assert.equal(bad.code, 1);
    assert.match(bad.stdout, /REVIEW_MAX_FILE_DIFF must be a whole number/);
  } finally {
    rmSync(repo, { recursive: true, force: true });
    rmSync(small, { recursive: true, force: true });
    rmSync(work, { recursive: true, force: true });
  }
});

// --- REVIEW_LOG_DIR must stay inside the repo ---------------------------------------------------
test('REVIEW_LOG_DIR outside the repository is refused before anything is written', () => {
  const tag = `${process.pid}-${Date.now()}`;
  const absOutside = path.join(path.dirname(REPO), `bwq-escape-abs-${tag}`);
  const cases = [
    [fwd(absOutside), absOutside],
    [`../bwq-escape-rel-${tag}`, path.join(path.dirname(REPO), `bwq-escape-rel-${tag}`)],
    [`tmp/review/../../../bwq-escape-dots-${tag}`, path.join(path.dirname(REPO), `bwq-escape-dots-${tag}`)],
  ];
  for (const [dir, resolved] of cases) {
    const marker = path.join(scratch('marker-'), 'ran');
    try {
      const r = review({ env: { FAKE_REVIEW: MSG, FAKE_MARKER: fwd(marker), REVIEW_LOG_DIR: dir } });
      assert.equal(r.code, 1, dir);
      assert.match(r.stdout, /VERDICT: FAIL .*REVIEW_LOG_DIR must be a directory inside the repository/, dir);
      assert.equal(existsSync(resolved), false, `${dir}: nothing may be created outside the repo`);
      assert.equal(existsSync(marker), false, `${dir}: the reviewer must not run`);
    } finally {
      rmSync(path.dirname(marker), { recursive: true, force: true });
    }
  }
});

// --- Containment follows links and junctions (Codex review 20261125-171754 #3) ------------------
// node makes a junction on Windows (no admin needed) and a symlink elsewhere. The link itself is
// removed before anything recursive runs, so nothing behind it is touched.
const unlinkDir = (l) => {
  try { lstatSync(l); } catch { return; }
  try { unlinkSync(l); } catch { rmdirSync(l); }
};

test('REVIEW_LOG_DIR through an in-repo junction to outside the repo is refused', () => {
  const tag = `${process.pid}-${Date.now()}`;
  const work = scratch('loglink-');
  const link = path.join(work, 'out');
  const escaped = path.join(path.dirname(REPO), `bwq-escape-link-${tag}`);
  const marker = path.join(work, 'ran');
  symlinkSync(path.dirname(REPO), link, 'junction'); // the repo's parent: outside, already exists
  try {
    const r = review({ env: { FAKE_REVIEW: MSG, FAKE_MARKER: fwd(marker), REVIEW_LOG_DIR: fwd(path.join(link, `bwq-escape-link-${tag}`)) } });
    assert.equal(r.code, 1);
    assert.match(r.stdout, /VERDICT: FAIL .*REVIEW_LOG_DIR must be a directory inside the repository/);
    assert.equal(existsSync(escaped), false, 'nothing may be created outside the repo');
    assert.equal(existsSync(marker), false, 'the reviewer must not run');
  } finally {
    unlinkDir(link);
    rmSync(work, { recursive: true, force: true });
  }
});

test('a tmp/review that is a junction out of the repo is refused before scratch is written', () => {
  // A throwaway repo whose tmp/review links to a directory OUTSIDE that repo (a sibling scratch
  // dir, so the test itself never writes outside this repo).
  const repo = scratch('repo-');
  const target = scratch('tmptarget-');
  const git = (...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid',
    '-c', 'core.autocrlf=false', ...a], { cwd: repo, encoding: 'utf8' });
  const link = path.join(repo, 'tmp', 'review');
  try {
    for (const f of ['scripts/codex-review.sh', 'scripts/personal-paths.mjs', 'tests/fixtures/fake-reviewer.mjs']) {
      mkdirSync(path.join(repo, path.dirname(f)), { recursive: true });
      writeFileSync(path.join(repo, f), readFileSync(path.join(REPO, f)));
    }
    writeFileSync(path.join(repo, '.gitignore'), 'tmp/\n');
    writeFileSync(path.join(repo, 'a.txt'), 'a\n');
    git('init', '-q');
    git('add', '-A');
    git('commit', '-q', '-m', 'base');
    writeFileSync(path.join(repo, 'a.txt'), 'b\n');
    mkdirSync(path.join(repo, 'tmp'), { recursive: true });
    symlinkSync(target, link, 'junction');
    const r = review({ repo, env: { FAKE_REVIEW: MSG } });
    assert.equal(r.code, 1);
    assert.match(r.stdout, /VERDICT: FAIL .*tmp\/review must resolve inside the repository/);
    assert.deepEqual(readdirSync(target), [], 'no scratch output may land behind the junction');
  } finally {
    unlinkDir(link);
    rmSync(repo, { recursive: true, force: true });
    rmSync(target, { recursive: true, force: true });
  }
});

// --- Redact in tmp/review/ before publishing: failure injection ----------------------------------
// A `node` shim on PATH fails `node scripts/personal-paths.mjs <file>` when the file name
// contains $FAIL_REDACT_ON, and runs the real node for everything else (the fake reviewer, the
// log-dir check), so the production script needs no test hook.
const runDirs = () => (existsSync(TMP_ROOT) ? readdirSync(TMP_ROOT).filter((d) => d.startsWith('run.')) : []);
function withFailingRedactor(failOn, fn) {
  const bin = scratch('nodebin-');
  const shim = path.join(bin, 'node');
  writeFileSync(shim, [
    '#!/usr/bin/env bash',
    'if [ "$1" = scripts/personal-paths.mjs ]; then',
    '  for a in "${@:2}"; do case "$a" in *"$FAIL_REDACT_ON"*) exit 3 ;; esac; done',
    'fi',
    `exec "${fwd(process.execPath)}" "$@"`,
    '',
  ].join('\n'));
  chmodSync(shim, 0o755);
  try {
    return fn({ FAIL_REDACT_ON: failOn, [PATH_KEY]: `${bin}${path.delimiter}${SYSTEM_PATH}` });
  } finally {
    rmSync(bin, { recursive: true, force: true });
  }
}
const LEAK = `C:\\${PROFILE_ROOT}\\someone\\repo\\file.mjs`;

test('log redaction fails: nothing is published, scratch is deleted, FAIL', () => {
  withFailingRedactor('log.md', (env) => {
    const before = runDirs();
    const r = review({ env: { ...env, FAKE_REVIEW: `See ${LEAK}.\n\nVERDICT: PASS\n` } });
    assert.equal(r.code, 1);
    assert.match(r.lastLine, /^VERDICT: FAIL/);
    assert.match(r.stdout + r.stderr, /redaction failed; nothing published/);
    assert.deepEqual(r.logs, [], 'no log may reach the log dir');
    assert.ok(!(r.stdout + r.stderr).includes('someone'), 'the unredacted text is never printed');
    assert.deepEqual(runDirs(), before, 'the scratch dir (holding the unredacted draft) is deleted');
  });
});

test('stderr-tail redaction fails: the tail is not printed, scratch is deleted, FAIL', () => {
  withFailingRedactor('stderr-tail', (env) => {
    const before = runDirs();
    const err = `fatal: not logged in\nsee ${LEAK}\n`;
    const r = review({ env: { ...env, FAKE_REVIEW: '', FAKE_EXIT: '1', FAKE_STDERR: err } });
    assert.equal(r.code, 1);
    assert.match(r.stderr, /reviewer stderr not shown: personal-path redaction failed/);
    assert.ok(!r.stderr.includes('someone') && !r.stderr.includes('not logged in'), r.stderr);
    assert.ok(r.log && !r.log.includes('not logged in'), 'the log is published redacted, never with stderr');
    assert.deepEqual(runDirs(), before);
  });
});

// --- No final message: the stderr tail explains why ---------------------------------------------
for (const exit of ['0', '1']) {
  test(`file-mode reviewer with no final message (exit ${exit}): redacted stderr tail is printed`, () => {
    const err = `ERROR: usage limit reached, try again later\nsee ${LEAK}\n`;
    const r = review({
      env: { REVIEW_OUTPUT: 'file', FAKE_MODE: 'nofile', FAKE_NOISE: TRANSCRIPT, FAKE_EXIT: exit, FAKE_STDERR: err },
    });
    assert.equal(r.code, 1);
    assert.match(r.stderr, /reviewer stderr \(last 20 lines, profile paths redacted\)/);
    assert.match(r.stderr, /usage limit reached/);
    assert.ok(!r.stderr.includes('someone'), r.stderr);
    assert.ok(r.stderr.includes(PLACEHOLDER), 'the path is shown redacted');
    assert.ok(!(r.stdout + r.stderr).includes('TRANSCRIPT'), 'stdout is still never shown');
    assert.ok(!r.log.includes('usage limit'), 'stderr never goes into the log');
  });
}

// --- Summarised patches: tmp/review/summarised/ is a fixed path, so it doubles as a lock --------

test('an existing tmp/review/summarised/ stops the run before the reviewer runs, and is left alone', () => {
  const dir = path.join(REPO, 'tmp', 'review', 'summarised');
  assert.ok(!existsSync(dir), 'tmp/review/summarised must not exist before this test');
  mkdirSync(dir, { recursive: true });
  const sentinel = path.join(dir, 'other-run.patch');
  writeFileSync(sentinel, 'another run');
  const marker = path.join(scratch('marker-'), 'ran');
  try {
    const r = review({ env: { FAKE_REVIEW: MSG, FAKE_MARKER: fwd(marker) } });
    assert.equal(r.code, 1);
    assert.match(r.stdout + r.stderr, /summarised already exists/);
    assert.equal(existsSync(marker), false, 'reviewer must not run');
    assert.deepEqual(r.logs, []);
    assert.equal(readFileSync(sentinel, 'utf8'), 'another run', "another run's patches are never deleted");
  } finally {
    rmSync(dir, { recursive: true, force: true });
    rmSync(path.dirname(marker), { recursive: true, force: true });
  }
});
