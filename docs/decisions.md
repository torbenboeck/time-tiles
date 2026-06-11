# Decisions log — Bunny's History Quest

Provisional/trivial calls made by the autonomous loop, per the Clarification & escalation
policy in `CLAUDE.md`. Tags: `[PROVISIONAL]` (defensible default taken, reversible),
`[REVISIT]` (re-examine when the named trigger lands).

---

## DEC-001 [PROVISIONAL][REVISIT] — Pin `playwright-core@~1.44` to match Node 16 runtime (T-001)

- **Choice:** declare `playwright-core` (the import the sibling repos' e2e scripts use) pinned
  to `~1.44.0` — the last minor that supports Node 16 — because this machine runs Node 16.20.2
  (`C:\Program Files\nodejs`). Playwright ≥1.45 requires Node ≥18 and would break at runtime.
- **Rejected alternative:** depend on latest `playwright`/`@playwright/test` (needs a Node
  upgrade the loop must not perform — system-level change outside the repo), or omit playwright
  entirely (task T-001 explicitly lists it).
- **How to reverse:** when Node is upgraded to ≥18/22, bump to latest `playwright-core` (or
  `@playwright/test`) in `package.json` and `npm install`. No code depends on 1.44-only APIs.
- **Revisit trigger:** T-008 (first e2e) — also decide browser provisioning there (playwright-core
  ships no browsers; sibling repos use a CI-installed Chromium).

## DEC-002 [PROVISIONAL] — Test invocation is `node --test tests/` from repo root (T-001)

- **Choice:** `package.json` `test` script runs `node --test tests/` from the repo root, exactly
  matching the check in `verification.md` criterion #2. Test files are named `*.test.mjs` so the
  Node 16 test-runner directory discovery finds them.
- **Rejected alternative:** sibling bunnys-math-quest's `cd tests && node --test` pattern — works,
  but diverges from this project's normative verification command.
- **How to reverse:** trivial script edit if a later task needs the sibling pattern.
