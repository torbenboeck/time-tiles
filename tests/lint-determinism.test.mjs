// T-031 self-test: prove the engine determinism ban actually fires. Without this,
// a typo in a no-restricted-syntax selector (eslint.config.mjs) would silently
// disable the project's headline invariant with no failing test. We drive the real
// eslint.config.mjs via FlatESLint and lint synthetic engine snippets through the
// engine-region file path so the engine-specific config block applies.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { REPO } from './helpers.mjs';

const { default: { FlatESLint } } = await import('eslint/use-at-your-own-risk');

const eslint = new FlatESLint({
  cwd: REPO,
  overrideConfigFile: path.join(REPO, 'eslint.config.mjs')
});
// Must match the engine-region glob in eslint.config.mjs so the determinism rules
// apply (lintText never touches disk; only the path string drives config matching).
const ENGINE_FILE = path.join(REPO, 'eslint-tmp', 'engine.generated.mjs');

async function banHits(code) {
  const [result] = await eslint.lintText(code, { filePath: ENGINE_FILE });
  return result.messages.filter((m) => m.ruleId === 'no-restricted-syntax');
}

test('determinism ban fires on every nondeterminism token in the engine region', async () => {
  const cases = {
    'Math.random': 'const x = Math.random();',
    'new Date': 'const x = new Date();',
    'Date() call': 'const x = Date();',
    'Date.now': 'const x = Date.now();',
    'Date.parse': 'const x = Date.parse("2020");',
    'performance.now': 'const x = performance.now();'
  };
  for (const [label, code] of Object.entries(cases)) {
    const hits = await banHits(code);
    assert.ok(hits.length >= 1, `expected the determinism ban to fire for ${label}`);
  }
});

test('determinism ban stays silent on deterministic engine code', async () => {
  // The seeded RNG legitimately uses Math.imul/Math.floor — these must NOT trip.
  const code = 'function f(seed) { let s = seed >>> 0; s = Math.imul(s, 3432918353); return Math.floor(s / 2); }';
  const hits = await banHits(code);
  assert.equal(hits.length, 0, 'Math.imul/Math.floor must be allowed: ' + JSON.stringify(hits));
});
