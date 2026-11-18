# Spec 04 — Daily puzzle & Free play (normative)

## Daily puzzle
- One board per calendar date, seeded `hash("bhq-daily" + YYYY-MM-DD + locale)`. Same board for
  every player in the same locale (national pool differs per locale, hence locale in the seed).
- Fixed parameters: **4×4**, Standard theme pools (world + science + art + national mixed),
  temporal tier T3, shuffle `k = 7`, years hidden, Help minigame available as always.
- Kids theme players get a kids-pool daily with the same date seed, 3×3.
- Completion is logged per date in `localStorage` (`bhq.daily.<date>`); show a simple streak
  counter. No server, no sharing backend; a copy-to-clipboard share string
  ("Time Tiles daily 2026-06-11 — solved in 38 moves ★★★") is enough for v1.
- The date used is the device's local date (no timezone cleverness in v1).

## Free play
- Player chooses (theme and game type are **independent** axes, chosen in the free-play form
  itself — T-079; they default to the current menu selection but change freely here):
  - **Theme:** Standard (Adult) / Kids — scopes the category + grid choices below (Kids = its own
    pool, capped at 4×4; the isolation invariant holds either way).
  - **Game type:** Slide / Linear (per spec/01 §Game types). The slide option carries a localised
    **"(challenging)"** suffix everywhere it is offered (free play + the campaign-type menu),
    signalling it is the harder mode vs the linear sort.
  - **Grid:** 3×3 / 4×4 / 5×5 / 6×6
  - **Category:** any single category available in the active theme+locale, or "mixed"
  - **Difficulty:** Easy / Medium / Hard → maps to (temporal tier, shuffle k) =
    (T1, 4) / (T3, 7) / (T5, 10). The Help minigame is available at every difficulty.
- Board is seeded random (`Date.now()` based); a "replay seed" code is shown on the win screen
  and can be entered to replay the exact board (same mechanism as word quest preset codes —
  simple, no URL routing required). The code pins the game type too (an `L` marker = linear; its
  absence = the slide default), so a replayed linear board rebuilds as linear.
- Free play never affects campaign progress; stars are not recorded (show moves vs par only).

## Mode select
- Main menu: Campaign (primary), Daily, Free play, theme toggle (Standard/Kids), settings.
- Daily shows today's solved/unsolved state on the menu card.
- Free play is always available from its menu card. Campaign chapters are gated **only** by the
  linear unlock (spec/02); there are no other locked surfaces and no store links.

## One full game (T-098 — DEC-128)
The web build and the Android app (a Trusted Web Activity wrapping the live site) are the **same,
complete game**, free everywhere: every mode, chapter and theme is playable with no purchase,
licence check or account. The "collects no data / makes no network calls of its own" privacy
contract applies unchanged.
