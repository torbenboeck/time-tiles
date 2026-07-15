# Spec 01 — Gameplay (normative)

## Board
- Square grid `n×n`, `n ∈ {3,4,5,6}`. `n²−1` tiles + exactly one empty cell.
- Each tile is one **event card**: illustration (WebP from `assets/cards/`) + HTML text overlay with
  the localised event title. The **year is hidden** on the tile except where
  `spec/02-progression.md` says otherwise (tutorial levels, help reveal, reveal on win).
- **Solved state:** events in strictly ascending chronological order in reading order
  (left→right, top→bottom), empty cell at bottom-right.
- A level's card set always has **strictly distinct years** (generator constraint, see
  `spec/03-content.md` §Sampling) so the solved order is unambiguous.

## Game types (T-068)
Two puzzle mechanics share the same board content, sampler, chapters and difficulty ladder — the
player picks one on the menu (game-type is a content-independent axis, orthogonal to the
Standard/Kids theme). On the menu the **sort (linear) puzzle sits first (left) and is the default**
on a fresh profile (T-081, decided 2026-07-15); the slide puzzle is the harder "(challenging)"
variant, second (right). The last-used game type — and theme — is persisted, so a relaunch returns
the player to what they were last playing. Everything below the §Game-types line (controls,
feedback, scoring, win, persistence) applies to **both** unless a bullet says otherwise.

- **Linear puzzle** (T-068, decided 2026-06-19; the default, T-081). The slide puzzle "made
  linear": the same `n²−1`
  event cards, **no empty cell**, laid out as a reading-order sequence (left→right, top→bottom in
  the same `n`-column board — a literal 1×N strip is unusable at 6×6 on a 360 px viewport, so the
  wrapping sequence preserves the ordering semantics while staying mobile-first; `[PROVISIONAL /
  REVISIT]` — card count and column layout are tunable). The player **swaps two cards** to sort the
  whole set into ascending chronological order; a card in its correct final position shows the same
  settled laurel as the slide type.
  - **Solved / distinct years:** identical to §Board — strictly ascending years in reading order,
    unambiguous by the distinct-years sampler constraint.
  - **Solvability:** trivially guaranteed — **any** permutation is sortable by swaps (no parity
    constraint). The seeded start state is a deterministic non-trivial scramble (never the solved
    permutation; `par` = minimum swaps to sort = `cards − cycles`).
  - **Controls:** **drag/swipe** one card onto another → swap them (touch + pointer). **Keyboard:**
    arrow keys move the focus between cards; Enter/Space **picks up** the focused card, then
    Enter/Space on a second card swaps them (Enter/Space on the picked card deselects). **Tap/click**
    opens the card detail view (read), exactly as in the slide type — reading never swaps.
  - **Determinism:** a pure function of `(levelNo, salt)` for the campaign, like the slide type, but
    seeded from a distinct string so a level's slide and linear scrambles differ.
- **Slide puzzle** (the classic n-puzzle described in this file; the "(challenging)" variant, second
  on the menu). One empty cell; tiles slide. Everything in §Board / §Controls / §Shuffling above is
  the slide type.

## Controls
- **Tap/click** a tile → opens its **card detail view** (a larger read of the illustration + full
  title; see `spec/05-ui-theming.md` §Tile anatomy, T-066). A tap **never moves a tile** — so a
  quick tap to read a card can't disturb the board (decided 2026-06-19; DEC-090).
- **Move inputs.** The former tap-to-move / row-column multi-slide affordance was replaced by the
  tap-to-read detail view (DEC-090); the slide puzzle moves by **swipe / drag / keyboard**:
  - **Swipe** (touch): a swipe on the board slides the tile adjacent to the empty cell in the swipe
    direction (same convention as the arrow keys). Primary mobile move input (T-059).
  - **Keyboard:** arrow keys / WASD move the tile that would slide *into* the empty cell from that
    direction. Standard n-puzzle convention; document in help.
  - **Drag** (pointer): the primary desktop-pointer move input (T-067). Grab a tile that shares the
    empty cell's row or column and drag it **toward the empty cell** to slide it in; a drag spanning
    several cells slides the whole line (same `slideTap` convention as the keyboard). Restricted to
    non-touch pointers (mouse/pen) — touch keeps using swipe, so a gesture is never applied twice. A
    drag shorter than the tap threshold is a **tap** → the card detail view, and a deliberate drag
    never opens that view, so moving and reading never collide.
- **Move animation.** However a move is triggered (swipe / drag / keyboard), the moved card(s)
  visibly **lift and travel** from the old cell to the new one rather than teleporting — a FLIP on
  the *same* reused tile node (no re-created illustration → no flash, T-069), so it applies equally
  to the slide puzzle and the sort (linear) variant. Under `prefers-reduced-motion` or the explicit
  reduced-motion setting the animation is **skipped** and the card appears at its new cell instantly
  (spec/05 §Accessibility). (T-084)

## Shuffling & solvability (hard invariants)
- Boards are produced by a **seeded random walk** of `S` single-tile moves backwards from the
  solved state (never undoing the immediately previous move). This guarantees solvability by
  construction. `S` is a difficulty knob (`spec/02-progression.md`).
- Additionally implement the **parity check** (`isSolvable(permutation, blankRow)`) and unit-test
  that every generated board passes it, across ≥1000 seeds per grid size.
- The shuffle must not terminate within 0 moves of solved; reject and re-walk if the resulting
  state is < `S/2` moves from solved by linear-conflict-augmented Manhattan estimate.

## Placement feedback
- A tile sitting in its **correct final cell** shows a "settled" marker: a **leaf-green laurel
  wreath in the title band** (inline, immediately left of the title text) + a slightly warmer card
  tone. This is what makes hidden-year play solvable with reasoning: the player gets positional
  confirmation as they work. (The laurel was originally a faint sepia, but at 6×6 tile size on a
  phone it read brown-on-brown over the sepia art and all but vanished — criterion #9 — so it was
  made a readable green with a light halo; T-082 / DEC-109. It was then moved off the illustration
  and into the opaque title band, beside the title, so a busy sketch can no longer swallow it;
  T-090.)
- Feedback is **always on** in v1 (both themes). A `feedback: off` knob may exist in code for
  future hard modes but is not surfaced in UI. `[PROVISIONAL — log if changed]`
- The marker must stay a laurel-wreath SHAPE that reads clearly at tile size without dominating the
  sketch aesthetic; the green tint is never the *only* signal (the warmer tone, accent border, and
  `— In place` aria-label carry it too) and it is never a bare green checkmark.

## Assists
- **Help (light-bulb button) — earned via the Time Duel minigame.** Tapping the light-bulb icon
  in the HUD opens a modal minigame (same modal mechanics as the math-quest quiz): two event
  cards from the active theme+locale pool are shown side by side (cards NOT on the current
  board, years hidden, gap ≥ 100 years standard / ≥ 300 years kids); the player taps the
  **earlier** one. Which side (left/right) hosts the earlier card is a **seeded coin-flip per
  question** (T-087) — the correct answer must not favour a fixed slot, or the duel can be won
  without reading. **5 correct placements** (Kids: **3**) win the help; a progress dots row
  shows n/5. A wrong answer resets progress to 0 (Standard) or simply doesn't count (Kids).
  The player can quit the minigame at any time (no penalty, no reward).
- **Help reward:** all years on the board are revealed for **5 seconds** (year cartouches fade
  in/out). Unlimited uses per level — the minigame itself is the cost — but any use forfeits
  the 3-star rating (below).
- **Timeline strip — REMOVED (T-060).** An earlier under-board mini-timeline (Kids + tutorial
  levels) was dropped because it confused players. The chronological recap now appears **only** on
  the win overlay (see §Win sequence). Do not re-introduce an in-play strip under the board.

## Scoring & stars
- **Par** = the shuffle walk length `S` (slide) / the minimum swaps to sort `cards − cycles`
  (linear) — known by construction in both. Stars per level:
  - ★★★ — solved with moves ≤ 1.6×S and 0 helps used.
  - ★★ — moves ≤ 2.5×S, any number of helps.
  - ★ — solved at all.
  Constants are tunable; keep them in one config object with these defaults.
- No timer pressure in v1 (timer display optional, never failing). Move counter always visible.

## Win sequence
1. Last tile slides in → brief settle animation.
2. **Year reveal:** all cards flip their year overlay visible, then the board animates into a
   horizontal **timeline recap** (cards in order with years) — the educational payoff moment.
3. Stars, move count, bunny celebration (per theme, `spec/05-ui-theming.md`), next-level CTA.

## Persistence
- `localStorage`: campaign progress (per theme!), stars, settings (locale, theme, sound,
  reduced motion), daily-puzzle completion log. Keys namespaced `bhq.*`. Standard and Kids
  campaign progress are tracked independently — and, per game type, the **slide** and **linear**
  campaigns keep **separate** progress / Continue / Start-over too (T-068; the axes multiply:
  theme × game-type). Continue is offered only for an in-memory board whose theme *and* game-type
  match the current menu selection.
