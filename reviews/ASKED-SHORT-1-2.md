Verdict: ACCEPT
afda3f15b3de8fda62fd3b328c4da6f80f94bda0

ASKED-SHORT-1, second read: 8753af04b5..afda3f15b3, the three musts of the first read and what the cures touch. Read by git only, nothing was run.

## The three musts are cured in the code

1. **One amount for each record.** `asked_short_keep` gives an ask no amount when another row of that record has one, under a lock on the record that is always taken after the lock of the person, and two unique indexes hold the same. A repeated press changes the amount only on a row that stands on the same record. A type whose lines take stock is offered amounts of a line only, and the compiler refuses the total of the record. The share is worked out from the quantity of the line, and both numbers are in the unit of the item, for a hold and a slip refuse a line in another unit. What is not known stays empty. It is said in `explains` and to the approver. Tests: an evening that tries two rooms and other hours, the same a day later, a job of 1,000.00 with two short lines. Controls: `as1-one-amount`, `as1-amount-of-a-line`.
2. **"Asked for" and "How many short"** rest on the whole lists of the things and of the places; whoever is kept to their own records of these is told nothing. The new "Has it by now" and the worth rest on the same, which is right, for each of them tells the number. Test: a person with the evenings and without the rooms reads the four rows without the numbers. Control: `as1-count-told`.
3. **The unit of a slip** is the unit of the movement, which the posting has already held against the unit of the item. Test in metres, on the slip and in the list. Control: `as1-unit-of-a-slip`.

## What the cures could have broken, and did not

- **Stock:** the engines still only hand back the same refusal with a note; this difference adds the unit and the line to that note, and no count, promise or posting changes.
- **"Has it by now"** reads the bookings of that very record in that company, whole hours only, without what is cancelled or run out. Empty for goods.
- **The ends in time:** a slow count is given up and the ask is kept without the number; one ask ends after three seconds; closing waits ten.
- **Closed** as before, in the program and in the database. Migration 0466 goes on from the last text of both functions; no line of BATCH-301 is lost in the picture of the database.
- The merge of BATCH-301 keeps both sides in the places where they met.
- The record's list of new things is complete, and its sentence on `asked_short_keep` is true now.

## Musts

None.

## Shoulds (none holds it up)

1. A type that all companies share (often the items) has no list in one company, so there the numbers rest on the right to read one, and a person who is kept to their own of such a type is still told them. Other sources do the same today; one general answer in `engine-rests.ts` would cure all of them.
2. Where a line type has no list in one company, the worth rests on the list of the job and the right to the field alone. Take the right to read a line there, as `wholly` does for the things.

## For the owner

Nothing new beyond the first read: it keeps for 400 days on the list who asked and was refused, nothing in the table is ever deleted, and the choice stays closed in the real sign-in.

## For the joiner (against BATCH-303 at 9a3124721b and BATCH-298 at 3b89b67048)

- **The migration moves.** 0466 is taken in both, and it must come after 0470, which states `staff_member_closed_part` whole. In the picture of the database of 303 the line it looks for stands exactly once in each of the two functions, so it goes on from there.
- **Reader 354 is taken** by `ROLE_APPS_OPERATION_READER` in both. 303 goes up to 419.
- **Suites 930 to 934 are taken:** 298 goes to 935, 303 to 955.
- `git merge-tree` with 303 finds conflicts in: `ci.yml`, `surface-runtime.ts`, `schema.snapshot.json`, `package.json`, `run-matrix.sh`, `expected-red-live-target`, `repository-hygiene`, `tenant-completeness.manifest.json`, `company-rule-pins.json`, `staff-kind-fields.json`, `unit-part-seconds.json`, `line-host`, `staff-review-kinds` (both tests). The digests of `company-rule-pins.json` are taken anew.
- `serving-gateways.ts` and `booking-capability-executor.ts` join by themselves, and rightly at these commits: both callers of `#naming` hand over `() => ...`. A caller that comes later must do so too, or the press is not heard and no other test says so.
- TIME-PRICE-1 also brings a migration 0466 and suites from 930.

Not verified by me: that any suite is green, the speeds in the record, the pages in a browser.
