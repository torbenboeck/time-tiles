// T-008 dict loader tests (scripts/lib/dicts.mjs). The full localisation pass —
// identical-key-set sync across the three locales, year-formatting coverage —
// is T-017; here we pin the parser contract the build-time inliner relies on.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { REPO, extractEngine } from './helpers.mjs';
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

test('loadDicts loads all three real dicts with the strings T-008 renders', () => {
  const dicts = loadDicts(REPO);
  assert.deepEqual(Object.keys(dicts).sort(), Object.keys(DICT_FILES).sort());
  for (const locale of Object.keys(DICT_FILES)) {
    for (const key of ['app.title', 'game.moves', 'game.level', 'chapter.label', 'win.title',
      'tutorial.1.title', 'tutorial.1.body', 'tutorial.2.title', 'tutorial.2.body',
      'tutorial.3.title', 'tutorial.3.body', 'tutorial.continue']) {
      assert.ok(dicts[locale][key], `${locale} has ${key}`);
    }
  }
});

// --- formatYear (engine; minimal T-008 coverage, full matrix in T-017) ---------

test('formatYear renders BC, circa and mya per spec/03 in all locales', () => {
  const { formatYear } = extractEngine();
  assert.equal(formatYear(-44, 'exact', 'da'), '44 f.Kr.');
  assert.equal(formatYear(-44, 'exact', 'en'), '44 BC');
  assert.equal(formatYear(-44, 'exact', 'de'), '44 v. Chr.');
  assert.equal(formatYear(-2560, 'circa', 'da'), 'ca. 2560 f.Kr.');
  assert.equal(formatYear(-2560, 'circa', 'en'), 'c. 2560 BC');
  assert.equal(formatYear(1969, 'exact', 'en'), '1969');
  assert.equal(formatYear(-66000000, 'mya', 'da'), 'ca. 66 mio. år siden');
  assert.equal(formatYear(-66000000, 'mya', 'en'), 'c. 66 million years ago');
  assert.equal(formatYear(-66000000, 'mya', 'de'), 'vor ca. 66 Mio. Jahren');
  assert.throws(() => formatYear(1969, 'exact', 'fr'), /unsupported locale/);
});
