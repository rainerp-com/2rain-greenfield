# OUTSIDE-1-JOIN — the outside pages, the door, the visitor, the price of time and the company's own pages, joined

Status: BUILDING
CI tier: pull request
Branch `packet/OUTSIDE-1-JOIN` from `packet/PAGES-1` 0f71c9a626. Critical: money, outside access, company separation. **Everything for outsiders stays closed:**
no password, process, page or address, and the installer's word `outsideDoor` is stored for no company, also not in a seed or the demo.
**RULE ZERO. Which blocks make this, and can a company build the same without us?** The join adds no block, page or engine. The pages are the blocks of PAGES-1 and OUTSIDE-1; the proofs are on made-up types.

## Heads in it (merged as merges, in this order)
batch 286 `8362754479` · PAGES-1 as built `c563d73d57` · OUTSIDE-1-VISITOR (the door in it) `9ad58de98c` · batch 286 again `5402467863` · the visitor as built `9ac35638e0` ·
OUTSIDE-1-PRICE `f93ef867be` · COST-FOLLOW-1 `2728ffd23e` (asked for by the third FOR THE LANE note). Not in it: `packet/DATES-PRICE-1`, `packet/OUTSIDE-1-PICTURES`.

## Steps of OUTSIDE-1.md section 11
The outside page takes `outsidePartSchema`, `partsStandOnce`, `pagePartKey` and the form of `page-form.ts`; its own union, spelling, layouts and form are gone. Our limits stay (32, 16, 8, 4,000),
and so do `outsidePageProblem` and `outsidePartChoices`. **Proof:** `outside-page-stored.test.ts`: three kinds written by hand, with bytes and digests taken on 9ad58de98c, before the move.

## Conflicts that were more than two lists
| Place | How it was settled |
|---|---|
| `surface-runtime.ts`, start of a page (PAGES-1, 286) | The frame is asked first, then a scan, then the company's own page, then an address that starts a button. A list piece takes no scan and starts nothing. |
| `app-server.ts` `writeHtml` (PAGES-1, 286) | First what a frame changes, then the page script, so the script's text is not read as tags. |
| `billing-quote.ts` (PRICE, main) | One `askingTheRecordOnly`, main's. `start: planned?.start ?? booked.start` beside the worked-out `booked`; `calledOff` and `asOf` both stay. No path of a bill changed. |
| `builder.ts` | The control `texts` once, PAGES-1's, with `shown`. |
| `declare-first-page.ts`, `change-member.ts` | PAGES-1's words; ours were a shorter form of the old ones. |
| `outside-costs.ts` (COST-FOLLOW-1) | `writesOf` is gone; `fillsOf` and the copies ask `design-writes.ts`. Left out of the costs is only what goes into the billed amount; a copied mark-up stays followed. **Digests:** on the test designs one kind changes, the lines of a view, for the list knows that the engine fills their link and number. **Less is offered outside:** the unit cost of a receipt line and the unit price of a purchase line start from an item's cost on their forms, so "Show outside" offers them no more (two limits of OUTSIDE-1's record). |
| `design-writes.test.ts` | 28 steps, 4 kinds and 4 sections of 286, PAGES-1 and OUTSIDE-1 are ruled on, each after reading what it writes. None copies a cost. |

## Where git merged alone, and what was found there
- **Cured, red first:** a scan on a page of the company's own went away from what was typed in the panel beside it (`scan-client.ts`; `own-pages-clicks`).
- **Cured:** an address with `surface` and `outside` put the preview of an outside page into a frame of ours; now never (`WHOLE_WINDOW_ONLY`; `outside-preview`).
- **Cured:** 286 puts its script on every whole page, also on that preview, which holds none by design.
- **Cured, read-only price:** a record billed by use, cancelled after its agreed start and never out, would have been priced as if it had been out; its bill asks nothing. Now 0.00
  and "It was cancelled." (`price-of-time-cancelled`, with a control). One line cancelled alone, as the design note asks, cannot exist: Customize and the compiler refuse it. The test takes a record with two lines.
- Read, nothing found: `customize-screen.ts`, `descriptor.ts`, `link-start.ts`, `item-costs.ts`, `billing-generate.ts`, `charge-so-far.ts`, `engine-source-list.ts` (`shownFigureValues` kept), `page-part-answers.ts` (`revision` kept),
  `arrears.ts`, `targets.ts`, `customization-service.ts`, both composition roots (every gateway line there), `engine-answers/` (both sides).
- **A holder with roles in two companies** (second note): rows, both counts and the holder's rights go by the door's company alone, and a type without a company by the tenant. New test in `outside-visitor`.

## Numbers
Migrations `0404_outside_door`, `0405_outside_visitor`, provisional. **Places that name one:** the two files; `test/evidence/OUTSIDE-1.expected-red.json` and `OUTSIDE-1-VISITOR.expected-red.json`; the records of the door, the visitor and this one.
`renumber-migrations.mjs --base <main>` changes all of them. Surface reader 300, above every other (294 is the next). Shards: ours 855 to 863; three files over a budget moved by `pack-postgres-shards.mjs` (708, 736, 864). CLASSIFIED 2,692, tables 384.
The schema picture and that of a fresh installation were made again: the same as what the merge gave. Lock rights: 286, PAGES-1, PRICE and COST-FOLLOW-1 bring no login and no lock that needs a line.

