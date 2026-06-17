# Work order — Gender balance + "Nature/Deep Time" category

Status: agreed in session 2026-06-16. Existing 220 cards are NOT regenerated. All changes are
additive. Implement via the Ralph loop (tests + Claude review + local commit on the host).

## Decisions
- D1 — Balance by addition. Keep every existing event/card. Add new woman-led events so each
  category's specific-male events are matched by specific-female ones. Target: full 1:1 (+54).
- D2 — Neutral cards stay neutral. No existing card is gender-forced. Neutral = either
  no-people (gender-less) or a collective/crowd shown with BOTH women and men.
- D3 — Collective scenes are mixed. New art/style.md rule: elections, parliaments, treaties,
  the UN, congregations etc. depict a realistic mix of women and men (applies to new + not-yet-
  generated existing cards; the 6 already-generated world collectives are left as drawn).
- D4 — New "nature" category (Deep Time). Standard-pool, its own chapter; ~10 gender-less
  deep-time wonder cards (Big Bang -> first humans). Ordering the eras is the puzzle.
- D5 — +5 deep-time wonders for the kids pool (kid-friendly, gender-less).
- D6 — Deep-time year format. Extend the year formatter + dicts to render
  "X billion / X million years ago" (new precision), unit-tested.

## New woman-led events (54) — figure = the documented woman
Add to existing per-category files with next free ids; localize titles da/en/de; scene centers
the woman; years canonical (Codex re-fact-checks).

### science (+15) science-036..050
Hypatia, mathematics, Alexandria (c.400); Trotula, women's medicine, Salerno (c.1100); Émilie du
Châtelet explains Newton (1749); Caroline Herschel discovers a comet (1786); Mary Anning, first
ichthyosaur (1811); Ada Lovelace, first program (1843); Marie Curie discovers radium (1898);
Henrietta Leavitt period–luminosity (1912); Emmy Noether's theorem (1918); Cecilia Payne: what
stars are made of (1925); Lise Meitner explains fission (1939); Rosalind Franklin Photo 51 (1952);
Jane Goodall and the chimpanzees (1960); Katherine Johnson charts first US spaceflight (1961);
Jocelyn Bell Burnell discovers pulsars (1967)

### art (+11) art-026..036
Sappho (c.600 BC); Hildegard von Bingen (c.1150); Christine de Pizan, City of Ladies (1405);
Sofonisba Anguissola, court painter (c.1560); Artemisia Gentileschi paints Judith (c.1620); Jane
Austen, Pride and Prejudice (1813); Mary Shelley, Frankenstein (1818); Berthe Morisot, Impressionism
(1874); Virginia Woolf, Mrs Dalloway (1925); Frida Kahlo (1939); Martha Graham (1944)

### world (+11) world-051..061
Hatshepsut, pharaoh (c.1470 BC); Cleopatra, queen of Egypt (51 BC); Empress Theodora (527); Wu
Zetian, empress of China (690); Joan of Arc at Orléans (1429); Isabella I of Castile (1474);
Catherine the Great (1762); Women's March on Versailles (1789); Harriet Tubman (c.1850); Eleanor
Roosevelt and human rights (1948); Indira Gandhi, first woman PM (1966)

### national-da (+5) national-da-026..030
Leonora Christina, Jammers Minde (1674); Mathilde Fibiger (1851); Natalie Zahle, girls' education
(1852); Nina Bang, first female cabinet minister (1924); Karen Blixen, Out of Africa (1937)

### national-de (+6) national-de-026..031
Katharina von Bora (1525); Clara Schumann (1838); Käthe Kollwitz (c.1900); German women win the vote
(1918); Rosa Luxemburg (1919); Sophie Scholl & the White Rose (1943)

### national-en (+1) national-en-026
Rosa Parks and the bus boycott (1955)

### kids (+5) kids-036..040
Sacagawea guides the expedition (1805); Florence Nightingale (1854); Helen Keller (1887); Amelia
Earhart (1932); Junko Tabei, first woman atop Everest (1975)

## Deep-time wonders (15) — figure = none (gender-less, no people)
### nature (new standard category) nature-001..010
Big Bang (~13.8 bya); first stars & galaxies (~13.4 bya); Sun & Earth form (~4.6 bya); first life in
the sea (~3.7 bya); oxygen fills the air (~2.4 bya); Cambrian explosion (~540 mya); life moves onto
land (~430 mya); age of dinosaurs begins (~230 mya); first mammals (~210 mya); first flowers (~130 mya)

### kids deep-time kids-041..045
Big Bang (kid version); first tiny life in the oceans; giant dinosaurs roam; first furry mammals;
first humans make fire   (kids already has: dinosaurs disappear 66 mya, Ice-Age mammoths)

## Implementation tasks (queue ahead of the held image batch)
- T-A  Add the 54 woman-led events to data/events/*.json (da/en/de + scenes); regenerate
  art/assets.json; create placeholders. dict-sync green; years strictly distinct per category.
- T-B  Create the nature category: spec/03 (schema/category), spec/02 (a "Dawn of Time" chapter +
  band), localized category name, pool logic, manifest generator, validate-assets. Add 10 nature
  events. Kids-pool isolation preserved.
- T-C  Engine deep-time year format: render billions/millions of years (localized da/en/de) via a
  new precision; unit tests. Engine stays DOM-free/deterministic.
- T-D  Add the 5 kids deep-time events (kids-041..045).
- T-E  art/style.md: collective/crowd events depict both women and men (D3).
- T-F  Art generation for all new cards via Codex built-in generation (NEVER user API keys): the 54
  woman-led cards center the woman; the 15 deep-time cards are no-people. 1024x1024 opaque, no baked
  text, fact-check first. Existing 220 untouched.

## Invariants (CLAUDE.md / spec)
Determinism + solvability; catalog years fact-checked & strictly distinct in a level; no baked-in
text; kids-pool isolation; trilingual dict-sync; image generation by Codex itself (no user API keys).
Never commit red; Claude-review (DEC-063) before commit.

## Kids standalone game (decided 2026-06-16)
- D7 — Kids is its own game. Menu start choice "Voksen" / "Barn"; the child game is fully playable
  on its own.
- D8 — 4 kid themes (categories): Natur & dyr, Opfindelser, Oldtid & eventyr, Rumfart. Redistribute
  the existing 35 kids cards into these; the +5 women (kids-036..040) and +5 deep-time
  (kids-041..045) fold in too. Add new kid events to ~20-25 per theme (~80-100 total) — sized for
  fresh replay (the seeded board generator already randomizes selection; more cards = more variety).
- D9 — Kids art style is colorful: update art/style.md kids sub-style to bright, full-color
  children's-book illustration (gouache/watercolour, friendly), NOT the adult sepia engraving. All
  kids cards are still placeholders (ungenerated), so they generate colorful from the start — no redo.
- D10 — Folder organization: art moves to per-pool folders (e.g. art/cards/standard/<id>.png and
  art/cards/kids/<theme>/<id>.png). Changes manifest paths -> manifest generator + game refs +
  validate-assets update to match (Ralph); Codex then writes/moves files to the new paths. Nothing
  is deleted.

## Tasks — kids game + folders (after T-043..T-047)
- T-048  Kids art style -> colorful (art/style.md kids section); adult sepia unchanged.
- T-049  Menu Voksen/Barn choice + kids standalone wiring: spec/05 (menu), spec/02 (kids theme
  progression), pool/level logic, dict labels da/en/de. Kids-pool isolation preserved; determinism
  + solvability green.
- T-050  Define the 4 kid themes; map existing 35 kids cards into them; author new kid events to
  ~20-25/theme (content supplied in batches); regenerate manifest; placeholders. dict-sync + validate green.
- T-051  Folder reorg: per-pool art folders; update manifest paths + game refs + validate; Codex
  places files. Nothing deleted.
