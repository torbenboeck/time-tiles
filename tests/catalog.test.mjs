// T-003 catalog loader + validator tests. The catalog is the single source of
// historical truth (CLAUDE.md invariant), so the validator must reject every
// schema violation spec/03-content.md defines — each rule gets a bad fixture —
// and the loader must accept the real shipped catalog (289 events).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EVENTS_DIR } from './helpers.mjs';
import {
  CATEGORIES, PRECISIONS, KIDS_SUBS, KIDS_THEMES, LOCALES, TITLE_MAX,
  validateEvents, loadCatalog, cardImgPath
} from '../scripts/lib/catalog.mjs';
import { REPO } from './helpers.mjs';

// Minimal valid event; override fields per case. `null` override deletes the key
// via the explicit `omit` list because several rules are "field is required".
function ev(overrides = {}, omit = []) {
  const e = {
    id: 'world-001',
    category: 'world',
    year: -2560,
    precision: 'circa',
    title: { da: 'Pyramiden bygges', en: 'The pyramid is built', de: 'Die Pyramide wird erbaut' },
    scene: 'Workers hauling limestone blocks up a ramp at Giza',
    tags: ['ancient', 'construction'],
    sub: null,
    ...overrides
  };
  for (const k of omit) delete e[k];
  return e;
}

function errorsFor(events) {
  return validateEvents(events);
}

function assertRejected(events, pattern, label) {
  const errs = errorsFor(events);
  assert.ok(errs.length > 0, `${label}: expected validation errors, got none`);
  assert.ok(errs.some(e => pattern.test(e)),
    `${label}: no error matched ${pattern} in:\n${errs.join('\n')}`);
}

// --- pure validator: accepts ---------------------------------------------------

test('validateEvents accepts a minimal valid event', () => {
  assert.deepEqual(errorsFor([ev()]), []);
});

test('validateEvents accepts a valid kids deep-time event (mya)', () => {
  const kids = ev({
    id: 'kids-001', category: 'kids', year: -66000000, precision: 'mya',
    tags: ['deep-time'], sub: 'deep-time', theme: 'nature'
  });
  assert.deepEqual(errorsFor([kids]), []);
});

test('validateEvents accepts "deep-time" precision at billion-year scale (T-044)', () => {
  const bigBang = ev({ id: 'world-001', category: 'world', year: -13800000000, precision: 'deep-time' });
  assert.deepEqual(errorsFor([bigBang]), []);
});

// --- pure validator: per-field rejects ------------------------------------------

test('rejects non-object entries', () => {
  assertRejected([null], /not an object/i, 'null entry');
  assertRejected([42], /not an object/i, 'number entry');
  assertRejected([[ev()]], /not an object/i, 'array entry');
});

test('rejects unknown top-level fields (typo guard)', () => {
  assertRejected([ev({ tag: ['oops'] })], /unknown field "tag"/i, 'extra field');
});

test('rejects missing required fields', () => {
  for (const field of ['id', 'category', 'year', 'precision', 'title', 'scene', 'tags', 'sub']) {
    assertRejected([ev({}, [field])], new RegExp(`missing field "${field}"`, 'i'), `missing ${field}`);
  }
});

test('rejects unknown category', () => {
  assertRejected([ev({ id: 'pirates-001', category: 'pirates' })], /category/i, 'bad category');
});

test('rejects id not matching <category>-NNN', () => {
  assertRejected([ev({ id: 'science-001' })], /id/i, 'category prefix mismatch');
  assertRejected([ev({ id: 'world-1' })], /id/i, 'too few digits');
  assertRejected([ev({ id: 'world-0001' })], /id/i, 'too many digits');
  assertRejected([ev({ id: 'WORLD-001' })], /id/i, 'uppercase');
});

test('rejects bad years: zero (no year 0), non-integer, non-number', () => {
  assertRejected([ev({ year: 0 })], /year/i, 'year zero');
  assertRejected([ev({ year: 1969.5 })], /year/i, 'fractional year');
  assertRejected([ev({ year: '1969' })], /year/i, 'string year');
});

test('rejects unknown precision', () => {
  assertRejected([ev({ precision: 'approx' })], /precision/i, 'bad precision');
});

test('rejects "mya" precision on a non-deep-time year', () => {
  // spec/03: mya is for astronomically large negative years (deep time).
  assertRejected([ev({ precision: 'mya', year: -500 })], /mya/i, 'shallow mya');
});

test('rejects "deep-time" precision on a non-deep-time year (T-044)', () => {
  // Same deep-time floor as mya: a shallow year would render "0 ... years ago".
  assertRejected([ev({ precision: 'deep-time', year: -500 })], /deep-time/i, 'shallow deep-time');
});

test('rejects bad titles: missing locale, extra locale, empty, too long, non-object', () => {
  const t = ev().title;
  assertRejected([ev({ title: { da: t.da, en: t.en } })], /title/i, 'missing de');
  assertRejected([ev({ title: { ...t, fr: 'oui' } })], /title/i, 'extra locale');
  assertRejected([ev({ title: { ...t, en: '' } })], /title/i, 'empty title');
  assertRejected([ev({ title: { ...t, en: 'x'.repeat(TITLE_MAX + 1) } })], /44/, 'over 44 chars');
  assertRejected([ev({ title: 'just a string' })], /title/i, 'non-object title');
});

test('accepts a title of exactly TITLE_MAX chars', () => {
  const t = ev().title;
  assert.deepEqual(errorsFor([ev({ title: { ...t, en: 'x'.repeat(TITLE_MAX) } })]), []);
});

test('rejects bad scene: empty or non-string', () => {
  assertRejected([ev({ scene: '' })], /scene/i, 'empty scene');
  assertRejected([ev({ scene: 42 })], /scene/i, 'non-string scene');
});

test('rejects bad tags: non-array, non-lowercase, empty string, duplicates', () => {
  assertRejected([ev({ tags: 'ancient' })], /tags/i, 'non-array tags');
  assertRejected([ev({ tags: ['Ancient'] })], /tag/i, 'uppercase tag');
  assertRejected([ev({ tags: [''] })], /tag/i, 'empty tag');
  assertRejected([ev({ tags: ['war', 'war'] })], /tag/i, 'duplicate tag');
});

test('enforces kids-pool sub rules both ways', () => {
  // kids events need a valid sub; non-kids events must keep sub null
  // (sub drives kids chapter flavour only — spec/03).
  assertRejected([ev({ id: 'kids-001', category: 'kids', sub: null, theme: 'nature' })], /sub/i, 'kids null sub');
  assertRejected([ev({ id: 'kids-001', category: 'kids', sub: 'space', theme: 'nature' })], /sub/i, 'kids bad sub');
  assertRejected([ev({ sub: 'ancient' })], /sub/i, 'non-kids non-null sub');
});

test('enforces kids-pool theme rules both ways (T-050)', () => {
  // kids events need one of the 4 themes; non-kids events must not carry a theme.
  assertRejected([ev({ id: 'kids-001', category: 'kids', sub: 'deep-time' })], /theme/i, 'kids missing theme');
  assertRejected([ev({ id: 'kids-001', category: 'kids', sub: 'deep-time', theme: 'rumfart' })], /theme/i, 'kids bad theme');
  assertRejected([ev({ id: 'kids-001', category: 'kids', sub: 'deep-time', theme: null })], /theme/i, 'kids null theme');
  assertRejected([ev({ theme: 'nature' })], /theme/i, 'non-kids non-null theme');
  // an explicit null theme on a non-kids event is fine (mirrors sub).
  assert.deepEqual(errorsFor([ev({ theme: null })]), []);
});

test('rejects duplicate ids across the merged catalog', () => {
  assertRejected([ev(), ev()], /duplicate.*world-001/i, 'duplicate id');
});

// --- loader (IO): merge + file/category consistency -----------------------------

// Build a throwaway catalog dir for a single test. The fixture is removed once the
// test finishes — no temp dirs leak into the OS temp dir across a run (B-003 / T-040).
// `t.after` is only available on Node ≥18.8; under the project's Node-16 floor it is
// absent, so fall back to a single process-exit sweep of every dir we created.
const tmpDirsToClean = [];
process.on('exit', () => {
  for (const dir of tmpDirsToClean) fs.rmSync(dir, { recursive: true, force: true });
});
function tmpCatalogDir(t, files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bhq-catalog-'));
  if (typeof t?.after === 'function') t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  else tmpDirsToClean.push(dir);
  for (const [name, content] of Object.entries(files)) {
    fs.writeFileSync(path.join(dir, name),
      typeof content === 'string' ? content : JSON.stringify(content));
  }
  return dir;
}

test('loadCatalog merges files and indexes by id and category', (t) => {
  const dir = tmpCatalogDir(t, {
    'world.json': [ev()],
    'kids.json': [ev({ id: 'kids-001', category: 'kids', year: -66000000, precision: 'mya', tags: ['deep-time'], sub: 'deep-time', theme: 'nature' })]
  });
  const cat = loadCatalog(dir);
  assert.equal(cat.events.length, 2);
  assert.equal(cat.byId['world-001'].year, -2560);
  assert.deepEqual(cat.byCategory.kids.map(e => e.id), ['kids-001']);
});

test('loadCatalog rejects an event whose category does not match its file', (t) => {
  const dir = tmpCatalogDir(t, { 'kids.json': [ev()] });  // a world event inside kids.json
  assert.throws(() => loadCatalog(dir), /kids\.json/);
});

test('loadCatalog rejects a file that is not a top-level array', (t) => {
  const dir = tmpCatalogDir(t, { 'world.json': { events: [ev()] } });
  assert.throws(() => loadCatalog(dir), /array/i);
});

test('loadCatalog rejects invalid JSON with the filename in the error', (t) => {
  const dir = tmpCatalogDir(t, { 'world.json': '[{ this is not json' });
  assert.throws(() => loadCatalog(dir), /world\.json/);
});

test('loadCatalog rejects duplicate ids across files', (t) => {
  const world = ev();
  const science = ev({ category: 'science' });  // keeps id world-001 → prefix mismatch + dup
  const dir = tmpCatalogDir(t, { 'world.json': [world], 'science.json': [science] });
  assert.throws(() => loadCatalog(dir), /world-001/);
});

// --- the real shipped catalog ----------------------------------------------------

test('real catalog loads clean: 331 events, pool sizes per spec/03 + woman-led (T-043) + nature (T-045) + kids deep-time (T-046) + kids themes (T-050)', () => {
  const cat = loadCatalog(EVENTS_DIR);
  assert.equal(cat.events.length, 331, 'total catalog size');
  const expected = {
    world: 61, science: 50, art: 36,
    'national-da': 30, 'national-de': 31, 'national-en': 26, kids: 87, nature: 10
  };
  for (const [category, count] of Object.entries(expected)) {
    assert.equal(cat.byCategory[category]?.length, count, `pool size for ${category}`);
  }
});

test('real catalog: every event is reachable via byId', () => {
  const cat = loadCatalog(EVENTS_DIR);
  assert.equal(Object.keys(cat.byId).length, 331);
  for (const e of cat.events) assert.equal(cat.byId[e.id], e);
});

// --- exported constants stay in sync with spec/03 --------------------------------

test('schema constants match spec/03', () => {
  assert.deepEqual([...CATEGORIES].sort(), ['art', 'kids', 'national-da', 'national-de', 'national-en', 'nature', 'science', 'world']);
  assert.deepEqual([...PRECISIONS].sort(), ['century', 'circa', 'deep-time', 'decade', 'exact', 'mya'].sort());
  assert.deepEqual([...KIDS_SUBS].sort(), ['ancient', 'deep-time', 'exploration', 'machines', 'modern']);
  assert.deepEqual([...KIDS_THEMES].sort(), ['ancient', 'inventions', 'nature', 'space']);
  assert.deepEqual(LOCALES, ['da', 'en', 'de']);
  assert.equal(TITLE_MAX, 44);
});

// --- per-pool card art layout (T-051 / D10) --------------------------------------

test('cardImgPath: Standard deck under standard/, Kids deck under kids/<theme>/ (512px WebP, T-094)', () => {
  assert.equal(
    cardImgPath({ id: 'world-001', category: 'world' }),
    'assets/cards/standard/world-001.webp');
  assert.equal(
    cardImgPath({ id: 'nature-003', category: 'nature' }),
    'assets/cards/standard/nature-003.webp', 'the deep-time nature CATEGORY is Standard, not kids');
  assert.equal(
    cardImgPath({ id: 'kids-050', category: 'kids', theme: 'space' }),
    'assets/cards/kids/space/kids-050.webp');
});

test('real catalog: every card path is per-pool, unique, and present on disk (T-051)', () => {
  const cat = loadCatalog(EVENTS_DIR);
  const seen = new Set();
  for (const e of cat.events) {
    const rel = cardImgPath(e);
    // Kids -> kids/<one of the 4 themes>/; everything else -> standard/.
    const expected = e.category === 'kids'
      ? new RegExp(`^assets/cards/kids/(${KIDS_THEMES.join('|')})/${e.id}\\.webp$`)
      : new RegExp(`^assets/cards/standard/${e.id}\\.webp$`);
    assert.match(rel, expected, `path shape for ${e.id}`);
    assert.ok(!seen.has(rel), `no two cards share a path (${rel})`);
    seen.add(rel);
    assert.ok(fs.existsSync(path.join(REPO, rel)), `card file exists on disk: ${rel}`);
  }
  assert.equal(seen.size, 331);
});
