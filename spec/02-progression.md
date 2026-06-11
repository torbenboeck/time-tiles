# Spec 02 — Campaign & difficulty (normative)

## Structure
- **100 levels**, 10 chapters × 10 levels. Generation is deterministic:
  `genCampaignLevel(levelNo, CAMPAIGN_SALT)`.
- Grid-size bands:

| Levels | Grid | Cards |
|---|---|---|
| 1–15 | 3×3 | 8 |
| 16–40 | 4×4 | 15 |
| 41–70 | 5×5 | 24 |
| 71–100 | 6×6 | 35 |

## Chapters (Standard theme)
Chapters rotate the catalog categories so each pool is revisited at increasing difficulty.
Chapter names/strings live in the dicts; category mapping is fixed:

| Ch | Levels | Category | Note |
|---|---|---|---|
| 1 | 1–10 | world | Levels 1–3 are the tutorial |
| 2 | 11–20 | science | |
| 3 | 21–30 | art | |
| 4 | 31–40 | national (locale-specific) | |
| 5 | 41–50 | world | |
| 6 | 51–60 | science | |
| 7 | 61–70 | art | |
| 8 | 71–80 | national (locale-specific) | |
| 9 | 81–90 | mixed (all standard pools) | |
| 10 | 91–100 | mixed, tightest difficulty | finale |

**Kids theme** runs the same 100-level structure but: all chapters draw from the `kids` pool
(using its `sub` tags for chapter flavour), the grid is **capped at 4×4** (levels 41+ stay 4×4
with rising temporal-proximity difficulty instead of size), the Help minigame needs only 3
correct answers, and the timeline strip is on by default.

## Tutorial (levels 1–3, both themes)
- Years are **visible on the tiles** for these three levels only.
- Popup sequence in the style of bunnys-math-quest tutorial popups (bunny host, short, one idea
  per popup, localised via dicts):
  1. Before L1: goal — "slide the cards so history runs in order, oldest first, left to right,
     top to bottom".
  2. Before L2: controls — tap to slide, row/column slide, the settled-marker.
  3. Before L3: **announce that from level 4 the years are hidden** and introduce the
     light-bulb Help button (Time Duel minigame, `spec/01-gameplay.md`). This popup is
     mandatory per product decision — the player must never be surprised by years disappearing.
- L1–L3 use hand-picked, far-apart, highly recognisable events (defined by seeded sampling with
  the `easy=true` constraint below, not hardcoded card IDs — content may evolve).

## Difficulty knobs (all seeded, all unit-testable)
1. **Grid size** — per the band table.
2. **Year visibility** — visible L1–3 only.
3. **Temporal proximity tier** — the minimum gap between any two sampled events shrinks as the
   campaign progresses. Tiers (defaults, tunable in one config object):
   - T1 (Ch1–2): gap ≥ 150 years (kids: ≥ 500 years or cross-era)
   - T2 (Ch3–4): gap ≥ 60 years
   - T3 (Ch5–6): gap ≥ 25 years
   - T4 (Ch7–8): gap ≥ 10 years
   - T5 (Ch9–10): gap ≥ 3 years, and ≥ 30% of pairs within 25 years
   If a pool cannot satisfy a tier for the required card count, relax the gap stepwise (×0.75)
   and log nothing — degraded sampling is acceptable; an empty board is not.
4. **Shuffle depth `S`** — random-walk length: `S = round(k · n²)`, `k` from 3 (L1) rising to
   10 (L100), linear per band.
5. **Help minigame parameters** — required correct answers 5 (Kids: 3); minimum year gap of
   quiz pairs shrinks with the chapters' proximity tiers (start ≥ 300 years, floor ≥ 100 years;
   Kids: always ≥ 300). Help itself is always available — the minigame is the cost.
6. **Era flavour (cosmetic)** — chapters may bias sampling toward an era window for narrative
   feel (e.g. Ch1 biases ancient→medieval). Bias, not filter; never starve the sampler.

## Level unlock & progress
- Linear unlock: finishing level N unlocks N+1. Chapters show a progress ring; total stars shown
  on the chapter card. No level can be skipped in v1 (free play covers "I just want a big grid").
