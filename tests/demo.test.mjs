// T-095 demo gate: the referrer→unlock decision that separates the paid
// Android build (a Trusted Web Activity, whose launch sets document.referrer to
// android-app://<package>) from the public web DEMO. Pure + DOM-free, so it is
// unit-testable here; the UI just reads document.referrer and persists the flag.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extractEngine } from './helpers.mjs';

const { unlockFromReferrer, TWA_REFERRER_PREFIX } = extractEngine();

test('the TWA package prefix is the paid app id', () => {
  assert.equal(TWA_REFERRER_PREFIX, 'android-app://dk.tbjensen.timetiles');
});

test('the TWA referrer unlocks the full game', () => {
  // Chrome sets the bare package as the referrer for a TWA launch...
  assert.equal(unlockFromReferrer('android-app://dk.tbjensen.timetiles'), true);
  // ...and may append a path segment (signing info) — still our app.
  assert.equal(unlockFromReferrer('android-app://dk.tbjensen.timetiles/'), true);
  assert.equal(unlockFromReferrer('android-app://dk.tbjensen.timetiles/sha256-abc'), true);
});

test('a plain browser launch stays a demo', () => {
  // A top-level browser navigation has an empty referrer.
  assert.equal(unlockFromReferrer(''), false);
  assert.equal(unlockFromReferrer('https://time-tiles.example.com/'), false);
  assert.equal(unlockFromReferrer('android-app://com.android.chrome'), false);
});

test('a different package that merely shares the prefix never unlocks', () => {
  // A boundary check: dk.tbjensen.timetilesX must NOT be treated as our app.
  assert.equal(unlockFromReferrer('android-app://dk.tbjensen.timetilesdemo'), false);
  assert.equal(unlockFromReferrer('android-app://dk.tbjensen.timetiles2'), false);
});

test('non-string referrers are safely rejected', () => {
  assert.equal(unlockFromReferrer(null), false);
  assert.equal(unlockFromReferrer(undefined), false);
  assert.equal(unlockFromReferrer(42), false);
  assert.equal(unlockFromReferrer({}), false);
});
