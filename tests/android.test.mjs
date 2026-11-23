// The Android TWA wrapper lives in android/ (recreated 2026-11-18 after the external Bubblewrap
// project was lost; DEC-127). These checks pin the Play-listing invariants that are expensive to
// get wrong — a wrong packageId or a reused versionCode is rejected by Play, a localised label
// diverges from the store listing, a targetSdk < 36 blocks updates — plus the T-098 rule that the
// wrapper is a plain wrapper of the full game, that no signing material is ever tracked, and that
// no tracked file leaks a user-profile path. Mirrors ../bunnys-word-quest/tests/android.test.mjs.
import { test } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { REPO } from './helpers.mjs';
import {
  parseProperties, keystorePropertiesProblems, javaDataModel, javaCandidates, UPDATE_ARGS, BUBBLEWRAP_CLI,
} from '../scripts/android-build.mjs';
import {
  PROFILE_ROOT, HOME_ROOT, PLACEHOLDER, findPersonalPath, redactPersonalPaths,
} from '../scripts/personal-paths.mjs';

const ANDROID = path.join(REPO, 'android');
const twa = JSON.parse(fs.readFileSync(path.join(ANDROID, 'twa-manifest.json'), 'utf8'));
const gradle = fs.readFileSync(path.join(ANDROID, 'app', 'build.gradle'), 'utf8');
const webManifest = JSON.parse(fs.readFileSync(path.join(REPO, 'manifest.webmanifest'), 'utf8'));
const assetLinks = JSON.parse(fs.readFileSync(path.join(REPO, '.well-known', 'assetlinks.json'), 'utf8'));
const APP_NAME = 'Time Tiles';

test('twa-manifest: package matches the Play listing and assetlinks', () => {
  assert.strictEqual(twa.packageId, 'dk.tbjensen.timetiles');
  assert.strictEqual(twa.packageId, assetLinks[0].target.package_name);
  assert.strictEqual(twa.host, 'time-tiles.tbjensen.dk');
});

test('assetlinks: current upload key + Play App Signing, old upload key gone', () => {
  assert.strictEqual(assetLinks.length, 1);
  const fps = assetLinks[0].target.sha256_cert_fingerprints;
  for (const fp of fps) assert.match(fp, /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/, `malformed fingerprint ${fp}`);
  assert.deepStrictEqual(fps, [
    // upload key time-tiles-upload.jks (DEC-127): sideloaded builds
    '41:14:92:41:B8:CB:17:4D:75:3D:32:C5:A9:52:42:F0:3F:E4:46:3D:44:11:2A:B6:B5:FF:AE:2D:A4:47:A2:19',
    // Play App Signing: every store install
    '3E:42:C6:17:4C:52:25:87:EB:71:D0:D5:D3:29:A7:AC:23:D5:73:B0:A9:3A:7D:D8:D8:9C:95:5E:F4:1D:A1:FD',
  ]);
  assert.ok(!fps.some((fp) => fp.startsWith('D8:27:9B:08')), 'old upload key of the lost wrapper is retired');
});

test('twa-manifest: one name everywhere (name === launcherName === store listing)', () => {
  assert.strictEqual(twa.name, APP_NAME);
  assert.strictEqual(twa.launcherName, APP_NAME);
  assert.strictEqual(webManifest.name, APP_NAME);
});

test('twa-manifest: version code is above the last Play upload (5)', () => {
  assert.ok(Number.isInteger(twa.appVersionCode) && twa.appVersionCode >= 6, `appVersionCode=${twa.appVersionCode}`);
  assert.match(twa.appVersionName, /^\d+\.\d+\.\d+$/);
});

test('twa-manifest: icons and colours come from the web manifest', () => {
  const origin = `https://${twa.host}/`;
  const icon = webManifest.icons.find((i) => i.purpose === 'any' && i.sizes === '512x512');
  const maskable = webManifest.icons.find((i) => i.purpose === 'maskable');
  assert.strictEqual(twa.iconUrl, origin + icon.src);
  assert.strictEqual(twa.maskableIconUrl, origin + maskable.src);
  assert.strictEqual(twa.themeColor.toLowerCase(), webManifest.theme_color.toLowerCase());
  assert.strictEqual(twa.backgroundColor.toLowerCase(), webManifest.background_color.toLowerCase());
});

test('twa-manifest: free-form orientation (DEC-125 landscape hardening)', () => {
  assert.strictEqual(twa.orientation, 'any');
  assert.match(gradle, /orientation: 'any'/);
});

test('twa-manifest: notifications are off (the game sends none)', () => {
  assert.strictEqual(twa.enableNotifications, false);
  const manifest = fs.readFileSync(path.join(ANDROID, 'app', 'src', 'main', 'AndroidManifest.xml'), 'utf8');
  assert.ok(!manifest.includes('POST_NOTIFICATIONS'), 'no notification permission in the wrapper');
});

test('twa-manifest: no keystore location committed (injected from keystore.properties)', () => {
  assert.strictEqual(twa.signingKey.alias, 'upload');
  // The real path is personal (OS username, synced-folder layout) and lives ONLY in the
  // gitignored android/keystore.properties; scripts/android-build.mjs injects it as
  // --signingKeyPath, so Bubblewrap never reads this field.
  assert.strictEqual(twa.signingKey.path, '');
});

// User-profile PATH SHAPES are defined once in scripts/personal-paths.mjs (copied from
// word-quest) and shared with scripts/codex-review.sh, which redacts every saved review log, so
// detection and redaction cannot drift. Unlike word-quest, docs/reviews/ is NOT exempt here:
// committed review logs must be redacted, and this scan proves it. Samples below are built from
// the module's fragments, so this file needs no self-exemption either.

test('no personal path in any tracked file (android/, docs/ and docs/reviews/ included)', () => {
  // Scans the working-tree content of every tracked text file, staged additions included.
  const files = execFileSync('git', ['ls-files'], { cwd: REPO, encoding: 'utf8' }).split('\n').filter(Boolean);
  assert.ok(files.some((f) => f.startsWith('android/')) && files.some((f) => f.startsWith('docs/')),
    'expected tracked files under android/ and docs/');
  const hits = [];
  for (const f of files) {
    const abs = path.join(REPO, f);
    if (!fs.existsSync(abs)) continue; // deleted in the working tree, not yet staged
    const buf = fs.readFileSync(abs);
    if (buf.includes(0)) continue; // binary (png, jar)
    const p = findPersonalPath(buf.toString('utf8'));
    if (p) hits.push(`${f} (${p})`);
  }
  assert.deepStrictEqual(hits, []);
});

test('personal-path shapes are caught, redacted idempotently, and ordinary text is spared', () => {
  const U = PROFILE_ROOT;
  const H = HOME_ROOT;
  const LEAKS = [`C:\\${U}\\someone\\keys\\k.jks`, `c:\\${U.toLowerCase()}\\someone`, `C:/${U}/someone/k.jks`,
    `"C:\\\\${U}\\\\someone\\\\k.jks"`, `/c/${U}/someone/x`, `storeFile=/${H}/someone/keys/k.jks`,
    `at \`/${U}/Someone/keys\``, `workdir: C:\\${U}\\John Smith\\repo`];
  for (const s of LEAKS) {
    assert.ok(findPersonalPath(s), `should catch: ${s}`);
    const { text, count } = redactPersonalPaths(s);
    assert.ok(count > 0 && text.includes(PLACEHOLDER), `should redact: ${s}`);
    assert.strictEqual(findPersonalPath(text), null, `still leaks after redaction: ${text}`);
    assert.deepStrictEqual(redactPersonalPaths(text), { text, count: 0 }, `not idempotent: ${text}`);
  }
  for (const s of ['outside the repo, e.g. a synced folder', 'https://example.com/home/page/',
    '~/source/repos/x', '/mnt/data/file', `C:\\${U}\\Public\\x`]) {
    assert.strictEqual(findPersonalPath(s), null, `should not catch: ${s}`);
  }
});

test('generated gradle project targets/compiles SDK 36 and mirrors the manifest version', () => {
  assert.match(gradle, /^\s*targetSdkVersion 36\s*$/m);
  assert.match(gradle, /^\s*compileSdkVersion 36\s*$/m);
  // androidbrowserhelper 2.7.4 declares minSdk 24; lower fails the Gradle manifest merge.
  assert.match(gradle, /^\s*minSdkVersion 24\s*$/m);
  // Pin the source of truth too: `bubblewrap update` regenerates build.gradle from it.
  assert.strictEqual(twa.minSdkVersion, 24);
  assert.match(gradle, new RegExp(`^\\s*versionCode ${twa.appVersionCode}\\s*$`, 'm'));
  assert.match(gradle, new RegExp(`^\\s*versionName "${twa.appVersionName.replace(/\./g, '\\.')}"\\s*$`, 'm'));
});

test('no localised Android string resources (label is "Time Tiles" in every locale)', () => {
  const res = path.join(ANDROID, 'app', 'src', 'main', 'res');
  const localised = fs.readdirSync(res).filter((d) => /^values-/.test(d));
  assert.deepStrictEqual(localised, []);
});

test('wrapper is the full game: no demo / referrer-unlock / paid-build logic (T-098)', () => {
  const files = execFileSync('git', ['ls-files', 'android'], { cwd: REPO, encoding: 'utf8' })
    .split('\n')
    .filter((f) => /\.(java|kt|xml|gradle|json)$/.test(f));
  assert.ok(files.length > 0, 'android/ must be tracked');
  for (const f of files) {
    const abs = path.join(REPO, f);
    if (!fs.existsSync(abs)) continue;
    assert.doesNotMatch(fs.readFileSync(abs, 'utf8'), /demo|referrer|unlock/i, f);
  }
});

test('no signing material is tracked by git', () => {
  const tracked = execFileSync('git', ['ls-files'], { cwd: REPO, encoding: 'utf8' }).split('\n');
  const bad = tracked.filter((f) => /\.(jks|keystore)$/i.test(f) || /(^|\/)keystore\.properties$/.test(f));
  assert.deepStrictEqual(bad, []);
  assert.ok(tracked.includes('android/keystore.properties.example'), 'template must be committed');
});

test('keystore.properties parser + validation', () => {
  const props = parseProperties(
    '# comment\n! also comment\n\nstoreFile=C:\\keys\\a b.jks\r\nstorePassword = s3cret\nkeyAlias: upload\nkeyPassword=k=ey\n',
  );
  assert.deepStrictEqual(props, { storeFile: 'C:\\keys\\a b.jks', storePassword: 's3cret', keyAlias: 'upload', keyPassword: 'k=ey' });
  assert.deepStrictEqual(keystorePropertiesProblems(props), []);
  // Outside-the-repo check: normalised prefix compare, so it behaves the same on Linux CI.
  const W = 'C:\\Repos\\tt';
  const withFile = (storeFile, repo) => keystorePropertiesProblems({ ...props, storeFile }, repo);
  assert.deepStrictEqual(withFile('C:\\keys\\k.jks', W), []);
  assert.deepStrictEqual(withFile('c:\\repos\\TT\\android\\k.jks', W), ['storeFile must live outside the repo']);
  assert.deepStrictEqual(withFile('C:\\Repos\\tt-keys\\k.jks', W), []);
  assert.deepStrictEqual(withFile('/srv/repo/k.jks', '/srv/repo'), ['storeFile must live outside the repo']);
  assert.deepStrictEqual(withFile('android/k.jks', W), ['storeFile must be an absolute path']);
  assert.deepStrictEqual(withFile('C:\\Repos\\tt\\..\\tt\\android\\k.jks', W), ['storeFile must live outside the repo']);
  assert.deepStrictEqual(withFile('/srv/x/../repo/k.jks', '/srv/repo'), ['storeFile must live outside the repo']);
  assert.deepStrictEqual(withFile('C:\\Repos\\tt\\..\\keys\\k.jks', W), []);
  const example = parseProperties(fs.readFileSync(path.join(ANDROID, 'keystore.properties.example'), 'utf8'));
  assert.deepStrictEqual(keystorePropertiesProblems(example), [
    'storeFile is still the template placeholder',
    'storePassword is still the template placeholder',
    'keyPassword is still the template placeholder',
  ]);
  assert.deepStrictEqual(keystorePropertiesProblems({}), ['missing storeFile', 'missing storePassword', 'missing keyAlias', 'missing keyPassword']);
});

test('android-build --update runs bubblewrap update with no prompt left', () => {
  // The version is bumped by hand in twa-manifest.json; without --skipVersionUpgrade Bubblewrap
  // would prompt for a new versionName (and bump the code itself).
  assert.deepStrictEqual(UPDATE_ARGS, ['-y', BUBBLEWRAP_CLI, 'update', '--skipVersionUpgrade', '--manifest=twa-manifest.json']);
  assert.strictEqual(BUBBLEWRAP_CLI, '@bubblewrap/cli@1.27.0');
});

test('64-bit JDK check: bitness is read from java -XshowSettings:properties', () => {
  const out = (bits) => `Property settings:\n    java.version = 17.0.11\n    sun.arch.data.model = ${bits}\r\n    user.dir = x\n`;
  assert.strictEqual(javaDataModel(out(64)), 64);
  assert.strictEqual(javaDataModel(out(32)), 32);
  assert.strictEqual(javaDataModel('openjdk version "17"\n'), null);
  assert.deepStrictEqual(javaCandidates('C:\\jdk', 'win32'), ['C:\\jdk\\bin\\java.exe', 'C:\\jdk\\Contents\\Home\\bin\\java.exe']);
  assert.deepStrictEqual(javaCandidates('/opt/jdk', 'darwin'), ['/opt/jdk/bin/java', '/opt/jdk/Contents/Home/bin/java']);
  // The heap the 32-bit JVM cannot reserve; if this changes, revisit the note in docs/twa-release.md.
  assert.match(fs.readFileSync(path.join(ANDROID, 'gradle.properties'), 'utf8'), /^org\.gradle\.jvmargs=-Xmx1536m/m);
});
