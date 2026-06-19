# Codex side fact-check log

Rows here are append-only during parallel image generation. The user will merge them into
`docs/factcheck-report.md` later.

## Discrepancies

| Event id | Field | Catalog value | Correct value + evidence | Status |
|---|---|---|---|---|
| world-003 | scene | Ancient Greek runners sprinting naked at Olympia in 776 BC | First recorded Olympics in 776 BC is conventional, but naked competition is generally placed later, around 720 BC/Orsippus; depict first stadion runners clothed or otherwise non-explicit. | OPEN |
| world-006 | year/title | c. 221 BC / Building of the Great Wall of China begins | Earlier Chinese wall-building dates to the Spring and Autumn/Warring States periods; Qin after 221 BC connected and extended existing northern walls rather than beginning the Great Wall tradition. | OPEN |
| world-014 | title.da | Magna Carta underskrives | Magna Carta was sealed by King John in 1215, not signed; use Danish wording equivalent to "forsegles" / "besegles". | OPEN |
| world-016 | scene | Medieval harbour scene includes a plague doctor figure | The Black Death reaching Europe in 1347 is sound, but the beaked plague-doctor costume is early modern/17th-century, not a medieval Black Death visual anchor; remove it. | OPEN |
| world-019 | scene | Martin Luther nailing a parchment of theses to the Castle Church door | The 1517 theses are sound, but the dramatic nailing/posting scene is historically disputed and rests on later tradition; use a safer scene such as Luther sending the theses/printing or explicitly mark the door-posting as traditional. | OPEN |
| world-028 | year/title/scene | 1833 / Slavery is abolished in the British Empire / freed people celebrating emancipation | 1833 is the Slavery Abolition Act's royal assent; the act commenced 1 Aug 1834 and full emancipation followed in 1838 after apprenticeship. Retitle as the Act passes in 1833, or move emancipation celebration to 1834/1838. | OPEN |
| world-043 | scene | Tricolour hoisted over Red Fort at midnight with Gandhi's spinning wheel motif on banners | India gained independence on 15 Aug 1947, but the Red Fort flag-hoisting is not the midnight transfer scene, and the adopted national flag used the Ashoka Chakra rather than Gandhi's charkha/spinning wheel. | OPEN |
| science-001 | title/year | c. 105 / Paper is invented in China | Paper existed in China before 105 CE; Cai Lun is traditionally credited with improving/presenting a papermaking process in 105. Retitle to Cai Lun improves papermaking or adjust event framing. | OPEN |
| science-015 | title/scene | Marconi sends radio across the Atlantic / receiving a transatlantic signal in 1901 | Marconi's 12 Dec 1901 Signal Hill claim is historically famous but remains disputed; title/scene should either frame it as Marconi claims/announces the first transatlantic wireless signal or use a less disputed later regular service. | OPEN |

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
| science-037 | title/scene | Trotula writes on women's medicine in Salerno; scene depicts Trotula as a named physician teaching | Historical evidence distinguishes Trota of Salerno, a 12th-century woman practitioner, from the later/collective Trotula textual tradition; retitle as Trota writes/practises women's medicine or frame as the Trotula texts. | OPEN |
science-033
science-034
science-035
science-036
| science-041 | title/scene | Ada Lovelace writes the first program; scene shows tables of figures | Lovelace's 1843 Note G is commonly called the first published computer program, but Babbage had earlier unpublished programs; retitle to first published program/algorithm. Scene must also avoid numeral tables under no-text art rules. | OPEN |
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
| art-011 | scene | Michelangelo adding final touches near the Creation of Adam | Built-in image generation repeatedly safety-blocks the Sistine/Creation scene; catalog art prompt needs a safer non-figure chapel-ceiling formulation before generation. | OPEN |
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
| art-032 | year/title/scene | 1818 exact / Mary Shelley writes Frankenstein / writing on a stormy night | Frankenstein was begun in 1816 and first published in 1818; retitle to publishes Frankenstein in 1818 or move the writing scene to 1816. | OPEN |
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
| national-da-018 | scene | 1835 first fairy tales with mermaid, tin soldier and swan silhouettes | The 1835 first booklet predates The Little Mermaid (1837), The Steadfast Tin Soldier (1838), and The Ugly Duckling (1843); replace anchors with 1835 tales such as the tinderbox, Little Claus and Big Claus, Princess and the Pea, or Little Ida's Flowers. | OPEN |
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
| national-de-005 | title/scene | 1522 Luther translates the Bible at Wartburg | Luther translated the New Testament at Wartburg and it was published in 1522; the complete Luther Bible was published in 1534. Retitle/scene to New Testament for 1522 or move full Bible to 1534. | OPEN |
| national-de-029 | scene | German women casting ballots for the first time at a polling station in 1918 | German women received suffrage in 1918, but the first national election in which women voted was 19 January 1919; change scene to suffrage decree/celebration in 1918 or year to 1919 voting. | OPEN |
| national-de-021 | scene | officials signing founding documents under two different flags in Bonn and East Berlin | The FRG and GDR were both founded in 1949, but East and West Germany used identical black-red-gold national flags until the GDR added its emblem on 1 October 1959; remove the distinct-flag contrast or move that visual anchor later. | OPEN |
| national-en-020 | scene | the new flag rising over a vast summer crowd at the 1 January 1901 Australian Commonwealth inauguration | Australia federated on 1 January 1901, but the winning national flag design was announced and first flown on 3 September 1901; remove the new-flag anchor from the federation ceremony or move the flag scene later. | OPEN |
national-de-001
national-de-002
national-de-003
national-de-004
national-de-006
national-de-007
national-de-008
national-de-009
national-de-010
national-de-011
national-de-012
national-de-013
national-de-014
national-de-015
national-de-016
national-de-017
national-de-018
national-de-019
national-de-020
national-de-022
national-de-023
national-de-024
national-de-025
national-de-026
national-de-027
national-de-028
national-de-030
national-de-031
national-en-001
national-en-002
national-en-003
national-en-004
national-en-005
national-en-006
national-en-007
national-en-008
national-en-009
national-en-010
national-en-011
national-en-012
national-en-013
national-en-014
national-en-015
national-en-016
national-en-017
national-en-018
national-en-019
national-en-021
national-en-022
national-en-023
national-en-024
national-en-025
national-en-026
nature-001
nature-002
nature-003
nature-004
