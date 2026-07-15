// ESLint flat config (T-031) — wired into the merge gate via `npm run lint`
// (scripts/lint.mjs). Pinned to ESLint 8.x: the last major that runs on the
// Node-16 floor recorded in package.json (ESLint 9 requires Node >=18). Run
// through `node scripts/lint.mjs`, which prepares the extracted engine region
// (see below) and invokes the flat-config engine (FlatESLint) directly.
//
// What this enforces, in the priority order of the global linting rule:
//   1. The project's HARD rule, mechanically: NO nondeterminism (wall-clock /
//      Math.random) inside the DOM-free engine region. Determinism is the headline
//      invariant (CLAUDE.md) — a board must be a pure function of its seed, so the
//      engine may never read the clock or roll a die. The engine lives inside
//      src/index.src.html between the @@ENGINE@@ anchors, so scripts/lint.mjs
//      extracts it to eslint-tmp/engine.generated.mjs and this config bans the
//      tokens there. The UI region (daily date, free-play default seed) legitimately
//      reads the clock and is NOT subject to this block.
//   2. Real footguns the language misses: unused bindings (no-unused-vars) and
//      promise hygiene (eslint-plugin-promise) across the hand-written Node modules
//      (build, scripts, tests). NB: catching a bare unawaited async *call* needs
//      type information (typescript-eslint/no-floating-promises); that is out of
//      scope here because the Node-16-compatible typescript-eslint major lacks the
//      allowForKnownSafeCalls option and node:test's test()/describe() statements
//      would flood as false positives — see docs/decisions.md DEC-061.
//   3. Minimal, high-signal: the eslint:recommended baseline, no style bikeshedding.

import js from '@eslint/js';
import globals from 'globals';
import promise from 'eslint-plugin-promise';

// Determinism ban for the engine region. NewExpression/CallExpression cover
// `new Date(...)` / `Date(...)`; the MemberExpression selectors cover Math.random,
// Date.now/Date.parse/Date.UTC and performance.now. Strictest reasonable reading:
// the engine takes day-numbers and seeds as arguments and must never touch the
// clock or a PRNG seeded from it, so ALL Date construction/static access is banned,
// not just the obviously time-reading forms.
const ENGINE_DETERMINISM = [
  {
    selector: "NewExpression[callee.name='Date']",
    message: 'Engine determinism: do not construct Date in the engine region — a board must be a pure function of its seed.'
  },
  {
    selector: "CallExpression[callee.name='Date']",
    message: 'Engine determinism: do not call Date() in the engine region — a board must be a pure function of its seed.'
  },
  {
    selector: "MemberExpression[object.name='Date']",
    message: 'Engine determinism: no Date.* (wall-clock) access in the engine region.'
  },
  {
    selector: "MemberExpression[object.name='Math'][property.name='random']",
    message: 'Engine determinism: no Math.random in the engine region — use the seeded RNG (createRng).'
  },
  {
    selector: "MemberExpression[object.name='performance']",
    message: 'Engine determinism: no performance.* (wall-clock) access in the engine region.'
  }
];

const PROMISE_RULES = {
  // Closest non-type-aware coverage for floating promises: a .then() chain must be
  // returned or .catch()-ed (try/finally counts). True unawaited-call detection is
  // type-aware only (DEC-061).
  'promise/catch-or-return': ['error', { allowFinally: true }],
  'promise/no-return-wrap': 'error',
  'promise/param-names': 'error',
  'promise/valid-params': 'error',
  'promise/no-new-statics': 'error'
};

export default [
  {
    // Never lint generated/vendored/asset output. index.html is the obfuscated
    // build artifact; deploy/ is its versioned copy; examples/templates are
    // reference material, not project code.
    ignores: [
      'node_modules/**',
      'index.html',
      'deploy/**',
      'examples/**',
      'templates/**',
      'logs/**',
      'coverage/**',
      'assets/**',
      'data/**'
    ]
  },

  // eslint:recommended baseline (no-undef, no-unused-vars, no-dupe-keys,
  // no-unreachable, no-async-promise-executor, …) for every linted file.
  js.configs.recommended,

  // Hand-written Node modules: build pipeline, scripts, tests, this config.
  {
    files: ['**/*.mjs'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      globals: { ...globals.node }
    },
    plugins: { promise },
    rules: {
      ...PROMISE_RULES,
      // Unused bindings are a real footgun; allow an explicit `_`-prefix opt-out.
      'no-unused-vars': ['error', {
        argsIgnorePattern: '^_',
        varsIgnorePattern: '^_',
        caughtErrorsIgnorePattern: '^_'
      }],
      'no-promise-executor-return': 'error'
    }
  },

  // E2E/unit tests also contain browser code inside page.evaluate() callbacks
  // (window/document/navigator/localStorage/…). Lint them with browser globals so
  // those are not false no-undef hits; the file itself still runs under Node.
  {
    files: ['tests/**/*.mjs'],
    languageOptions: {
      globals: { ...globals.browser }
    }
  },

  // The extracted engine region (prepared by scripts/lint.mjs). This is the one
  // place the determinism ban applies. no-unused-vars / no-undef are disabled here:
  // the engine's public API is consumed OUTSIDE this slice (the UI region and the
  // test harness's extractEngine()), so its top-level declarations read as unused
  // and its only "free" references resolve in the full document — neither is a real
  // defect in this isolated view. Dead code inside the engine is instead surfaced by
  // the extensive engine unit tests. The determinism ban is this slice's whole job.
  {
    files: ['eslint-tmp/engine.generated.mjs'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      globals: { ...globals.es2021 }
    },
    rules: {
      'no-unused-vars': 'off',
      'no-undef': 'off',
      'no-restricted-syntax': ['error', ...ENGINE_DETERMINISM]
    }
  }
];
