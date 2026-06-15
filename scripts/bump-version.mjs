/* Patch-bump package.json version (X.Y.Z -> X.Y.Z+1).
   Single source of truth for the app version is package.json; build.mjs injects it
   into the artifact as window.BHQ_VERSION. Run between a passing build and a deploy
   (bump -> build -> deploy), so the rebuilt index.html carries the new version. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const PKG_PATH = path.join(ROOT, 'package.json');

const pkg = JSON.parse(fs.readFileSync(PKG_PATH, 'utf8'));
const parts = String(pkg.version || '0.0.0').split('.').map(n => parseInt(n, 10) || 0);
while (parts.length < 3) parts.push(0);
parts[2] += 1;
const next = parts.join('.');
pkg.version = next;
fs.writeFileSync(PKG_PATH, JSON.stringify(pkg, null, 2) + '\n', 'utf8');
console.log(`bump-version: ${next}`);
