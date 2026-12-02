# Exits: design system

## World
A financial newspaper's data desk crossed with the league table. Pages read like a well-set
data page in the business section: a masthead, serif headlines with a standfirst, ruled tables
with tabular figures, and notes at the foot of every table, the way financial statements carry
footnotes. The privacy rules are those notes.

Rejected defaults: the SaaS dashboard (cards, KPI tiles, gradients, Inter) and its opposite,
the dark terminal costume.

## Tokens (app/globals.css)
| Token | Value | Use |
|---|---|---|
| paper | #fbfbf8 | page ground |
| ink | #121416 | text, heavy rules, primary buttons |
| ink-2 | #4a4f57 | secondary text (7.9:1 on paper) |
| rule | #d9d9d3 | hairlines |
| accent | #0d6b4e | ledger green: our verified data, links, focus |
| accent-tint | #e8f2ed | highlighted rows, unlock notes |
| census | #4b6283 | U.S. Census Bureau figures only |
| census-tint | #edf1f6 | Census panels |
| alert | #a93a1c | errors |

Radius: 2px on controls, none on tables and sections. Shadows: only on the open autocomplete list.

## Type
- Serif: Newsreader (variable, OFL), headlines, standfirsts on home, display numbers.
- Sans: Libre Franklin (variable, OFL), everything else: UI, labels, tables, body. The face of
  newspaper chart labels.
- Scale: display clamp(2.5rem, 6vw, 4.25rem) · h1 clamp(2rem, 4.5vw, 3rem) · h2 1.5rem serif ·
  h3 1.0625rem sans 600 · body 1rem/1.6 · small 0.875rem · note 0.8125rem.
- Tables use tabular, lining figures. Headings balance; body wraps pretty. Measure ≤ 68ch.

## Components
- Masthead: wordmark left, section links, one ink button ("Add your path"), 1px ink rule below.
- Section head: 2px ink rule above a serif h2.
- League table (`Distribution`): rank, destination, a 6px green bar, share, people band; hairline
  rows; notes beneath with superscript markers linking to /privacy#notes.
- Lock note: tint box, full border, sentence plus link. Never a side stripe.
- Facts: a ruled two-column definition list, not tiles.
- Census panel: census tint, full border, source line.
- Forms: visible labels above fields, 1px rule border, 2px radius, green focus ring, errors in
  alert under the field.

## Motion
One authored moment: league-table bars draw from zero once on load (700ms, expo-out, 40ms
stagger). Nothing animates on scroll. Under reduced motion, bars are static.

## Never
Eyebrow labels above headings, card grids as page structure, nested boxes, pills as navigation,
gradient text, side-stripe borders, emoji as icons, italic display serif, beige grounds.
