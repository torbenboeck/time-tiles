# Spec 04 — Daily puzzle & Free play (normative)

## Daily puzzle
- One board per calendar date, seeded `hash("bhq-daily" + YYYY-MM-DD + locale)`. Same board for
  every player in the same locale (national pool differs per locale, hence locale in the seed).
- Fixed parameters: **4×4**, Standard theme pools (world + science + art + national mixed),
  temporal tier T3, shuffle `k = 7`, years hidden, Help minigame available as always.
- Kids theme players get a kids-pool daily with the same date seed, 3×3.
- Completion is logged per date in `localStorage` (`bhq.daily.<date>`); show a simple streak
  counter. No server, no sharing backend; a copy-to-clipboard share string
  ("Bunny's History Quest daily 2026-06-11 — solved in 38 moves ★★★") is enough for v1.
- The date used is the device's local date (no timezone cleverness in v1).

## Free play
- Player chooses:
  - **Grid:** 3×3 / 4×4 / 5×5 / 6×6
  - **Category:** any single category available in the active theme+locale, or "mixed"
  - **Difficulty:** Easy / Medium / Hard → maps to (temporal tier, shuffle k) =
    (T1, 4) / (T3, 7) / (T5, 10). The Help minigame is available at every difficulty.
- Board is seeded random (`Date.now()` based); a "replay seed" code is shown on the win screen
  and can be entered to replay the exact board (same mechanism as word quest preset codes —
  simple, no URL routing required).
- Free play never affects campaign progress; stars are not recorded (show moves vs par only).

## Mode select
- Main menu: Campaign (primary), Daily, Free play, theme toggle (Standard/Kids), settings.
- Daily shows today's solved/unsolved state on the menu card.
