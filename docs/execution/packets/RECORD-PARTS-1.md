# RECORD-PARTS-1 — a part of a record page that an engine fills and the company places

Status: BUILDING
CI tier: pending full

RULE ZERO, the test: the block is the page layout a company already arranges, with one more kind of member, "What the system
knows"; yes, a company adds, names, narrows, moves and takes off such a part in Customize without us, on a type it made itself.
Base `8ff7509bbb`. Needs SMART-LIST-1's `contract(ENGINE-SOURCES)` (`bbedd49c96`), taken by merging that commit.

## Questions for the owner
None stops the work.

## Blocks that exist near this one
| Block | Answer | Why |
|---|---|---|
| `addLayoutRevision` (`customization/src/layout-revision.ts`) | WIDENED | it places, names and moves sections; a part is one more member of `order`. No new change kind |
| `LayoutBody.blocks` (`canonical-model/src/layout.ts`) | left | progress bar and tables of lines are fixed by the page's own base and must stay; a part may go |
| Reports, count cards, saved views | left | rows of many records on their own page; a part tells of ONE record. Both read `engine-sources.ts` |
| Fourteen hand-written panels of `renderSections` | absorbed, by slice | below |

## The contract
- A layout of a record page may hold `parts` and `partsOff`. A part: its ID, title, one to twelve `entries`, and the stages in which
  it shows. An entry: a source ID of `engine-sources.ts`, how it is shown (`sentence`, `table`, `figures`), its columns in order,
  each with the company's own word if it wants one, and a heading of its own.
- An engine declares its source there (`narrowedBy`: the column that names the record it is asked for) and answers for one record
  with rows, sentences, ways on and "not shown to you". The page knows a source by its ID alone.
- NOTHING ARRANGED: the default arrangement (data: `record-part-defaults.ts`) gives today's parts in today's order. No design
  changes a byte. The first edit of a part writes the defaults of that page into the layout as ordinary parts.
- An engine turned on LATER shows its default part at the end until the company places it or takes it off (`partsOff`): a new
  notice is never silent because a page was arranged before.
- A source that is gone (its engine turned off) makes the entry idle: nothing is drawn, no change of the design is refused.
- What a sentence of the engine says (left out, not shown, more than fits) is drawn with any columns: narrowing hides no notice.

## Doors that change
| Door | Change |
|---|---|
| `layout.ts` body, `layoutProblem` | `parts`, `partsOff`; each part one place in `order` |
| `layout-revision.ts` | edits `placePart`, `removePart`; `move` and `rename` take a part; same expectation digest |
| Surface reader rung, `layout-admission.ts` | an older reader refuses a design that holds parts |
| `customize-screen.ts`, `ai-draft-kinds.ts`, `render.ts` | the form, the assistant and the approver's words, one member |
| `staff_member_closed_part` | closed in the real sign-in (one migration, the function stated again from 0372) |
| `component-registry.ts` `renderSections`, `surface-runtime.ts` | one renderer keyed by the kind of part; panels deleted |

## Slices (hand-made panels of section B: 48 at the start)
1. Due; Ordered for this record; Held for this record; Who has it now; Changes. 2. Profit and loss with its tables; Charge so far;
Billed so far; Time. 3. Those of the rest without a button that an entry alone replaces.

## Conditions, and where other lanes meet
- When a part shows: the record's stage now; a condition on its values waits for the one language (SMART-LIST-1, point 16).
- Links out of "Ordered for this record" (order for this, let go) stay as ways on of the source until BUTTON-ACTS-1 has them.
- `packet/SCREENS-UPGRADE-1` changes how a record page LOOKS (`renderSections` neighbours); this packet WHAT stands on it.

## Figures by hand
Repair order: parts 120.00, time 80.00, invoiced 150.00: result -50.00; who may not see amounts reads the hours and that amounts
are not shown, never 0.00. Rental order: two units out, one back: two rows, titled "Still with the customer", above its lines.
