# Spec 05 — UI, themes & bunny (normative)

## Two themes, one engine
Theme = content pool + presentation skin. Switchable from the main menu at any time; campaign
progress is stored per theme.

### Standard
- **Look:** aged parchment / museum desk. Deep sepia-brown background, parchment board frame,
  desaturated warm palette matching the card art (`art/style.md`). Serif-leaning UI font for
  headings (system stack, no webfonts), high-contrast text.
- **Tone:** calm, elegant, adult-friendly. No cartoon sound effects; subtle paper/wood slide
  sounds.
- **Bunny role: discreet host.** Bunny appears ONLY in: main menu (small idle sprite), tutorial
  popups (as the speaker), and the win screen celebration (small animation). Never on or around
  the board during play.

### Kids
- **Look:** same layout, brighter warm palette, rounder corners, bigger buttons and text,
  thicker tile borders. Card art is the kids pool (same sketch technique, friendlier subjects).
- **Bunny role: prominent.** Bunny idles beside the board, reacts to correct placements
  (small hop) and celebrates wins (math-quest-style). Tutorial popups are chattier.
- Timeline strip assist on by default; unlimited peeks; grid capped at 4×4
  (`spec/02-progression.md`).

## Tile anatomy (both themes)
- Illustration fills the tile; a translucent parchment band at the bottom carries the localised
  **title** (HTML overlay, auto-shrinking font, max 2 lines, ellipsis forbidden — titles are
  authored ≤ 55 chars to fit).
- Year overlay (when visible: tutorial, peek, win reveal) renders in a small corner cartouche.
- Settled marker per `spec/01-gameplay.md` — subtle, sepia, no green checkmarks.
- Tiles must stay readable at 6×6 on a 360 px-wide phone: minimum font 10 px, and the
  illustration must be recognisable at ~55 px — this is a hard requirement that feeds back into
  art prompts (bold compositions, single focal subject; see `art/style.md`).
- Tap targets ≥ 44 px even at 6×6 (the tile itself is the target, so this holds).

## Screens
1. **Menu** — title, bunny, mode cards (Campaign/Daily/Free play), theme toggle, settings,
   locale switch, version string.
2. **Chapter select** — 10 chapter cards with progress ring + stars.
3. **Level select** — within chapter, 10 nodes, linear unlock.
4. **Game** — board, move counter, peek button (with remaining count), pause/menu, chapter+level
   label. Optional small timer display (settings, off by default).
5. **Win** — year-reveal → timeline recap → stars/moves → next level.
6. **Settings** — language (da/en/de), theme, sound on/off, reduced motion, reset progress
   (confirm dialog).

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
  Icons are listed in `art/assets.json` alongside cards.
