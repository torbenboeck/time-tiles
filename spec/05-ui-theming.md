# Spec 05 — UI, themes & bunny (normative)

## Two themes, one engine
Theme = content pool + presentation skin. The Kids theme is its own standalone game (workorder
D7): the menu opens with a prominent **Voksen / Barn** ("Adult" / "Kids") start choice that picks
which game to play. Still switchable from the main menu at any time; campaign progress is stored
per theme.

### Standard
- **Look:** aged parchment / museum desk. Deep sepia-brown background, parchment board frame,
  desaturated warm palette matching the card art (`assets/style.md`). Serif-leaning UI font for
  headings (system stack, no webfonts), high-contrast text.
- **Tone:** calm, elegant, adult-friendly. No cartoon sound effects; subtle paper/wood slide
  sounds.
- **Bunny role: discreet host.** Bunny appears ONLY in: main menu (small idle sprite), tutorial
  popups (as the speaker), and the win screen celebration (small animation). Never on or around
  the board during play.

### Kids
- **Look:** same layout, brighter palette, rounder corners, bigger buttons and text,
  thicker tile borders. Card art is the kids pool — bright, full-colour children's-book
  illustration (gouache/watercolour; see `assets/style.md`), friendlier subjects. This skin
  applies on the chapter/level select screens and in play; the **main menu is exempt** and keeps
  its fixed Standard look (T-089/DEC-119 — see §Screens 2).
- **Bunny role: prominent.** Bunny idles beside the board, reacts to correct placements
  (small hop) and celebrates wins (math-quest-style). Tutorial popups are chattier.
- Easier Help minigame (3 correct); grid capped at 4×4 (`spec/02-progression.md`). (The former
  under-board timeline strip assist was removed — see `spec/01-gameplay.md` §Assists, T-060.)

## Tile anatomy (both themes)
- Illustration fills the tile; a translucent parchment band at the bottom carries the localised
  **title** (HTML overlay, ellipsis forbidden). The band uses **one uniform font size and one
  fixed band height across every tile of a board** (no per-tile size jitter) — the size scales
  with the grid (large at 3×3, at the readability floor at 6×6) but is identical for all tiles of
  that board. Titles are authored **≤ 44 chars** so that at the raised floor the longest title
  still fits the portrait band at 6×6 / 360×740 without clipping. Full-length reading of any card
  is always available via tap-to-enlarge (the card detail view, T-066).
- Year overlay (when visible: tutorial, help reveal, win reveal) renders in a small corner
  cartouche.
- Settled marker per `spec/01-gameplay.md` — a **leaf-green laurel wreath inline in the title band**,
  immediately left of the title text (a SHAPE, never a bare green checkmark), sized and haloed to
  stay readable at 6×6 tile size on a phone (T-082 / DEC-109). The original faint sepia read
  brown-on-brown over the card art and failed criterion #9; T-090 moved it off the illustration
  into the opaque band so a busy sketch can no longer swallow it.
- Tiles must stay readable at 6×6 on a 360 px-wide phone: **minimum band font 11 px** with strong
  ink-on-parchment contrast, and the illustration must be recognisable at ~55 px — this is a hard
  requirement that feeds back into art prompts (bold compositions, single focal subject; see
  `assets/style.md`).
- Tap targets ≥ 44 px even at 6×6 (the tile itself is the target, so this holds).

## Icon-first UI (binding)
Buttons are **icons, not text** — follow the bunnys-math-quest pattern (clean inline-SVG
symbols, 44×44 px touch targets, `aria-label` for accessibility, no visible text labels on
buttons). Text appears in headings, popups and card overlays; never as long button captions.

## Viewport robustness (binding, T-096)
The design is **mobile-first portrait** and stays so — the game does NOT get a dedicated landscape
layout. But Android 16+ ignores the Play wrapper's portrait lock on large screens and the wrapper
runs **edge-to-edge**, so the portrait layout must *survive* being handed a landscape or free-form
window, and being painted behind the system bars:
- **Nothing is unreachable.** Every screen and overlay is scrollable when its content outgrows the
  viewport. A centred flex container that cannot scroll overflows its child at BOTH ends and the top
  becomes unreachable (`scrollTop` cannot go negative) — that shape is forbidden; overlays centre
  only while they fit (auto margins) or scroll internally.
- **Centred, never edge-hugging**, and never horizontally scrolling.
- **Safe areas.** The page opts into `viewport-fit=cover`, and every fixed/absolute chrome layer
  (splash, menu-family screens, game screen, overlays) pads itself with the `env(safe-area-inset-*)`
  values; the board's size budget subtracts them too, so no tile sits under a cutout or gesture bar.
- The **44 px touch minimum outranks fitting the viewport**: in a short window the board keeps its
  tile size and the document scrolls instead.

## Branding (binding)
The **Bluestar Games logo** ships in `assets/brand/`:
`bluestar-logo-on-dark-splash.png` on the loading/splash screen, and
`bluestar-logo-on-dark-menu.png` in the main-menu footer — same placement as math quest.
Both placements use a **dark** background, hence the `-on-dark-*` variants.
Logos are user-supplied brand assets: the autonomous loop never regenerates or restyles them.
The user may deliberately refresh the set (the 2026-06-17 refresh is approved; T-053) — the
files currently in `assets/brand/` are the approved set. **Light-background variants**
(`bluestar-logo-on-light{,-menu,-splash}.png`) are reserved for any future light-background
placement; they are registered (`provider:"manual"`) and wired only once the user supplies the
PNGs. No screen currently specifies a light-background logo placement, so none is wired today.

## Screens
1. **Splash** — Bluestar splash logo, app title. Shown on **every** start for
   `SPLASH_MS` ≈ 2200 ms (deliberately longer than bunnys-word-quest's 1.3 s; one tunable
   constant), fade-in/out, dismissible early by tap/click/key; reduced-motion ⇒ static
   logo, same duration. **The splash is the FIRST visible paint: board/menu/game UI stays
   hidden until the splash is dismissed.** (bunnys-word-quest has a flash-of-game-board
   bug here — an e2e MUST assert that no board/menu element is visible before or beneath
   the splash.) Tests skip via `window.BHQ_SKIP_SPLASH`.
1b. **Startup rules** — immediately after the splash, on **every** startup, the Rules
   overlay (the book-icon overlay from screen 5) opens automatically with one extra,
   localised **"don't show again" checkbox** (unchecked by default). Checking it persists
   the opt-out as a *setting* (settings namespace; it survives "reset progress" — it is a
   UI preference, not game progress). The rules remain reachable any time via the book
   icon; opened that way, the checkbox is absent.
2. **Menu** — modelled on the math quest menu screen: title header, then the prominent
   **Voksen / Barn** game choice (the active game is marked with `aria-pressed`; workorder D7).
   The menu itself keeps **one fixed look** — toggling Voksen/Barn changes only which game is
   selected, never the menu's background, font sizes or layout (T-089/DEC-119, which reverses the
   earlier live-menu-preview). The brighter Kids palette + size scaling apply only **after leaving
   the menu**: the chapter/level select screens and in play. Below the choice sits
   a vertical stack of icon-led mode cards (Campaign map icon, Daily calendar icon, Free play
   dice icon, Continue arrow when a game is in progress **for the currently selected Voksen/Barn
   mode** — flipping the choice hides a Continue that would resume the other pool's board, T-062),
   icon row for settings/locale, then the **bunny idle** standing directly above
   the Bluestar logo footer (T-093/DEC-123 moved the mascot down from under the
   title to sit immediately above the logo; play-test #1). Version string in small print — small + low-contrast, and it
   doubles as a hidden **level-jump** target: three quick clicks on it open the Chapter/Level
   select with every chapter + level reachable (a support/testing jump to ANY campaign level,
   the sibling games' version triple-tap, T-080). Unadvertised and off the tab order so a normal
   player never triggers it; the override is scoped to that one browse (leaving to the menu or
   into a level re-applies the linear unlock) and never rewrites saved progress. **In the DEMO
   build (spec/04 §Demo gate, T-095) this jump still respects the demo lock:** it lifts only the
   linear unlock, never the paywall — chapters 2+ stay locked behind the Play CTA.
3. **Chapter select** — 10 chapter cards with progress ring + stars.
4. **Level select** — within chapter, 10 nodes, linear unlock.
5. **Game** — board, move counter, chapter+level label, and an **icon HUD bar** above the board
   (math quest pattern) with exactly four buttons:
   - **Home** (house icon) → back to menu (confirm if mid-level).
   - **Restart** (circular-arrow icon) → reshuffle the current level to its start state
     (confirm dialog; move counter resets; same board, same seed).
   - **Rules** (book icon) → rules overlay: how to play, the chronological-order goal, the
     settled marker, the help minigame — short illustrated text from dicts.
   - **Help** (light-bulb icon — "a bright idea") → opens the Time Duel minigame
     (`spec/01-gameplay.md` §Assists). Optional small timer display (settings, off by default).
6. **Time Duel modal** — two large event cards side by side (image + title, NO year), prompt
   "Which came first?", progress dots (n of 5; kids 3), quit ✕ icon. Correct → brief laurel
   flash and next pair; wrong → gentle shake (+ reset of dots in Standard). On completion the
   modal closes and the board's year cartouches fade in for 5 seconds.
7. **Win** — year-reveal → timeline recap → stars/moves → next level.
8. **Settings** — language (da/en/de), theme, sound on/off, reduced motion, show settled-card
   laurel (two independent toggles: one for the slide puzzle, one for the linear/sort puzzle —
   default on; a UI preference, so it survives "reset progress"), reset progress (confirm
   dialog). Icon-led rows.

## Localisation
- All UI strings in `dict-da-dk.md`, `dict-en-us.md`, `dict-de-de.md` — markdown-table format
  identical to bunnys-math-quest (Meta + UI Strings tables), inlined at build time, with a sync
  test asserting identical key sets across the three files.
- Event titles/years come from the catalog, not dicts (`spec/03-content.md`).
- Locale default: browser language if supported, else en-US.

## Accessibility
- Full keyboard play (arrows/WASD + Enter on menus). Visible focus states.
- `prefers-reduced-motion` respected + explicit setting (disables slide/celebration animations,
  keeps instant state changes).
- Colour is never the only signal (settled marker has a shape, not just a tint).
- All interactive elements have `aria-label`s; the board announces moves via a polite live
  region ("Moon landing moved left").

## PWA / icons
- Same icon set pattern as math quest (192/512/maskable/apple-touch), manifest, installable.
  Icons are listed in `assets/assets.json` alongside cards.
