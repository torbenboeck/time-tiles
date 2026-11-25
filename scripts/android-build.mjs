// scripts/android-build.mjs — builds the signed Play bundle for the TWA wrapper in android/.
//
// Why a wrapper around `bubblewrap build`: the upload keystore lives OUTSIDE the repo, and
// neither its location (a personal path) nor its passwords may be committed or typed into a
// prompt that ends up in a log. Both live ONLY in android/keystore.properties (gitignored;
// template in keystore.properties.example); twa-manifest.json keeps signingKey.path empty.
// This script reads that file and injects the real storeFile/alias as --signingKeyPath /
// --signingKeyAlias (Bubblewrap then never looks at signingKey.path) and the passwords through
// BUBBLEWRAP_KEYSTORE_PASSWORD / BUBBLEWRAP_KEY_PASSWORD (the env vars Bubblewrap's build
// command reads), so the build is fully non-interactive.
//
// `--update` regenerates the Gradle project from twa-manifest.json instead (`bubblewrap update
// --skipVersionUpgrade`), also non-interactively: the version is bumped by hand in
// twa-manifest.json, so Bubblewrap's version prompt is skipped, and stdin is closed so any prompt
// that still appears (e.g. the first-run JDK/SDK installer) fails instead of waiting for input.
//
// Both modes first check that Bubblewrap's configured JDK is 64-bit. On Windows, Bubblewrap
// 1.27's own JDK download is the 32-bit Temurin build (OpenJDK17U-jdk_x86-32_windows), which
// cannot reserve the Gradle heap android/gradle.properties asks for (-Xmx1536m): the build dies
// with "Could not reserve enough space for object heap". Point jdkPath at a 64-bit JDK 17.
//
// Usage: node scripts/android-build.mjs            → android/app-release-bundle.aab (+ signed APK)
//        node scripts/android-build.mjs --update   → regenerate android/ from twa-manifest.json

import { readFileSync, existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Pinned so a rebuild regenerates the same project the committed twa-manifest.json came from.
export const BUBBLEWRAP_CLI = '@bubblewrap/cli@1.27.0';
export const REQUIRED_KEYS = ['storeFile', 'storePassword', 'keyAlias', 'keyPassword'];
// Bubblewrap's own config (jdkPath, androidSdkPath); same location Bubblewrap itself uses.
export const BUBBLEWRAP_CONFIG = path.join(os.homedir(), '.bubblewrap', 'config.json');

// `bubblewrap update` with no prompt left: --skipVersionUpgrade skips "versionName for the new
// App version" (versions are bumped in twa-manifest.json by hand). Run from android/.
export const UPDATE_ARGS = ['-y', BUBBLEWRAP_CLI, 'update', '--skipVersionUpgrade', '--manifest=twa-manifest.json'];

// Reads the JVM's bitness from `java -XshowSettings:properties -version` output (stderr).
// Returns 64, 32, or null when the line is absent.
export function javaDataModel(text) {
  const m = /^\s*sun\.arch\.data\.model\s*=\s*(\d+)\s*$/m.exec(text);
  return m ? Number(m[1]) : null;
}

// `java` inside a configured jdkPath. macOS JDK bundles keep it under Contents/Home.
export function javaCandidates(jdkPath, platform = process.platform) {
  const exe = platform === 'win32' ? 'java.exe' : 'java';
  const join = platform === 'win32' ? path.win32.join : path.posix.join;
  return [join(jdkPath, 'bin', exe), join(jdkPath, 'Contents', 'Home', 'bin', exe)];
}

// Minimal Java-.properties reader: `key=value` or `key: value`, `#`/`!` comments, blank lines.
// Values are taken verbatim after the separator (trimmed) — Windows paths keep their backslashes,
// which is why this does not implement .properties escape processing.
export function parseProperties(text) {
  const out = {};
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#') || line.startsWith('!')) continue;
    const m = /^([^=:\s]+)\s*[=:]\s*(.*)$/.exec(line);
    if (m) out[m[1]] = m[2].trim();
  }
  return out;
}

// Returns a list of human-readable problems; empty means the properties are usable.
// `repo` (optional) enables the "keystore must live outside the repo" check. Paths are compared
// separator- and case-normalised (never path.resolve()d) so a Windows path checks the same on
// any OS.
export function keystorePropertiesProblems(props, repo) {
  const problems = REQUIRED_KEYS.filter((k) => !props[k]).map((k) => `missing ${k}`);
  for (const k of ['storeFile', 'storePassword', 'keyPassword']) {
    if (props[k] && /^REPLACE_WITH_/.test(props[k])) problems.push(`${k} is still the template placeholder`);
  }
  const f = props.storeFile;
  if (f && !/^REPLACE_WITH_/.test(f)) {
    if (!path.win32.isAbsolute(f) && !path.posix.isAbsolute(f)) problems.push('storeFile must be an absolute path');
    else if (repo) {
      // Collapse `.`/`..` segments in the path's own flavour first, so `<repo>\..\<repo>\x`
      // cannot sneak past the prefix compare.
      const norm = (s) => (path.posix.isAbsolute(s) ? path.posix.normalize(s) : path.win32.normalize(s))
        .replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
      if (norm(f).startsWith(norm(repo) + '/')) problems.push('storeFile must live outside the repo');
    }
  }
  return problems;
}

function die(msg) {
  console.error(`android-build: ${msg}`);
  process.exit(1);
}

// Fails unless ~/.bubblewrap/config.json exists and its jdkPath is a 64-bit JDK (see header).
function checkJdk() {
  if (!existsSync(BUBBLEWRAP_CONFIG)) {
    die(`${BUBBLEWRAP_CONFIG} not found. Create it once with \`npx -y ${BUBBLEWRAP_CLI} doctor\` ` +
      '(answer its JDK/SDK prompts), then point jdkPath at a 64-bit JDK 17 (docs/twa-release.md → Toolchain).');
  }
  let jdkPath;
  try {
    ({ jdkPath } = JSON.parse(readFileSync(BUBBLEWRAP_CONFIG, 'utf8')));
  } catch (e) {
    die(`cannot read ${BUBBLEWRAP_CONFIG}: ${e.message}`);
  }
  if (!jdkPath) die(`${BUBBLEWRAP_CONFIG} has no jdkPath.`);
  const java = javaCandidates(jdkPath).find((p) => existsSync(p));
  if (!java) die(`no java executable under jdkPath ${jdkPath}.`);
  const r = spawnSync(java, ['-XshowSettings:properties', '-version'], { encoding: 'utf8' });
  const bits = javaDataModel(`${r.stdout ?? ''}\n${r.stderr ?? ''}`);
  if (bits !== 64) {
    die(`the JDK at ${jdkPath} is ${bits ? `${bits}-bit` : 'of unknown bitness'}; Gradle needs a 64-bit JDK 17 ` +
      `(a 32-bit JVM cannot reserve -Xmx1536m). Fix: npx -y ${BUBBLEWRAP_CLI} updateConfig --jdkPath "<64-bit JDK 17>"`);
  }
}

// npx is a .cmd shim on Windows, so it needs a shell there — and then args with spaces
// must be quoted for cmd.exe; without a shell they are passed verbatim.
function runBubblewrap(args, androidDir, { stdin = 'inherit', env = {} } = {}) {
  const res = spawnSync('npx', args, {
    cwd: androidDir,
    stdio: [stdin, 'inherit', 'inherit'],
    shell: process.platform === 'win32',
    env: {
      ...process.env,
      // Bubblewrap runs a bare `gradlew.bat` from android/. Hardened shells (some agent
      // harnesses) set this var, which stops cmd.exe resolving executables from the cwd.
      // The build fails with "'gradlew.bat' is not recognized" unless it is cleared for this child.
      NoDefaultCurrentDirectoryInExePath: undefined,
      ...env,
    },
  });
  return res.status ?? 1;
}

function main() {
  const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const androidDir = path.join(repo, 'android');
  const args = process.argv.slice(2);
  if (args.some((a) => a !== '--update')) die(`unknown argument (usage: android-build.mjs [--update]): ${args.join(' ')}`);
  checkJdk();
  if (args.includes('--update')) {
    // stdin closed: a prompt we did not expect fails fast instead of hanging an unattended run.
    process.exit(runBubblewrap(UPDATE_ARGS, androidDir, { stdin: 'ignore' }));
  }
  const propsFile = path.join(androidDir, 'keystore.properties');
  if (!existsSync(propsFile)) {
    console.error('android-build: android/keystore.properties not found — copy keystore.properties.example and fill it in.');
    process.exit(1);
  }
  const props = parseProperties(readFileSync(propsFile, 'utf8'));
  const problems = keystorePropertiesProblems(props, repo);
  if (problems.length) {
    console.error('android-build: keystore.properties is not usable: ' + problems.join('; '));
    process.exit(1);
  }
  if (!existsSync(props.storeFile)) {
    console.error(`android-build: keystore not found at ${props.storeFile}`);
    process.exit(1);
  }
  // Plain "…" quoting for cmd.exe does not escape `"` or `%`, so a storeFile/keyAlias
  // containing those would break; the passwords are unaffected because they travel via env
  // vars, never the command line.
  const q = (s) => (process.platform === 'win32' ? `"${s}"` : s);
  process.exit(runBubblewrap(
    ['-y', BUBBLEWRAP_CLI, 'build', q(`--signingKeyPath=${props.storeFile}`), q(`--signingKeyAlias=${props.keyAlias}`)],
    androidDir,
    { env: { BUBBLEWRAP_KEYSTORE_PASSWORD: props.storePassword, BUBBLEWRAP_KEY_PASSWORD: props.keyPassword } },
  ));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
