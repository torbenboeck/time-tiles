# Art direction — Bunny's History Quest

This file is prepended verbatim to every image prompt by the generating agent. It is the ONE
place the game's look lives. Reference screenshots (if the user has provided any) live in
`art/reference/` — study them for tone and density before generating, but never copy a
composition 1:1.

## Medium & rendering (Standard card pool: world, science, art, national-*)
Highly detailed hand-drawn historical illustration in the style of late-19th-century book
engravings and the event cards of the classic strategy game *HistoryLine 1914-1918*: fine
pen-and-ink hatching and cross-hatching, sepia and warm grey ink on aged cream paper, subtle
paper grain. Confident, varied line weight; deep tonal range from near-black shadow hatching to
untouched paper highlights. A faint hand-drawn double-line border frames the image like a
collectible card plate. Museum-quality draughtsmanship — anatomy, perspective, drapery, rigging
and architecture must be CORRECT; this is the quality bar, reject sloppy results.

## Medium & rendering (Kids card pool: ids starting with `kids-`)
Same pen-and-ink sketch technique and sepia paper, but a gentler children's-book register:
softer, rounder linework, less dense hatching, friendly open faces, a touch of warm watercolour
tint (muted ochre, dusty blue, faded brick red) washed over the sepia drawing. Cheerful and
warm, never scary; no blood, no corpses, no menacing expressions.

## Palette
Sepia/umber ink on aged cream-parchment ground; allowed accent washes: muted ochre, dusty blue,
faded brick red (kids pool mainly). AVOID: pure white, neon or saturated colors, modern flat
vector look, airbrush gradients, photorealism.

## Composition (every card)
- ONE clear focal subject filling most of the frame — these images must remain recognisable at
  55 px tile size. Bold silhouette, strong value contrast at the focal point.
- The event must be identifiable as THAT event: include the distinguishing visual anchors named
  in the per-asset prompt (specific landmark, vehicle, garment, document, pose).
- Historically plausible costume, technology, architecture and setting for the event's period.
- Square 1:1 plate, opaque background, full-bleed scene inside the drawn border.

## Consistency rules (apply to every asset)
- Same line weight family, same paper tone, same single warm light source (upper left) across
  the whole set.
- People are dignified and realistic (standard pool) or warm and friendly (kids pool); no
  caricature of real historical persons.
- **Collective / crowd scenes are gender-mixed.** When an event depicts a group rather than one
  named historical person — elections, parliaments, senates and councils, treaty signings, the
  UN, assemblies, congregations, marches, courts, crowds — show a realistic mix of women and men;
  never an all-male cast. (A card centred on ONE specific documented person still depicts that
  person as they were.) This rule governs newly generated and not-yet-generated cards only;
  already-generated cards are left exactly as drawn and are NOT regenerated for it.
- No anachronisms (no modern items in pre-modern scenes).

## Negative constraints (hard)
- **ABSOLUTELY NO text, letters, numerals, dates, captions, signatures or watermarks in the
  image.** All wording is rendered by the game as an overlay. Any legible glyph = reject.
- No gore, no graphic violence or dead bodies (battle scenes show action and smoke, not
  carnage); kids pool additionally per its rules above.
- No photorealism, no 3D render look, no pixel art, no anime, no modern cartoon vector style.
- No borders with ornament text banners; the frame is plain double-line only.

