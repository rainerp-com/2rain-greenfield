# HAND-SCREENS-3: what is to be taken from stock is said on the page of the company, and the page of its own is gone

Status: CODE FINAL, 31 December 2026: piece 3 of the list, with the cure of its first read
CI tier: pull request
Branch `packet/HAND-SCREENS-3`, on `packet/HAND-SCREENS-2` 5db557cdd1. No migration, table, right, login, function of the database or package. Nothing is opened: the pick list stays closed where it was.

**RULE ZERO. Which blocks make this, and can a company build the same without us?** A button whose act stands in the catalogue of acts, and a part of a record page over the shared catalogue. Yes: a company puts the button where it wants it, in its own words, and names, narrows, moves and takes off the part. The kinds of record are the company's own; no engine names one, and none names a page.

## What was drawn by hand, and what it is now
| On the page `?pickList=` | Now |
|---|---|
| A card for each kind of record: its stages, its date, where the units it books are kept, on the list or off it | button "What is to be taken from stock" (`takesFromStock`), on a company: it asks the kind first, then what that kind has |
| What is on the list now | part `northstar.numbers:source.takes_from_stock`, on the page of a company, for an owner |
| "One kind of record is not in the design any more" | the kind stands in the button's list with those words, and can be taken off |
| The link at the end of Customize and on its field preview | gone; the part stands on the page of the company, and the report without a choice says where |

No new block was needed: a question with several ticks, one that waits for another, and the review of what changes were there.

## What stays the same, and what does not
- **Rights:** an owner alone sees the part and the button and presses it, by their own hand; the database asks it again at the write. Who reads the reports is unchanged.
- **Otherwise than before:** the button shows what counts now and what will count, and asks for a yes; the page saved at one press. One kind is changed at a time, as before. Review on the first form, where only the kind is asked, asks the rest and takes nothing off. If another owner changed the same kind after the review, the yes says so and changes nothing. A kind, stage or date that is gone is said on the part and in the review. A kind of unit with one link to a place goes by it, as the list does, unless it is left off. Two places ticked for one kind of unit are refused in words; the page had a list to pick one from.
- The button comes with no change and is placed by hand, as those of the lots. An old bookmark opens the start page.
- The sentence of the reports, "Nobody has said yet which records take something from stock here", now sends the owner to the page of the company.

## The shoulds of READ-HAND-SCREENS-2-2
The good lot is written first now in the test of all or none at the write. Companies that cannot be read are said to an owner whose item is off everywhere. The companies where it is off are asked only for an item followed by lot; one that is not is refused as soon as the company is known (the record of HAND-SCREENS-2 says "before any question", which holds for one company). Left as it is, in both buttons: choose another company, or another kind of record, after the first, and the answers stand as they were; the review shows now and after.

## Proof
- PostgreSQL, by the same tests before and after, pressing the button where they posted to the page: `pick-sheet` 10, `pick-sheet-lots` 6, `pick-sheet-units` 1, `shop-stock-pick` 12, and in a browser `owner-clicks-pick-list` 6 and `owner-clicks-shop-stock` 6.
- Unit: `shop-stock` 5 (the act: an owner alone, one place for a unit, what is gone can only go, what is written), `hand-screens-parts` 12 (the part), `step-buttons` 147, `record-parts`, `design-writes`, `learn-tour`, `company-rule`, `source-lists`, `lot-expiry`; `general-blocks`, `one-copy`, `refusal-words`, `surface-runtime-seam`, `block-pairs`, `surface-grammar-conformance`, `surface-runtime-contract`.
- `general-blocks.baseline.json` lost a heading and a page, and won none. `company-rule-pins.json`: two digests, compared with HAND-SCREENS-2: only additions.
- Controls: five new, `test/evidence/HAND-SCREENS-3.expected-red.json`; `ss1-choice-page-for-a-colleague` of SHOP-STOCK-1 follows its claim to the button, and to a test that needs no database. All six run red and restored.
- Types (both projects), eslint, prettier, `regen-shared --check`, the static check of all controls: clean.
- NOT run: the whole suites; placing the button through Customize by clicks (the same form places every act).

## For the join, and for whoever opens
- HAND-SCREENS-1 and -2 are inside. `renderDailyStock`, `withPickChoice` and `fieldPreview.pickChoice` are gone; `lotExpiryScreens(...).of(view, part)` says whether this person's own hand may change a part of daily stock.
- Whoever opens the pick list in the real sign-in has to open the placing of this button with it, or no owner can choose: the same as for the dates of lots (HAND-SCREENS-2). That is the owner's yes. No company has the pick list open today.

## Test it yourself
1. Customize, a button on the company: "What is to be taken from stock". Approve and activate.
2. Open the company, press it, choose a kind of record, press "Show what goes with it", tick its stages, choose its date, Review, yes.
3. The part on that page says it back; the report "Pick list" now has its open lines.
