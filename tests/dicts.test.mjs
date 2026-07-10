// T-017 localisation pass: dict parser contract (T-008), the cross-locale
// sync invariants (identical key sets, identical placeholder tokens, every
// key the UI references exists), and the full per-locale year-formatting
// matrix per spec/03 §Year display rules.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { REPO, SRC_PATH, extractEngine } from './helpers.mjs';
import { parseDict, loadDicts, DICT_FILES } from '../scripts/lib/dicts.mjs';

const SAMPLE = `# Dictionary — test

## Meta

| Key | Value |
|---|---|
| locale | en-US |
| nativeName | English |

## UI Strings

| Key | Value |
|---|---|
| app.title | Bunny's History Quest |
| game.moves | Moves |

## Notes

| Key | Value |
|---|---|
| ignored | not a dict section |
`;

test('parseDict reads Meta and UI Strings tables, ignores other sections', () => {
  const d = parseDict(SAMPLE);
  assert.equal(d.meta.locale, 'en-US');
  assert.deepEqual(d.strings, { 'app.title': "Bunny's History Quest", 'game.moves': 'Moves' });
});

test('parseDict throws on duplicate keys', () => {
  const dup = SAMPLE.replace('| game.moves | Moves |', '| game.moves | Moves |\n| game.moves | Zoinks |');
  assert.throws(() => parseDict(dup), /duplicate key "game.moves"/);
});

// --- Cross-locale sync (T-017; CLAUDE.md: the three dicts stay structurally
// identical) ---------------------------------------------------------------

const DICTS = loadDicts(REPO);
const LOCALES = Object.keys(DICT_FILES);

test('all three locales expose the identical key set', () => {
  assert.deepEqual(LOCALES.sort(), Object.keys(DICTS).sort());
  const [ref, ...rest] = LOCALES;
  const refKeys = Object.keys(DICTS[ref]).sort();
  for (const locale of rest) {
    assert.deepEqual(Object.keys(DICTS[locale]).sort(), refKeys,
      `${locale} key set differs from ${ref}`);
  }
});

test('no dict value is empty', () => {
  for (const locale of LOCALES) {
    for (const [key, value] of Object.entries(DICTS[locale])) {
      assert.ok(value.trim().length > 0, `${locale} ${key} is empty`);
    }
  }
});

// {token} placeholders are part of a key's contract with fmt(): a locale that
// drops or renames one silently ships a broken interpolation.
test('placeholder tokens match across locales for every key', () => {
  const tokens = (s) => (s.match(/\{[a-zA-Z]+\}/g) || []).sort();
  const [ref, ...rest] = LOCALES;
  for (const key of Object.keys(DICTS[ref])) {
    const want = tokens(DICTS[ref][key]);
    for (const locale of rest) {
      assert.deepEqual(tokens(DICTS[locale][key]), want,
        `${locale} ${key} placeholders differ from ${ref}`);
    }
  }
});

// Every key the page references resolves in every locale — t() falls back to
// echoing the raw key, so a miss ships as visible debug text, never an error.
test('every t()/fmt() key referenced in the source exists in all locales', () => {
  const src = fs.readFileSync(SRC_PATH, 'utf8');
  // Boundary keeps createElement('button')/closest('button.tile')/storeGet(...)
  // out; only bare t('...')/fmt('...') calls count.
  const re = /(?<![A-Za-z0-9_$])(?:t|fmt)\('([^']+)'/g;
  const literals = new Set();
  const prefixes = new Set();
  for (let m; (m = re.exec(src));) {
    (m[1].endsWith('.') ? prefixes : literals).add(m[1]);
  }
  assert.ok(literals.size >= 40, `suspiciously few keys extracted (${literals.size}) — regex drift?`);
  for (const locale of LOCALES) {
    for (const key of literals) {
      assert.ok(key in DICTS[locale], `${locale} missing literal key "${key}"`);
    }
    for (const prefix of prefixes) {
      assert.ok(Object.keys(DICTS[locale]).some((k) => k.startsWith(prefix)),
        `${locale} has no key under dynamic prefix "${prefix}"`);
    }
  }
});

// Dynamic-key families composed at runtime ('chapter.' + n etc.) — asserted
// exhaustively since the prefix check above only proves non-emptiness.
test('dynamic key families are complete in all locales', () => {
  const families = [];
  // Chapters are keyed by a stable id (chapter.<id>), one per pool, since
  // T-072/DEC-097 reshaped the campaign into an explicit chapter list.
  for (const id of ['dawn', 'world', 'science', 'art', 'national', 'finale']) {
    families.push(`chapter.${id}`);
  }
  for (const c of ['nature', 'world', 'science', 'art', 'national', 'kids', 'mixed']) families.push(`category.${c}`);
  for (const d of ['easy', 'medium', 'hard']) families.push(`difficulty.${d}`);
  for (let n = 1; n <= 3; n++) families.push(`tutorial.${n}.title`, `tutorial.${n}.body`);
  // daily.streak is chosen at runtime by fmtN (T-035): base = "other"/plural,
  // .one = singular for n===1. Both are dynamic, so the static t()/fmt() key
  // scan above can't see them — assert the pair exists in every locale.
  families.push('daily.streak', 'daily.streak.one');
  for (const locale of LOCALES) {
    for (const key of families) {
      assert.ok(key in DICTS[locale], `${locale} missing family key "${key}"`);
    }
  }
});

// T-035 / B-003: the streak counter must read grammatically at n=1. fmtN picks
// `daily.streak.one` (singular) for n===1 and the base (plural) otherwise; this
// mirrors that selector against the real dicts so a regression in either the
// singular wording or the {n} token is caught at unit level.
test('daily.streak renders grammatically for n=1 and n>1 in all locales', () => {
  const pick = (strings, key, n) =>
    (n === 1 && (key + '.one') in strings ? strings[key + '.one'] : strings[key])
      .replace('{n}', String(n));
  const expected = {
    'en-US': { 1: 'Streak: 1 day', 2: 'Streak: 2 days' },
    'da-DK': { 1: 'Stime: 1 dag', 2: 'Stime: 2 dage' },
    'de-DE': { 1: 'Serie: 1 Tag', 2: 'Serie: 2 Tage' },
  };
  for (const locale of LOCALES) {
    for (const n of [1, 2]) {
      assert.equal(pick(DICTS[locale], 'daily.streak', n), expected[locale][n],
        `${locale} streak at n=${n}`);
    }
  }
});

// The engine owns year localisation (spec/03 assigns it there; DEC-054) — the
// dicts must not grow a second, drifting copy.
test('dicts carry no year.* keys', () => {
  for (const locale of LOCALES) {
    const stray = Object.keys(DICTS[locale]).filter((k) => k.startsWith('year.'));
    assert.deepEqual(stray, [], `${locale} has engine-owned year keys: ${stray}`);
  }
});

// --- formatYear: full T-017 matrix per spec/03 §Year display rules ----------

const { formatYear } = extractEngine();

// Each row: [year, precision, da, en, de].
const YEAR_MATRIX = [
  // exact AD / BC
  [1969, 'exact', '1969', '1969', '1969'],
  [-44, 'exact', '44 f.Kr.', '44 BC', '44 v. Chr.'],
  // circa AD / BC
  [1320, 'circa', 'ca. 1320', 'c. 1320', 'ca. 1320'],
  [-2560, 'circa', 'ca. 2560 f.Kr.', 'c. 2560 BC', 'ca. 2560 v. Chr.'],
  // century AD — spec/03 example: "1100-tallet" / "12th century" / "12. Jahrhundert"
  [1150, 'century', '1100-tallet', '12th century', '12. Jahrhundert'],
  [1101, 'century', '1100-tallet', '12th century', '12. Jahrhundert'],
  // boundary year 1200 belongs to the 12th century; all locales must agree
  [1200, 'century', '1100-tallet', '12th century', '12. Jahrhundert'],
  [150, 'century', '100-tallet', '2nd century', '2. Jahrhundert'],
  [250, 'century', '200-tallet', '3rd century', '3. Jahrhundert'],
  [1050, 'century', '1000-tallet', '11th century', '11. Jahrhundert'],
  [1250, 'century', '1200-tallet', '13th century', '13. Jahrhundert'],
  [2001, 'century', '2000-tallet', '21st century', '21. Jahrhundert'],
  [2150, 'century', '2100-tallet', '22nd century', '22. Jahrhundert'],
  // 1st century has no Danish -tallet form — falls back to "1. århundrede"
  [50, 'century', '1. århundrede', '1st century', '1. Jahrhundert'],
  // century BC
  [-450, 'century', '400-tallet f.Kr.', '5th century BC', '5. Jahrhundert v. Chr.'],
  [-50, 'century', '1. århundrede f.Kr.', '1st century BC', '1. Jahrhundert v. Chr.'],
  // decade AD (DEC-054 pins the forms; catalog has no decade entries yet)
  [1969, 'decade', "1960'erne", '1960s', '1960er-Jahre'],
  [1840, 'decade', "1840'erne", '1840s', '1840er-Jahre'],
  // decade BC renders circa-style (DEC-054: no idiomatic BC-decade form)
  [-250, 'decade', 'ca. 250 f.Kr.', 'c. 250 BC', 'ca. 250 v. Chr.'],
  // mya — spec/03 example phrasing, rounding to whole millions
  [-66000000, 'mya', 'ca. 66 mio. år siden', 'c. 66 million years ago', 'vor ca. 66 Mio. Jahren'],
  [-1700000, 'mya', 'ca. 2 mio. år siden', 'c. 2 million years ago', 'vor ca. 2 Mio. Jahren'],
  // deep-time (T-044) — billions keep one decimal; locale decimal comma in da/de
  [-13800000000, 'deep-time', 'ca. 13,8 mia. år siden', 'c. 13.8 billion years ago', 'vor ca. 13,8 Mrd. Jahren'],
  [-13400000000, 'deep-time', 'ca. 13,4 mia. år siden', 'c. 13.4 billion years ago', 'vor ca. 13,4 Mrd. Jahren'],
  [-4600000000, 'deep-time', 'ca. 4,6 mia. år siden', 'c. 4.6 billion years ago', 'vor ca. 4,6 Mrd. Jahren'],
  [-3700000000, 'deep-time', 'ca. 3,7 mia. år siden', 'c. 3.7 billion years ago', 'vor ca. 3,7 Mrd. Jahren'],
  [-2400000000, 'deep-time', 'ca. 2,4 mia. år siden', 'c. 2.4 billion years ago', 'vor ca. 2,4 Mrd. Jahren'],
  // exactly one billion drops the trailing ".0"
  [-1000000000, 'deep-time', 'ca. 1 mia. år siden', 'c. 1 billion years ago', 'vor ca. 1 Mrd. Jahren'],
  // deep-time millions — whole values stay clean; sub-billion stays in the million unit
  [-540000000, 'deep-time', 'ca. 540 mio. år siden', 'c. 540 million years ago', 'vor ca. 540 Mio. Jahren'],
  [-130000000, 'deep-time', 'ca. 130 mio. år siden', 'c. 130 million years ago', 'vor ca. 130 Mio. Jahren'],
  [-900000000, 'deep-time', 'ca. 900 mio. år siden', 'c. 900 million years ago', 'vor ca. 900 Mio. Jahren'],
  // deep-time millions keep one decimal (unlike whole-million `mya`)
  [-1700000, 'deep-time', 'ca. 1,7 mio. år siden', 'c. 1.7 million years ago', 'vor ca. 1,7 Mio. Jahren'],
];

['da', 'en', 'de'].forEach((locale, i) => {
  test(`formatYear matrix — ${locale}`, () => {
    for (const [year, precision, ...expected] of YEAR_MATRIX) {
      assert.equal(formatYear(year, precision, locale), expected[i],
        `formatYear(${year}, ${precision}, ${locale})`);
    }
  });
});

test('formatYear rejects unsupported locales', () => {
  assert.throws(() => formatYear(1969, 'exact', 'fr'), /unsupported locale/);
});
