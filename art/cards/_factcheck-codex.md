# Codex side fact-check log

Rows here are append-only during parallel image generation. The user will merge them into
`docs/factcheck-report.md` later.

## Discrepancies

| Event id | Field | Catalog value | Correct value + evidence | Status |
|---|---|---|---|---|
| world-003 | scene | Ancient Greek runners sprinting naked at Olympia in 776 BC | First recorded Olympics in 776 BC is conventional, but naked competition is generally placed later, around 720 BC/Orsippus; depict first stadion runners clothed or otherwise non-explicit. | RESOLVED (catalog fixed 2026-06-18) |
| world-006 | year/title | c. 221 BC / Building of the Great Wall of China begins | Earlier Chinese wall-building dates to the Spring and Autumn/Warring States periods; Qin after 221 BC connected and extended existing northern walls rather than beginning the Great Wall tradition. | RESOLVED (catalog fixed 2026-06-18) |
| world-014 | title.da | Magna Carta underskrives | Magna Carta was sealed by King John in 1215, not signed; use Danish wording equivalent to "forsegles" / "besegles". | RESOLVED (catalog fixed 2026-06-18) |
| world-016 | scene | Medieval harbour scene includes a plague doctor figure | The Black Death reaching Europe in 1347 is sound, but the beaked plague-doctor costume is early modern/17th-century, not a medieval Black Death visual anchor; remove it. | RESOLVED (catalog fixed 2026-06-18) |
| world-019 | scene | Martin Luther nailing a parchment of theses to the Castle Church door | The 1517 theses are sound, but the dramatic nailing/posting scene is historically disputed and rests on later tradition; use a safer scene such as Luther sending the theses/printing or explicitly mark the door-posting as traditional. | RESOLVED (catalog fixed 2026-06-18) |
| world-028 | year/title/scene | 1833 / Slavery is abolished in the British Empire / freed people celebrating emancipation | 1833 is the Slavery Abolition Act's royal assent; the act commenced 1 Aug 1834 and full emancipation followed in 1838 after apprenticeship. Retitle as the Act passes in 1833, or move emancipation celebration to 1834/1838. | RESOLVED (catalog fixed 2026-06-18) |
| world-043 | scene | Tricolour hoisted over Red Fort at midnight with Gandhi's spinning wheel motif on banners | India gained independence on 15 Aug 1947, but the Red Fort flag-hoisting is not the midnight transfer scene, and the adopted national flag used the Ashoka Chakra rather than Gandhi's charkha/spinning wheel. | RESOLVED (catalog fixed 2026-06-18) |
| science-001 | title/year | c. 105 / Paper is invented in China | Paper existed in China before 105 CE; Cai Lun is traditionally credited with improving/presenting a papermaking process in 105. Retitle to Cai Lun improves papermaking or adjust event framing. | RESOLVED (catalog fixed 2026-06-18) |
| science-015 | title/scene | "sends radio across the Atlantic" 1901 | The 1901 Signal-Hill reception is a famous but disputed claim; reframed as Marconi PIONEERING transatlantic radio and the scene as the experiment apparatus (not the contested reception). | RESOLVED (catalog reframed 2026-06-22) |
| national-en-020 | scene | new flag at the 1 Jan 1901 federation | The winning Australian flag design was announced/first flown 3 Sept 1901, after the 1 Jan federation; the flag anchor was removed from the catalog scene. | RESOLVED (catalog fixed 2026-06-22) |
| kids-015 | scene | Penguins watching explorers at the South Pole in 1911 | Penguins do not live at the inland South Pole; keep the 1911 Amundsen/South Pole scene but remove penguins or move wildlife to a coastal Antarctic scene. | RESOLVED (catalog fixed 2026-06-22) |
| kids-015 | scene | (superseded — catalog already penguin-free) | Fur-clad explorers and happy sled dogs planting a flag on a vast white snowfield under a pale sun, a tent and skis nearby, penguins watching from afar | Current catalog still depicts penguins at the inland South Pole; penguins are coastal Antarctic wildlife and do not live at the South Pole. Remove penguins or move wildlife to a coastal Antarctic scene before generating. | RESOLVED (catalog fixed 2026-06-22) |
| kids-025 | generation | The first long cartoon film / fairy-tale cinema screen scene | Built-in image generation rejected two text-free generic prompts for this card; needs catalog/prompt adjustment before generation. | RESOLVED (catalog fixed 2026-06-22) |

## Verified events

world-001
world-002
world-004
world-005
world-007
world-008
world-009
world-010
world-011
world-012
world-013
world-015
world-017
world-018
world-020
world-021
world-022
world-023
world-024
world-025
world-026
world-027
world-029
world-030
world-031
world-032
world-033
world-034
world-035
world-036
world-037
world-038
world-039
world-040
world-041
world-042
world-044
world-045
world-046
world-047
world-048
world-049
world-050
science-002
science-003
science-004
science-005
science-006
science-007
science-008
science-009
science-010
science-011
science-012
science-013
science-014
science-016
science-017
science-018
science-019
science-020
science-021
science-022
science-023
science-024
science-025
science-026
science-027
science-028
science-029
science-030
science-031
science-032
| science-037 | title/scene | Trotula writes on women's medicine in Salerno; scene depicts Trotula as a named physician teaching | Historical evidence distinguishes Trota of Salerno, a 12th-century woman practitioner, from the later/collective Trotula textual tradition; retitle as Trota writes/practises women's medicine or frame as the Trotula texts. | RESOLVED (catalog fixed 2026-06-18) |
science-033
science-034
science-035
science-036
| science-041 | title/scene | Ada Lovelace writes the first program; scene shows tables of figures | Lovelace's 1843 Note G is commonly called the first published computer program, but Babbage had earlier unpublished programs; retitle to first published program/algorithm. Scene must also avoid numeral tables under no-text art rules. | RESOLVED (catalog fixed 2026-06-18) |
science-038
science-039
science-040
science-042
science-043
science-044
science-045
science-046
science-047
science-048
science-049
science-050
art-001
art-002
art-003
art-004
art-005
art-006
art-007
art-008
art-009
art-010
| art-011 | scene | Michelangelo adding final touches near the Creation of Adam | Built-in image generation repeatedly safety-blocks the Sistine/Creation scene; catalog art prompt needs a safer non-figure chapel-ceiling formulation before generation. | RESOLVED (catalog fixed 2026-06-18) |
art-012
art-013
art-014
art-011
art-015
art-016
art-017
art-018
art-019
art-020
art-021
art-022
art-023
art-024
art-025
| art-032 | year/title/scene | 1818 exact / Mary Shelley writes Frankenstein / writing on a stormy night | Frankenstein was begun in 1816 and first published in 1818; retitle to publishes Frankenstein in 1818 or move the writing scene to 1816. | RESOLVED (catalog fixed 2026-06-18) |
art-026
art-027
art-028
art-029
art-030
art-031
art-033
art-034
art-035
art-036
| national-da-018 | scene | 1835 first fairy tales with mermaid, tin soldier and swan silhouettes | The 1835 first booklet predates The Little Mermaid (1837), The Steadfast Tin Soldier (1838), and The Ugly Duckling (1843); replace anchors with 1835 tales such as the tinderbox, Little Claus and Big Claus, Princess and the Pea, or Little Ida's Flowers. | RESOLVED (catalog fixed 2026-06-18) |
national-da-001
national-da-002
national-da-003
national-da-004
national-da-005
national-da-006
national-da-007
national-da-008
national-da-009
national-da-010
national-da-011
national-da-012
national-da-013
national-da-014
national-da-015
national-da-016
national-da-017
national-da-019
national-da-020
national-da-021
national-da-022
national-da-023
national-da-024
national-da-025
national-da-026
national-da-027
national-da-028
national-da-029
national-da-030
| national-de-005 | title/scene | 1522 Luther translates the Bible at Wartburg | Luther translated the New Testament at Wartburg and it was published in 1522; the complete Luther Bible was published in 1534. Retitle/scene to New Testament for 1522 or move full Bible to 1534. | RESOLVED (catalog fixed 2026-06-18) |
| national-de-029 | scene | German women casting ballots for the first time at a polling station in 1918 | German women received suffrage in 1918, but the first national election in which women voted was 19 January 1919; change scene to suffrage decree/celeb
