# Spec 02 — Campaign & difficulty (normative)

## Structure
- Generation is deterministic: `genCampaignLevel(levelNo, CAMPAIGN_SALT, kids, type)`.
- **No repeats within a run (T-072 / DEC-097).** A campaign run deals its cards **without
  replacement**: no card id appears in two levels of the same run. To make that guarantee
  satisfiable the campaign is **short** — sized so each pool's card-slots stay within its distinct
  cards. This is an INTERIM length; it grows by adding catalog content and raising the per-chapter
  level counts (no structural change). The current interim is **9 standard / 6 kids levels**.
- The campaign is an explicit **chapter list**, one category pool per chapter, grids ramping
  3→4→5→6 (the four historical bands are preserved, now one per grid tier). The mechanism: each
  level HARD-excludes every card its run's earlier levels used (`sampleEvents` `excludeIds`,
  applied after the seeded shuffle so the board scramble stays frozen per seed).

## Chapters (Standard theme)
Each chapter draws ONE pool (no rotation), so a card is never reused across chapters. Chapter
names/strings live in the dicts, keyed by a stable id (`chapter.<id>`). `world` appears twice —
a 3×3 opener and the 6×6 finale — which the global no-repeat deal keeps disjoint (16 + 35 ≤ 59).

| Ch | id | Levels | Grid | Cards | Category | Tier | Note |
|---|---|---|---|---|---|---|---|
| 1 | dawn | 1 | 3×3 | 8 | nature (Dawn of Time) | T1 | Deep-time opener; L1 tutorial |
| 2 | world | 2–3 | 3×3 | 8 | world | T1 | L2–3 finish the tutorial |
| 3 | science | 4–6 | 4×4 | 15 | science | T2 | |
| 4 | art | 7 | 5×5 | 24 | art | T3 | |
| 5 | national | 8 | 5×5 | 24 | national (locale-specific) | T4 | |
| 6 | finale | 9 | 6×6 | 35 | world (fresh cards) | T5 | The Grand Finale |

**Kids theme** runs the SAME chapter list minus the 6×6 `finale` (kids caps grids at **4×4**, so
it never reached 6×6): **5 chapters / 6 levels** — `dawn`(1) · `world`(2) · `science`(1) ·
`art`(1) · `national`(1). All chapters draw the `kids` pool (categories ignored, as before); its
80-card pool covers the run without repeats. The Help minigame needs only 3 correct answers. (The
former under-board timeline strip was removed — see `spec/01-gameplay.md` §Assists, T-060.)

## Tutorial (levels 1–3, both themes)
- Years are **visible on the tiles** for these three levels only.
- Popup sequence in the style of bunnys-math-quest tutorial popups (bunny host, short, one idea
  per popup, localised via dicts):
  1. Before L1: **how to play** — the goal (chronological order, oldest first, left to right,
     top to bottom) **and** the controls (slide/swap by game type). This is the game-explainer and
     must open when level 1 **starts**, before the first move (T-088, Torben's 2026-07-15 play-test
     decision — it narrows the earlier goal-only-L1 / controls-at-L2 split so a first-timer learns
     the move on level 1, not after finishing it; the controls sentence carries a per-type body
     variant, slide vs linear).
  2. Before L2: **good to know** — tap a card to enlarge it, and the settled-marker (laurel) for a
     correctly-placed card.
  3. Before L3: **announce that from level 4 the years are hidden** and introduce the
     light-bulb Help button (Time Duel minigame, `spec/01-gameplay.md`). This popup is
     mandatory per product decision — the player must never be surprised by years disappearing.
- Each tutorial popup carries a localised **"don't show again"** checkbox (T-088): checking it sets
  a global opt-out so no further tutorial popup opens (a UI preference — survives reset-progress,
  like the startup-rules opt-out). The settings screen has a **"show tips again"** action that clears
  every dismissed tip, the tutorial opt-out, and the startup-rules opt-out, so all intro popups
  return. Independently of the checkbox, each tip otherwise shows once and stays dismissed (T-071).
- L1–L3 are 3×3 and use seeded far-apart sampling (the `easy=true` constraint below, not hardcoded
  IDs — content may evolve). In Standard, **L1 opens in deep time** (the Dawn-of-Time chapter:
  Big Bang → first flowers, astronomically far apart, making "oldest first" maximally obvious);
  **L2–L3 continue in the World chapter** — the far-apart target relaxes there (a 3×3 world board
  cannot span 500-year gaps), but the years are visible, so ordering stays trivial (DEC-097). Kids
  keeps drawing its tutorial from the kids pool (which still meets the ≥500y far-apart target).

## Difficulty knobs (all seeded, all unit-testable)
1. **Grid size** — per the band table.
2. **Year visibility** — visible L1–3 only.
3. **Temporal proximity tier** — the minimum gap between any two sampled events shrinks as the
   campaign progresses. One tier per chapter (see the Chapters table); defaults, tunable in one
   config object:
   - T1 (dawn, world): gap ≥ 150 years (kids: ≥ 500 years or cross-era)
   - T2 (science): gap ≥ 60 years
   - T3 (art): gap ≥ 25 years
   - T4 (national): gap ≥ 10 years
   - T5 (finale): gap ≥ 3 years, and ≥ 30% of pairs within 25 years
   If a pool cannot satisfy a tier for the required card count, relax the gap stepwise (×0.75)
   and log nothing — degraded sampling is acceptable; an empty board is not.
4. **Shuffle depth `S`** — random-walk length: `S = round(k · n²)`, `k` from 3 (L1) rising to
   10 (the last level), linear in the level number.
5. **Help minigame parameters** — required correct answers 5 (Kids: 3); minimum year gap of
   quiz pairs shrinks with the chapters' proximity tiers (start ≥ 300 years, floor ≥ 100 years;
   Kids: always ≥ 300). Help itself is always available — the minigame is the cost.
6. **Era flavour (cosmetic)** — chapters may bias sampling toward an era window for narrative
   feel (e.g. Ch1 biases ancient→medieval). Bias, not filter; never starve the sampler.

## Level unlock & progress
- Linear unlock: finishing level N unlocks N+1. Chapters show a progress ring; total stars shown
  on the chapter card. No level can be skipped in v1 (free play covers "I just want a big grid").
