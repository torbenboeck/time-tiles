// T-001 harness smoke test — proves `node --test tests/` discovers and runs tests.
// Also pins the toolchain contract: the dev-deps the build/e2e pipeline relies on
// must be declared, so a broken package.json fails here instead of at build time.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

test('test harness runs', () => {
  assert.equal(1 + 1, 2);
});

test('package.json declares the build/e2e toolchain', () => {
  const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
  for (const dep of ['terser', 'javascript-obfuscator', 'playwright-core']) {
    assert.ok(pkg.devDependencies?.[dep], `missing devDependency: ${dep}`);
  }
});
