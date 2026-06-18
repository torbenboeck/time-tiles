<!-- Time Tiles — keep PRs small and green. CI (lint + unit + obfuscated build + Playwright
     e2e) must pass before merge. Push is human-only (ALLOW_PUSH); the loop never pushes. -->

## What & why


## Checklist
- [ ] `npm run lint` green
- [ ] `npm test` green (generator / solvability / catalog / dict-sync)
- [ ] `node build.mjs` green; `index.html` rebuilt and committed
- [ ] Determinism preserved (no wall-clock / `Math.random` in the engine region)
- [ ] Solvability holds for any new generation path
- [ ] Catalog integrity (years/titles only from `data/events/*.json`)
- [ ] User-facing strings localised da-DK / en-US / de-DE
