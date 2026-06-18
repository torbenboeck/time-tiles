# GitHub setup — Time Tiles (one-time, HUMAN steps)

The repo is **local-first**: the autonomous loop commits locally and never pushes. GitHub is a
**private backup + CI** target. Pushing is a human action, gated by `scripts/githooks/pre-push`
(requires `ALLOW_PUSH=1`). CI (`.github/workflows/ci.yml`) is verify-only — it never deploys;
hosting is a separate Cloudflare step.

Do this once, from the repo root, after the pending art is committed.

## 1. Activate the push guard on this clone
```powershell
git config core.hooksPath scripts/githooks
```
(One-time per clone. The hook then blocks every push unless `ALLOW_PUSH=1` is set.)

## 2. Create the PRIVATE GitHub repo
Either with the GitHub CLI:
```powershell
gh repo create time-tiles --private --source . --remote origin --disable-wiki
```
…or in the browser: create an **empty private** repo named `time-tiles` (no README/.gitignore),
then add the remote:
```powershell
git remote add origin https://github.com/<your-username>/time-tiles.git
```

## 3. First push (explicit human opt-in)
```powershell
git branch -M main
$env:ALLOW_PUSH="1"; git push -u origin main; Remove-Item Env:ALLOW_PUSH
```
CI runs automatically on this push (lint → unit tests → obfuscated build → Playwright e2e).
The Playwright e2e suite runs in CI but not in the local sandbox (the sandbox can't download a
browser), so CI is the first place the full e2e gates execute — expect to fix any e2e that were
never run before.

## 4. Hosting (later, separate)
Cloudflare Pages serves the static output. Point it at the build artifact (`index.html` +
`manifest.webmanifest` + `sw.js` + `art/`), or at `deploy/latest/` produced by
`node scripts/deploy.mjs`. PWA install on Android needs HTTPS (Cloudflare provides it) plus the
registered service worker (already wired). See task **T-057** for the `_headers` config.

## Notes
- **Private repo + GitHub Pages don't mix** on the free plan — that's fine, hosting is Cloudflare.
- Never commit secrets. There are none in this repo; keep it that way.
- To roll back a bad commit: `git revert <sha>` (never force-push history).
