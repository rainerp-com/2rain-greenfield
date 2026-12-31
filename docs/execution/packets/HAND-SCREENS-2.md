# HAND-SCREENS-2: the dates of lots stand on the page of the item, and the page of their own is gone

Status: CODE FINAL, 31 December 2026: piece 2 of the list, with the cure of its first read, and the three shoulds of the accepted read of HAND-SCREENS-1
CI tier: pull request
Branch `packet/HAND-SCREENS-2`, on `packet/HAND-SCREENS-1` 8799920889. No migration, table, right, login, function of the database or package. Nothing is opened: the dates of lots stay closed where they were.

**RULE ZERO. Which blocks make this, and can a company build the same without us?** Parts of a record page over the shared catalogue, and buttons whose act stands in the catalogue of acts. Yes: a company names, narrows, moves and takes off the parts in "Arrange a form or record page", and puts the buttons where it wants them, in its own words. No engine names a page.

## What was drawn by hand, and what it is now
| On the page `?lotExpiry=` | Now |
|---|---|
| Lots on hand with their day, and what an expired one needs | part `northstar.numbers:source.lots` |
| Expired lots that were allowed | part `expired_allowed` |
| Who entered these dates | part `lot_days`, closed until it is opened |
| Turn on or off for this item | button "Expiry dates for its lots" (`datesForLots`), on an item |
| What happens with an expired lot in this company | button of that name (`expiredLotRule`), on a company |
| Enter days from a spreadsheet | button "Dates of lots from a list" (`dateLotsFromList`), on a company |

The three parts stand on the page of an item by themselves until its company arranges that page. The buttons come with no change and are placed by hand, as "Date of a lot" and "Take an expired lot" are since BUTTON-ACTS-2.

## What stays the same, and what does not
- **Rights:** the same reads and writes, so the same people. An owner alone, by their own hand, does the first two; whoever may bring stock into the company does the third. The database asks it again at the write.
- **Otherwise than before:** each of the three shows what changes and asks for a yes; they saved at one press. The page of an item shows its lots for every company this person works in where they have dates, each by name when there are more; the old page showed one company at a time. A company whose stock this person may not see is said by name, and never as "no lot on hand".
- The menu has no link "Expiry dates of lots" any more, and an old bookmark opens the start page. "Which lots run out soon" is the report it was since BOOKS-REPORT-1.
- What cannot be read, or may not be seen, is said by each of the three parts that somebody looks at, also where one stands alone; an empty company beside a hidden one speaks for itself, by name.
- **Turned off for an item**, its lots are not listed any more, and who entered a day and who let an expired lot go stay to be read: by an owner in each company, by a colleague in a company that dates some item, as before.
- "Its lots have an expiry date" is asked once the company is known, and an empty answer is asked again. An item that is not followed by lot is refused before any question.
- `PICK-LIST-1`, which records take from stock, is still a page by hand: piece 3 of the list.

## The shoulds of READ-HAND-SCREENS-1-2
1. On a page arranged before, a notice or the pay rates that got a place and is taken off would come back by itself. Customize now says that instead of offering it, and refuses it for the assistant too: to hide it, keep the part and say when it shows. This replaces what the record of HAND-SCREENS-1 says of that limit.
2. A test draws a page with lines that was arranged before: the rates follow the lines, once. Its control stayed green with my first test, whose page had no lines; this one turns red.
3. A read that fails answers for a part that was asked for.
Also: the test of what a way sends turns red for one it cannot read.

## Proof
- PostgreSQL, before and after by the same tests, pressing the buttons where they posted to the page: `shop-stock-expiry` 10, `lot-expiry-arrival` 13, `shop-stock-ship` 9, `shop-stock-pick` 12, `pick-sheet-lots` 6, `lot-buttons` 6, `owner-clicks-shop-stock` 6 (a browser), `batch-272-menu` 7. Also `rate-asks` 7, `record-parts-budget` 1, `stock-hold-figures` 7.
- New: who is no owner is not offered the first button and changes nothing with a form of their own. `batch-272-menu` asked for the link of the menu; it now asks what that link was drawn from, and that no link is there. Who may not bring stock in finds no button for the list and dates nothing with a form of their own (`lot-buttons`); one lot with another day refuses the whole list at the write too (`lot-expiry-arrival`).
- Unit: `lot-expiry`, `shop-stock`, `hand-screens-parts`, `record-parts`, `step-buttons` 147, `design-writes`, `learn-tour`, `company-rule`, `change-kind-descriptors`; `general-blocks`, `one-copy`, `refusal-words`, `surface-runtime-seam`, `block-pairs`, `surface-grammar-conformance`.
- `general-blocks.baseline.json` lost a heading, an address and a page, and won none. `company-rule-pins.json`: two digests, compared with HAND-SCREENS-1: three acts and three sources more, and the way to the old page less.
- Controls: seven, `test/evidence/HAND-SCREENS-2.expected-red.json`, all run red and restored.
- Types (both projects), eslint, prettier, `regen-shared --check`, the static check of all controls: clean.
- NOT run: the whole suites; placing the three new buttons through Customize by clicks (the same form places every act; `step-buttons` walks it for each).

## For the join, and for whoever opens
- HAND-SCREENS-1 is inside. New acts in `step-catalog.ts` stand after `allowExpiredLot`.
- Whoever opens the dates of lots in the real sign-in has to open the placing of these buttons with it, or no owner can turn them on: `engineAction` stays closed in `addPopupActionRevision` there. That is the owner's yes; BUTTON-ACTS-2 has it as F2. No company has the dates of lots open today.

## Test it yourself
1. Customize, a button on Item: "Expiry dates for its lots"; two on the company: "What happens with an expired lot" and "Dates of lots from a list". Approve and activate.
2. Open an item followed by lot, press the first, say yes: receive a lot and give it a day. The day stands under "Lots on hand".
3. On the company, paste `Sealant; L-17; 2027-01-31` for a lot on hand: the review shows the day now and after.
