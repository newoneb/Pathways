# Aheadways: design system

Brand source: Eli's Aheadways brand guidelines v1.0 (D-071). Where this file and the guidelines differ,
the guidelines win.

## World
A data page set in the brand: an Ivory ground, Evergreen headings and rules, bold Inter headlines with a
standfirst, ruled tables with tabular figures, and notes at the foot of every table, the way financial
statements carry footnotes. The privacy rules are those notes. One Evergreen band, the footer, carries
the ivory wordmark and the primary line, "There is more than one way forward." Growth appears only on
Evergreen.

Rejected defaults: the SaaS dashboard (cards, KPI tiles, gradients) and its opposite, the dark terminal
costume.

## Tokens (app/globals.css)
| Token | Value | Use |
|---|---|---|
| paper | #f4f1e9 | Ivory: page ground |
| card | #fcfbf7 | fields, lifted surfaces |
| ink | #173d32 | Evergreen: headings, buttons, heavy rules, the wordmark |
| body | #202823 | Charcoal: running text |
| ink-2 | #52665c | Muted: secondary text (5.4:1 on Ivory) |
| rule | #d8d3c3 | hairlines |
| line / line-strong | #b8b3a2 / #8c8878 | field borders, hover |
| accent | #173d32 | our verified data: bars, links, focus |
| accent-tint / accent-line | #e6edcb / #b9c98b | highlighted rows, unlock notes (Growth on Ivory) |
| growth | #c5df83 | accents on Evergreen only (1.3:1 on Ivory, 8.2:1 on Evergreen) |
| on-ink-2 | #c3c9c1 | secondary text on Evergreen (7.1:1) |
| census | #4b6283 | U.S. Census Bureau figures only |
| census-tint | #edf1f6 | Census panels |
| alert | #a93a1c | errors |

Radius: 2px on controls, none on tables and sections. Shadows: only on the open autocomplete list.

## Type
- Inter (variable weight 100–900 and optical size 14–32, OFL, self-hosted in `app/fonts`) for
  everything, as the guidelines ask. Headlines bold (h1, h2 700; `.display` 750) with tight tracking;
  the optical size switches to the display cut on its own at large sizes. Body 400.
- Scale: display clamp(2.5rem, 6vw, 4.25rem) · h1 clamp(2rem, 4.5vw, 3rem) · h2 1.5rem · h3 1.0625rem
  600 · body 1rem/1.6 · small 0.875rem · note 0.8125rem.
- Tables use tabular, lining figures and sentence-case column heads. Headings balance; body wraps
  pretty. Measure ≤ 68ch.

## Brand marks (public/brand)
- Compact lockup in navigation and narrow layouts, never under 160px wide (the masthead is 160px on
  phones); the wide lockup for marketing and hero placements. Below 160px, the standalone arrow.
- The wordmark is the supplied lettering traced to SVG; never retype it or change its spacing. The
  arrow is a fixed 45° northeast shape with sharp corners: no rotation, skew, rounding, outlines,
  shadows, gradients or effects. Clear space: at least one arrow stroke.
- The arrow on Evergreen is the favicon, app icon and avatar. The kit's arrow pattern is the default
  link preview.

## Components
- Masthead: compact wordmark left, section links, one Evergreen button ("Add your path"), 1px Evergreen
  rule below. On phones the sign-in link sits in the menu row.
- Footer: the Evergreen band. Ivory wordmark and primary line, the privacy promise, data credits, links
  underlined in Growth.
- Section head: 2px Evergreen rule above a bold h2.
- League table (`Distribution`): rank, destination, a 6px Evergreen bar, share, people band; hairline
  rows; notes beneath with superscript markers linking to /privacy#notes.
- Lock note: Growth tint, full border, sentence plus link. Never a side stripe.
- Facts: a ruled two-column definition list, not tiles.
- Census panel: census tint, full border, source line.
- Forms: visible labels above fields, 1px line border, 2px radius, Evergreen focus with a Growth halo,
  errors in alert under the field.
- Card images (share links, Wrapped, Plan B reports): the brand's social card. Evergreen ground, Ivory
  type, Growth numbers and arrow, the wordmark top left, Inter inlined in the server code.

## Motion
One authored moment: league-table bars draw from zero once on load (700ms, expo-out, 40ms stagger).
Nothing animates on scroll. Under reduced motion, bars are static.

## Never
Eyebrow labels above headings, card grids as page structure, nested boxes, pills as navigation, gradient
text, side-stripe borders, emoji as icons, italic display type, Growth on Ivory, a retyped or altered
wordmark, effects on the arrow.
