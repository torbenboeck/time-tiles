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
- In the **DEMO build** (see §Demo gate) the Free play card and campaign chapters 2+ are locked and
  show the Play CTA instead of opening; Campaign (chapter 1) and Daily play normally.

## Demo gate (T-095, monetisation model A — DEC-124)
The public **web** build is a **DEMO**; the paid **Android** app (a Trusted Web Activity) is the
**FULL** game. Casual-strength gating, deliberately accepted by the user: **no accounts, no server
licensing**, and the "collects no data / makes no network calls of its own" privacy contract is
untouchable.
- **Detection (local-only):** on launch the game unlocks the full build when its referrer starts with
  `android-app://dk.tbjensen.timetiles` (the TWA launch referrer — a bare package or a `…/`-path
  form; a different package that merely shares the prefix does NOT unlock). On a match it persists a
  flag in `localStorage` (`bhq-unlocked`), so every later start — offline, service-worker restarted,
  no referrer — stays full. No network call is ever made for licensing.
- **FREE in the demo:** campaign **chapter 1** (both themes × both game types, normal per-mode
  progress) **and** the **Daily** puzzle (including its streak and copy-share).
- **LOCKED in the demo:** campaign **chapters 2+** and **Free play**. Locked surfaces stay VISIBLE and
  fully legible (they sell the upgrade, they are not merely disabled): the locked chapter cards and the
  Free-play menu card show a friendly localised CTA — da "Hent hele spillet på Google Play",
  en "Get the full game on Google Play", de "Hol dir das ganze Spiel bei Google Play" — and a tap opens
  `https://play.google.com/store/apps/details?id=dk.tbjensen.timetiles`.
- The demo lock **outranks** both the linear-unlock gate and the version triple-click support jump
  (spec/05); the win-screen **"Next"** is withheld at chapter 1's last level; and the unadvertised
  **`?level=N` direct-boot** dev/e2e affordance (DEC-023) is gated too (a locked chapter's level lands
  on the menu). So **no path — win flow, hidden gesture, or direct boot — leaks a paid chapter**; the
  up-sell happens on the menu instead. (Chapter 1's `?level=1` direct boot still works.)
- Determinism, solvability and the kids-pool isolation invariant are untouched by the gate.
