# HAND-SCREENS-1: what a record page still drew by hand is a part a company can name, move and take off

Status: CODE FINAL, 31 December 2026: pieces 1 to 3 of the list, with the cure of its first read; the rest of the list stays open (below)
CI tier: pull request
Branch `packet/HAND-SCREENS-1` from `packet/BATCH-296` c110f6b0bc, with its 2639fb7c11 merged. No migration, table, right, login, function of the database or package. Nothing is opened: each part asks the reads it asked before.

**RULE ZERO. Which blocks make this, and can a company build the same without us?** The part of a record page (RECORD-PARTS-1) over sources of the shared catalogue. Yes: in "Arrange a form or record page" a company names, narrows, moves, conditions and takes off each of them, on its own types too. No engine names a page and no page names an engine.

## What a company could not touch before, and can now
| Was drawn by hand | Is a part of the source |
|---|---|
| The page "Where did this number go" (`?stockNumber=`), and the note on an item how it is followed | `northstar.numbers`: `moves` (with a box to look for a number), `how_followed` |
| The notes: a place that is only marked; how much of what is kept for a record is on hold | `marked_place`, `kept_on_hold` |
| Reversal of this journal, with its button | `northstar.journals:source.reversal` |
| Choose the account first | `northstar.journals:source.accounts_to_choose` |
| Credit for what came back, with its button; credit for time not used | `northstar.outstanding`: `credit_to_give`, `unused_time` |
| Compare saved prices | `northstar.origin:source.saved_prices` |
| Pay rates | `northstar.time:source.pay_rates` |

What is left by hand on a record page: pictures and files (`page/files`; it waits for FILE-ROOM-1). The whole list with its order: note `finding hand-drawn-screens` on the board.

## What the block had to learn, for every source
- **A way can be sent** (`PartWay.sends`): it opens its page with what the engine put there, and that page shows what would happen and asks for a yes, as before. A company words the button; it cannot change what is sent.
- **Rows can stay closed** (`folded`) until this person opens them: pay rates did, and still do.
- **A cell can say whose record it names** (`companyId`), for a page that stands for no one company; an engine may ask the page which companies this person sees (`at.page.companies()`).

## What stays the same, and what does not
- **Rights:** the same reads as this person, in the same places. Whoever may not see is told nothing on a page nobody arranged, as before. In a part the company placed it reads "Not shown to you.", the same whether there is something or not. Two placed parts say nothing instead: "kept and on hold", and the reversal of a journal for whoever may not see what it cost. To say it there only when something is held or reversed would tell that it is.
- **A page a company arranged before this** still holds the member `page/notices`: it shows the notices, and at its end the pay rates, that have no place of their own there, each once and with the same rights; so a part that was drawn by hand is not lost (`DefaultPart.wasByHand`). Its limit: on such a page a company takes one of them off by giving it a place first. On a page arranged from now on nothing comes back by itself. Proof: `test/fixtures/layout-with-notices.json`, written by the program as it was, is applied without a change of a byte.
- **Reads otherwise than before:** the movements of a number stand on the item's own page and no more on a page of their own; an old bookmark with `?stockNumber=` opens the start page. Without an item nobody could reach that page by a link; "Follow a number" (LOT-TRACE-1) asks for a number over all items. The button is called "Look" and no more "Find". "This covers everything that came back of Order 1" has lost its full stop. The notes on an item, a place and a held record have a heading now.
- One read that fails speaks for its own part and leaves the others; a number looked for while the companies cannot be read says that, and not nothing.
- Told now where it was silent: a reversal, or the accounts to choose, that could not be read just now. The comparison of prices stays silent on a page nobody arranged, for it fails for every line that is no such line.

## Proof
- Before and after, by the same tests in a browser and on PostgreSQL: `stock-tracking-clicks`, `-trade`, `-history`, `stock-hold-figures`, `stock-trace-hold`, `owner-clicks-shop-stock`, `staff-reversal-by-hand`, `staff-housekeeping`, `owner-clicks-return-credit`, `credit-ahead-press`, `line-accounts-credited`, `staff-receipt-payable`, `staff-fresh-inflow`, `owner-clicks-part-purchase`, `labour-cost`, `cost-rate`, `rate-asks`; the block itself: `record-parts-budget`, `-rights`, `-rows`, `-clicks`, `-made-up`.
- New: `test/unit/hand-screens-parts.test.ts` (11), two more in `record-parts.test.ts`. `rate-asks` now stands on a page its company arranged before: the holder sees the rates once and closed, another person nothing. A test over all engines holds that what a way sends never carries a yes. A type a company made up gets "kept and on hold" by its lines alone; a made-up engine sends a way.
- Where an assertion changed it follows the markup, and none asks less: attributes of the old panels became the ID of the source. `record-parts-budget` places its things in two parts, because one part holds at most 24 and there are more now; its limits are unchanged.
- Controls: four new, `test/evidence/HAND-SCREENS-1.expected-red.json`; six of BUILDER-CHARGE-SOURCES-1 follow their text to `engine-answers/papers.ts` and `charge-line.ts`. All ten run red and restored.
- Types (both projects), eslint, prettier, `regen-shared --check`, the static check of all controls: clean. `general-blocks.baseline.json` lost one heading and two hand-made pages.
- Two older tests say what is new. `company-rule-pins.json`: the digests of what Customize offers and of what the assistant is told are new; compared with 2639fb7c11, both only grew. `ready-made-set-sources`: the design as it ships has no record that stock is kept for, so it does not offer that one source; the ready-made set does.
- Red here for want of Docker: tests in `repository-hygiene` and `dependency-boundaries`; the second did not come to its end in four minutes.
- NOT run: the whole suites; a click through Customize on the item page itself (`record-parts-clicks` and `-made-up` click the same form on other types).

## For the join
- A part of a page holds 24 things: a test that places everything the system knows on one page needs two parts.
- Whoever has a source or a panel in `renderHandMade`: that function draws files alone now. `recordNote`, `accountsAsked`, `journalReversal` and `chargeSources` left the page's data; an engine reads its own.
- Whoever adds a line to `DEFAULT_RECORD_PARTS`: `notices` is a new place, at the head of the body.
- CURRENCY-1 (BATCH-301) touches journals and rates: look at `journalReversalWords` and `PAY_RATE_COLUMNS`.

## Test it yourself
1. Follow an item by lot, buy and sell some of it, and open the item: type the lot under "Where did a number go" and press Look.
2. Customize, "Arrange a form or record page", Item, detail: call that part "Lot history", take off the column "For", move it up. Approve, activate, open the item.
3. Take off "How it is followed": it is gone from the page, and offered again under "Add what the system knows".
