# GEDCOM X model usage

genscrape emits [GEDCOM X JSON](https://github.com/FamilySearch/gedcomx/blob/master/specifications/json-format-specification.md).
This document records which parts of the conceptual model, RS extensions, and
Records extensions the library actually uses.

The GEDCOM X JS RS and Records extensions are enabled in
`src/lib/gedx-extensions.js` (`GedcomX.enableRsExtensions()` and
`GedcomX.enableRecordsExtensions()`). Dedicated scrapers usually build a
smaller document. FamilySearch record and tree scrapers pass through the
source GEDCOM X and then add genscrape identifiers, principal flags, and
repository links.

## Document root

| Property | Usage |
| --- | --- |
| `persons` | Always present when a scraper finds data. |
| `relationships` | Present when the page names relatives that can be linked. |
| `sourceDescriptions` | Every successful scrape adds at least one source. |
| `agents` | Every successful scrape adds an agent for the website. |
| `description` | Points at the primary `SourceDescription` (`#1` or the FamilySearch description id). |

`src/lib/gedx-extensions.js` also adds helpers such as
`addSourceDescriptionToAll()`, which sets `description` and attaches a source
reference to every person and relationship already in the document.

## Persons

Scrapers populate the person fields the page actually provides:

- `id` — the identifier from the source site when one exists; otherwise a
  document-local id.
- `identifiers.genscrape` — a stable URI such as
  `genscrape://findagrave/memorial:65630115`. Person ids are not unique across
  sites, so this identifier is what consumers should use to compare records.
- `principal` — Records extension flag for the focus person. Most scrapers set
  it. Open Archives marriage records leave it unset because the page does not
  distinguish a single focus person. FamilySearch records may mark several
  principals in the source JSON; the record scraper keeps only the person
  matching the current URL.
- `names` — usually one name with `Given` / `Surname` parts. Some scrapers
  also emit `Prefix`, `Suffix`, or `Nickname`. When a site distinguishes name
  types, genscrape uses `http://gedcomx.org/BirthName` and
  `http://gedcomx.org/AlsoKnownAs` (Ancestry tree profiles, Find A Grave italic
  maiden names).
- `gender` — `http://gedcomx.org/Male` or `http://gedcomx.org/Female` when the
  page states it.
- `facts` — vital events and attributes listed below.
- `sources` — a reference to the document `SourceDescription`.

FamilySearch tree responses may also include RS fields such as `living`,
`display`, and `attribution`. Those values are preserved when the scraper
passes the FamilySearch JSON through.

## Names

Name parts used by scrapers:

- `http://gedcomx.org/Prefix`
- `http://gedcomx.org/Given`
- `http://gedcomx.org/Surname`
- `http://gedcomx.org/Suffix`
- `http://gedcomx.org/Nickname`

`GedcomX.Name.createFromString()` splits a display name into given name(s) and
one surname, and pulls a quoted nickname into a `Nickname` part.

## Facts

Fact types currently emitted by at least one scraper:

- Vital: `Birth`, `Christening`, `Baptism`, `Death`, `Burial`, `Cremation`,
  `Stillbirth`, `Funeral`
- Family: `Marriage`, `Divorce`, `MaritalStatus`
- Residence and migration: `Residence`, `Immigration`, `Emigration`, `Census`
- Other: `Occupation`, `Religion`, `Nationality`, `Ethnicity`, `Race`,
  `Education`, `MilitaryService`, `MilitaryAward`, `NationalId`,
  `PhysicalDescription`, `Adoption`, and the less common WeRelate event types
  mapped in `src/scrapers/werelate.js`

Dates and places are stored as `original` text. Some scrapers also set
`formal` when the page provides a year or ISO-like value.

## Relationships

- `http://gedcomx.org/ParentChild` — `person1` is the parent, `person2` is the
  child.
- `http://gedcomx.org/Couple` — spouses or partners. Marriage facts are
  attached to the couple when the page provides a marriage date or place.

thePeerage also maps adoptive, foster, and biological parent links onto
`ParentChild`. Sibling links are included as persons; many grave and memorial
scrapers do not create a sibling relationship because the page does not prove
shared parents.

## Sources and agents

Every document has a `SourceDescription` with:

- `about` — the page URL
- `titles` — the page title
- `citations` — a citation string for the scrape
- `repository` — `{ "resource": "#agent" }`

The matching `Agent` uses id `agent`, an English name for the website, and a
homepage resource.

FamilySearch record scrapes keep additional source descriptions from the
FamilySearch payload and point their `repository` at the genscrape agent.

## RS and Records extensions

Used pieces:

- Records: `Person.principal`; FamilySearch record `fields` are present in
  FamilySearch record output.
- RS: FamilySearch tree `display`, `attribution`, `living`, conclusion ids,
  and resource `links` are preserved when that JSON is passed through.
- genscrape does not currently emit Atom feeds or Records collections /
  record descriptors.

`src/lib/gedx-extensions.js` attempts to drop `fields` and `links` from the
shared serialization list, but FamilySearch fixtures still contain those
properties because the source objects keep them. Consumers of FamilySearch
scrapers should be prepared to see them.
