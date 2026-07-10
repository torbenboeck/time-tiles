// T-057: Cloudflare Pages `_headers` — the PWA correctness rules must be present and
// the deploy snapshot must carry the file. We can't assert live Cloudflare serving from
// Node, so we guard the two things that would silently regress: the header rules themselves
// (a hand-edit dropping sw.js no-cache would let a stale service worker pin the old shell)
// and deploy.mjs shipping the file (DEC-104).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { REPO } from './helpers.mjs';

// Parse a Cloudflare `_headers` file into { path: { headerName: value } }. Path lines start
// in column 0; header lines are indented `Name: value`. Comments (`#`) and blanks are ignored.
function parseHeaders(text) {
  const rules = {};
  let current = null;
  for (const raw of text.split(/\r?\n/)) {
    if (!raw.trim() || raw.trim().startsWith('#')) continue;
    if (/^\S/.test(raw)) {
      current = raw.trim();
      rules[current] = {};
    } else if (current) {
      const m = raw.trim().match(/^([^:]+):\s*(.+)$/);
      if (m) rules[current][m[1].trim().toLowerCase()] = m[2].trim();
    }
  }
  return rules;
}

test('_headers ships the two PWA correctness rules (T-057)', () => {
  const p = path.join(REPO, '_headers');
  assert.ok(fs.existsSync(p), '_headers exists at the repo root (Cloudflare Pages output dir)');
  const rules = parseHeaders(fs.readFileSync(p, 'utf8'));

  // The service worker must never be HTTP-cached, or a new deploy's version-stamped cache
  // (tt-<version>) never activates. no-cache = always revalidate before use.
  assert.ok(rules['/sw.js'], '_headers has a /sw.js rule');
  assert.match(rules['/sw.js']['cache-control'] || '', /no-cache/,
    'sw.js is served no-cache so SW updates activate');

  // The manifest must be served as a manifest for reliable installability.
  assert.ok(rules['/manifest.webmanifest'], '_headers has a /manifest.webmanifest rule');
  assert.match(rules['/manifest.webmanifest']['content-type'] || '', /application\/manifest\+json/,
    'manifest served with the correct MIME type');
});

test('deploy.mjs carries _headers into the version snapshot (T-057)', () => {
  const deploy = fs.readFileSync(path.join(REPO, 'scripts', 'deploy.mjs'), 'utf8');
  const m = deploy.match(/const FILES = (\[[^\]]*\]);/s);
  assert.ok(m, 'deploy.mjs exposes a FILES list');
  assert.match(m[1], /'_headers'/, "deploy FILES includes '_headers'");
});
