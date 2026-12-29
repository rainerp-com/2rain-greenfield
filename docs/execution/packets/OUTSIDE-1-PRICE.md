# OUTSIDE-1-PRICE — What the agreed time of a record comes to, before it is handed over

Status: BUILT
CI tier: pull request
Branch `packet/OUTSIDE-1-PRICE`, slice 4a of `docs/design-notes/OUTSIDE-1-PRICE.md`, on `packet/OUTSIDE-1` 1c16d367c6 (main 002999c562).
Money, Critical, for staff only. No migration, right, grant, release byte or kind of change.

## What a person sees, and where
- **In a list** of one company: a column "Price of the time (before tax)", chosen in Customize. Below the amount: before tax, the moment of
  the prices, what is not in it; or "—" and the reason. That text now wraps, for every engine's note: on one line it hid the amount.
- **On a record page**, in any part: each line, the total, and every reason. Something that is not known is never 0.00.
- **RULE ZERO:** existing blocks make it (a list column, a part of a page); the tests use made-up types.

- **Beside the total:** "In it: 720.00 for the time itself, 500.00 for “Deposit”." and "Of this, 7.00 is not billed by a button."

## Where the design was left; judged again and kept
- A unit with nothing booked is priced for one and says so (its rule bills one); a pool with nothing booked is refused.
- Lines count also where no bill drafts them. An agreed total refuses too, as Generate does. A stage counts where the bill asks one.
- Hidden kinds of lines without a price are told of in general, and the total stays; a hidden line WITH a price leaves no total.

## Changed by this lane
- **Speed.** 25 records took 7 to 10 s, one with 25 lines 3 to 4 s. All lines now ask together, 50 at a time, and one question replaces three:
  the history also tells what is booked; the booking engine is asked again only where more than one is. After 2 s the rest says so.
- Shared code: `billingPlannedPrice` takes a history already read (`neverOut`); no other caller gives it. No amount of an older test moved.
- The workflow reader, new from main, gives no revision: a figure that needs one is then unread. The type check found it.
- `RUNNING-CHARGE-2` `rc2-invoice-permission` quotes its line where it stands now; it ran red and back.
- Orders and hires of the new tests are installed, not saved; shards 850 to 854.

## Times (local, three other tests running beside it)
25 records with 2 lines each: 1.2 to 1.4 s, all priced; the list page 1.7 s. One record with 25 lines: 0.4 to 0.5 s; its page 0.9 s.

## The review (ACCEPT at a264869eec, `reviews/OUTSIDE-1-PRICE.md`), point by point; final code d997923ca1
1. **Done.** The total names each fee, deposit, percentage and least amount, from the parts and lines of the one calculation that made it. Time, least amounts and
   fees are summed apart from the total; every test that reads them asks that they add up. An amount without a total says it itself. -lines: 720.00 and 500.00, page and
   list; -again: 30.00, 50.00 by a least amount, 8.00, 7.00. A least amount whose part cannot be told apart, or a least time past the agreed end, is said without an
   amount (that wording was not run). Without the right to one rule there is no amount and no name (-lines, for a unit's and the order's rule).
2. **Done.** The clock is asked right before each calculation, for every record but the first: earlier, all rows of a group would pass it together. -lines moves a clock past the
   limit after every possible look: a record is whole or has no amount and no part.
3. **It happens, and is cured.** Red first: asked 270.00, billed 300.00. The reader's dates cannot be booked (no booking starts in the past), so -again moves the record to
   3 June 09:00 and books from 16:00. Also red: the first hand-over only drafted. Not red: the record not moved, where the bill keeps 90.00; so prices are now chosen
   as Generate chooses them (`pricesAsCharged`), not simply today's. Billed for two hand-overs that were both taken back: no amount, and why.
   Only a planned price asks this; no path of a bill changed.
4. **Done.** "Of this, 7.00 is not billed by a button." beside the amount and first in the list's note (-again; the bill is 88.00 of 95.00).
5. **Done.** `plannedPrice` refuses a history of another record or revision, or one that holds use (-again, three cases).
6. **Left:** that a later return costs more is not said. 7. **Left:** one record that changed in between makes the whole column "cannot be shown now".
8. **Left in part:** the time limit is tested now; more than 120 lines, more than 50 parts and a price that changes in the middle are not.
- For later visitors ("Ask us") and for the join with main: written in section 13 of the design note, not built.
- **Filed:** the form that changes dates (`priceForDates`) still chooses prices the older way, so it can name the old price after such a draft or take-back. Left, because
  what is billed by hand is reckoned there too.

## Tests (PostgreSQL, passed / failed)
- On d997923ca1, side by side, all exit 0: `price-of-time` 11/0, -lines 13/0, -meter 4/0, -currencies 3/0, -again 8/0; `engine-figures`, `record-parts-rights`,
  `charge-so-far` with -at-end, -periods, -possession; `billing-binding-possession`, `billing-exchange`, `billing-drafts`, `billing-terms-compiler`, `several-units-bills`, -sixty.
- 507 tests of the unit, compiler and integration files that read what changed: 507/0, with `web-surface-generic-styling-ratchet`, which the merge of `OUTSIDE-1` settled.
- Earlier, on files not changed since: 23 `billing-` files on 5a284c3d86; `facts-of-dates`, `fee-with-time` (4 files), `hire-corrections-dates`, `hire-dates` on c193f99ac8;
  `plan-dates`, `lost-unit-dates`, `price-days`, `record-parts-rows`, `several-units-kind`, -joined on 7dc770d1d6; `several-units`, `billing-binding-rollback`,
  `billing-weekly-fee-rolled-back` on ed92a9281a; `price-days-before` on 2871cd2dbf. All passed. Not run again on the final code.

## Controls (`test/evidence/OUTSIDE-1-PRICE.expected-red.json`), each red for its reason alone and back
On d997923ca1, by `--manifest` (see below): unknown part as 0 (its text follows the code; six tests); the time inside a group (new); a bill taken back (new).
Not run again, their lines are unchanged: currency of a part, of the total, `mayRead` (ed92a9281a); no meter found (021e675f4f), as the one of `RUNNING-CHARGE-2`.

## Gates
Types in both halves, eslint, prettier, `regen-shared --check`, language coverage 6,367: clean on d997923ca1.
**One red that is not of this packet:** `check-expected-red.sh` on `SERVICE-DUE-1` `due-company-boundary`, which `packet/OUTSIDE-1-DOOR` corrects. It stops at that one,
and the runner with it, so the controls above ran on this packet's own file.

## Not checked
The full CI, architecture tests on the final code, the pairs of blocks, preflight, `record-claim-fidelity`, `test-lock-observability`, the signed-in browser suite, a phone's
width, the demo. More than one live booking of one role. The new sentences were read as text of the page and the list, not seen in a browser.
