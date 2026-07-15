# Bunny series — shared conventions

The single source of truth for **all Bunny games** by **Bluestar Games** (Bluestar I/S, CVR 44435179):
`bunnys-math-quest`, `bunnys-word-quest`, `bunnys-history-quest`, and future siblings. Each repo keeps a
copy at `docs/series-conventions.md` and must conform. New siblings start from these rules.

## 1. Identity & brand
- Studio: **Bluestar Games**. Shared brand assets across the series: the **Bluestar logo** (pixel-art,
  bunny + die + lightbulb) and the **bunny mascot**. Visual style: **pixel-art** (crisp, nearest-neighbour).
- **Localized app names** per locale, per game (e.g. da "Bunnys Matematik Eventyr"). Each repo records its
  own in `docs/store-metadata.md`.
- **Bundle-ID namespace:** `dk.tbjensen.bunny.*` — `…bunny.mathquest`, `…bunny.wordquest`,
  `…bunny.historyquest`. **Immutable after first store submission — set correctly up front.**

## 2. Branching & governance
- **`main` is the default branch AND the production branch.** No `master`. (Stale `master` as the GitHub
  default silently breaks Cloudflare Pages, which deploys the default/production branch — retire it.)
- All work via **PRs on `main`**; no direct commits, no force-push (branch protection enforces).
- **Review gate:** Codex adversarial review when credits exist (auto-iterate up to 5 cycles, then escalate);
  when Codex is unavailable, a fresh-context Claude `/review` + **human approval before merge**.
- **One Claude Code / Ralph instance at a time** per machine (concurrent instances corrupt `~/.claude.json`).
- Runtime: **Node 22.x via nvm** (`.nvmrc`); Git Bash for the loop scripts.

## 3. Asset layout (the important one — identical in every repo)
- **`assets/` = the single runtime asset tree**, organized in subfolders by type: `logo/`, `icons/`,
  `sprites/`, `tiles/`, `cards/`, `audio/`, …
- **`assets/_src/` = authoring/source only** (image-generation prompts, concept files, style refs, raw
  masters, authoring `*.json`). **Never shipped.**
- **`deploy.mjs` ships all of `assets/` EXCEPT `assets/_src/`.** The **service-worker precache list** is
  generated from `assets/` **excluding `_src/`** too. (Mirrors history-quest's existing
  "ship the tree minus authoring entries" approach — one tree, one exclusion.)
- Rule of thumb: **if a file isn't loaded by the running game, it belongs in `assets/_src/`** (or
  `docs/`), never loose in a shipped subfolder.

## 4. Build / deploy
- Edit `src/index.src.html` (single source). `npm run build` → built, obfuscated `index.html` +
  `manifest.webmanifest` + `sw.js`. Version from `package.json` → `window.BMQ_VERSION` / cache `bmq-<ver>`.
- **Release order: bump → build → deploy** (deploy guard aborts on version mismatch). Per-version
  artifacts in `deploy/<version>/`, `deploy/latest/` re-pointed (real files, **zero `mode 120000`
  symlinks**).
- **PWA:** installable + offline; SW registered only over http(s) so `file://` double-click still works.

## 5. Hosting (per game)
- **Cloudflare Pages**, git-connected, **production branch = `main`**, build command empty, output = repo
  root (or `deploy/latest`). Free HTTPS.
- Custom subdomain per game under `tbjensen.dk` (e.g. `bunnys-math-quest.tbjensen.dk`) via a **CNAME at
  simply.com → `<project>.pages.dev`** ("My DNS provider", not a DNS transfer).

## 6. Harness & hygiene
- Ralph harness present: `CLAUDE.md`, `tasks.md` (T-ID idempotency rule), `verification.md` (ends with
  `DONE`), `scripts/ralph.*` + `run-supervised.sh`/`watch-progress.sh`, `.claude/`.
- **Three-locale dicts** (`dict-da-dk/de-de/en-us.md`) ↔ `INLINE_DICTS`, kept structurally + semantically
  in sync (dict-sync test).
- `.gitignore` covers `tmp/`, `logs/`, `*-tmp/`, `node_modules/`. No scratch/temp files committed.

---

## History Quest — adaptation & current status (T-054)

This file is a verbatim copy of the series source of truth above. Where Bunny's History Quest currently
diverges, the divergence is **deliberate** and tracked; this section is normative for *how* this repo maps
onto the series model today. (The series doc above is not edited per-repo — it is shared and updated
upstream.)

### Asset tree (§3) — `assets/`, shipped minus authoring entries
History Quest's single runtime asset tree is **`assets/`** (renamed from `art/` in **T-056**, matching
the series standard folder name), with type subfolders `assets/brand/`, `assets/cards/`, `assets/bunny/`,
`assets/ui/`, `assets/icons/`. It follows the series **"one tree, authoring excluded"** model:
- `scripts/deploy.mjs` ships all of `assets/` **except** the top-level authoring entries
  `ART_AUTHORING = { assets.json, style.md, reference }` — i.e. the image-generation manifest, the style
  guide, and reference shots, which the running game never loads. Everything else under `assets/`
  (`brand/`, `cards/`, `bunny/`, `ui/`, `icons/`) ships as a runtime asset.
- This is the exact analogue of the series `assets/` + `assets/_src/` split: the excluded authoring
  entries play the role of `_src/`.

**Deferred refinement — authoring under `assets/_src/`.** The folder-name alignment (`art/` → `assets/`)
is **done** (T-056). The remaining series-standard nicety — nesting the authoring inputs under an explicit
`assets/_src/` subfolder instead of the current named-exclusion (`ART_AUTHORING`) — is intentionally left as
a follow-up (DEC-115): it changes the deploy-exclusion semantics and ripples through every `assets/assets.json`
/ `assets/style.md` reference for no functional gain, since the named exclusion already fulfils §3's "ship the
tree minus authoring" intent (the running game never loads authoring inputs regardless of where they sit).

### Other tracked divergences (informational)
- **Identifiers (§1 bundle-ID, §4 version/cache prefix):** History Quest uses its own `BHQ_*` /
  `bhq-<ver>` JS version+cache prefix (not `BMQ_*`); the series bundle-ID slot is `…bunny.historyquest`.
  Single-file vanilla HTML/JS, same build pipeline (`src/index.src.html` → obfuscated
  `index.html` via `build.mjs`). PWA `manifest.webmanifest` exists (T-052); the SW + app icons land with
  T-024 (out-of-loop art track, on HOLD).
- **Visual style (§1):** History Quest's card art is **HistoryLine-style sepia engraving** (Standard) and a
  **bright full-colour children's-book** look (Kids) per `spec/05-ui-theming.md` + `assets/style.md` — a
  game-specific art direction, not the series pixel-art. The shared **Bluestar logo** and **bunny mascot**
  are honoured as cross-series brand assets.
- **Branching/governance (§2, §5):** `main` is the only branch (no `master`) and the production line;
  this repo is **local-only** by invariant (no git remote, no push, no Cloudflare hosting) — the
  PR/branch-protection/hosting rules apply to the series at large, not to this local loop.
