// T-050 — kids standalone game: the kids pool is grouped into 4 playable themes
// (work-order D8). These tests pin the theme data contract so the future
// theme-selection wiring (B-012) has a sound, board-fillable foundation:
//   * every kids event carries exactly one of the 4 themes; nothing else does;
//   * each theme has enough DISTINCT years to fill the largest kids board
//     (4×4 cap = 15 tiles, spec/05), so a seeded board is always buildable and
//     solvable from a single theme;
//   * kids-pool isolation still holds inside every theme.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EVENTS_DIR } from './helpers.mjs';
import { loadCatalog, KIDS_THEMES } from '../scripts/lib/catalog.mjs';

const cat = loadCatalog(EVENTS_DIR);
const kids = cat.byCategory.kids;

// Largest kids board is 4×4 (spec/02 kids cap) → 15 tiles → 15 distinct years.
const MAX_KIDS_TILES = 4 * 4 - 1;

function byTheme() {
  const m = new Map(KIDS_THEMES.map((t) => [t, []]));
  for (const e of kids) m.get(e.theme).push(e);
  return m;
}

test('every kids event carries exactly one of the 4 themes', () => {
  for (const e of kids) {
    assert.ok(KIDS_THEMES.includes(e.theme), `${e.id} has invalid theme ${JSON.stringify(e.theme)}`);
  }
});

test('no non-kids event carries a theme', () => {
  for (const e of cat.events) {
    if (e.category === 'kids') continue;
    assert.ok(!('theme' in e) || e.theme === null, `${e.id} (${e.category}) must not carry a theme`);
  }
});

test('all 4 themes are populated with the expected distribution', () => {
  const m = byTheme();
  // Locked counts: redistribution of kids-001..045 + the 42 new themed events.
  assert.deepEqual(
    Object.fromEntries([...m].map(([t, evs]) => [t, evs.length])),
    { nature: 21, inventions: 24, ancient: 25, space: 17 }
  );
});

test('each theme can fill the largest kids board (>=15 distinct years)', () => {
  for (const [theme, evs] of byTheme()) {
    const distinct = new Set(evs.map((e) => e.year)).size;
    assert.ok(distinct >= MAX_KIDS_TILES,
      `theme "${theme}" has only ${distinct} distinct years; a 4×4 board needs ${MAX_KIDS_TILES}`);
  }
});

test('kids-pool isolation holds inside every theme', () => {
  for (const e of kids) {
    assert.match(e.id, /^kids-/, `${e.id} themed but not a kids-pool card`);
    assert.equal(e.category, 'kids');
  }
});

// Two space milestones legitimately share a year (Sputnik & Laika, 1957; the
// Pluto flyby & the first self-landing rocket, 2015). The catalog tolerates
// same-year cards in a pool (spec/03 sampling rule 1 drop-and-resamples so every
// actual board is still strictly distinct); we only require enough DISTINCT
// years to fill a board, which the test above guarantees. This test documents
// the coincidence so a future edit doesn't "fix" it by falsifying a date.
test('space theme: the only same-year cards are the documented real coincidences', () => {
  const space = byTheme().get('space');
  const years = space.map((e) => e.year);
  const dupYears = [...new Set(years.filter((y, i) => years.indexOf(y) !== i))].sort((a, b) => a - b);
  assert.deepEqual(dupYears, [1957, 2015]);
});
