# Art direction — Bunny's History Quest

This file is prepended verbatim to every image prompt by the generating agent. It is the ONE
place the game's look lives. Reference screenshots (if the user has provided any) live in
`assets/reference/` — study them for tone and density before generating, but never copy a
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
A separate, bright **full-colour children's-book illustration** — NOT the adult sepia engraving.
Soft gouache / watercolour painting with gentle ink linework: warm, saturated but never neon
colours, rounded friendly shapes, open smiling faces, simple readable backgrounds. Think modern
picture-book / storybook plate: cheerful, inviting, full of colour. Still museum-quality in
craft (correct anatomy, perspective, period costume) but in a joyful kid register. Cheerful and
warm, never scary; no blood, no corpses, no menacing expressions.

## Palette
- **Standard pool:** sepia/umber ink on aged cream-parchment ground; allowed accent washes:
  muted ochre, dusty blue, faded brick red. AVOID here: pure white, neon or oversaturated
  colours, modern flat vector look, airbrush gradients, photorealism.
- **Kids pool:** bright, cheerful full colour — warm storybook palette (sunny yellows, leaf
  greens, sky blues, friendly reds and oranges), soft gouache/watercolour washes over gentle ink.
  Saturated and joyful but NOT neon, garish or fluorescent; no flat vector look, no airbrush
  gradients, no photorealism.

## Composition (every card)
- ONE clear focal subject filling most of the frame — these images must remain recognisable at
  55 px tile size. Bold silhouette, strong value contrast at the focal point.
- The event must be identifiable as THAT event: include the distinguishing visual anchors named
  in the per-asset prompt (specific landmark, vehicle, garment, document, pose).
- Historically plausible costume, technology, architecture and setting for the event's period.
- Square 1:1 plate, opaque background, full-bleed scene inside the drawn border.

## Consistency rules (apply to every asset)
- Within the **Standard pool**: same line weight family, same paper tone, same single warm light
  source (upper left) across the whole set. Within the **Kids pool**: a consistent bright
  storybook palette and the same soft gouache/watercolour technique across the whole kids set.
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

