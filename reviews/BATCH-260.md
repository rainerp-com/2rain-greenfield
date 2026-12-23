Verdict: ACCEPT
b98c2059f62bfa14c5633118193fcaa96288ad0c

Join review of BATCH-260 (TOTALS-KEPT-1, ONE-DOOR-1, BILL-LINES-STAGE-1, PART-FOR-JOB-1, TOTALS-SHOWN-1) on batch 259 at e9122469b.
The tip moved while I read, by one commit: 6fb46e93d (the record, one more kill of a control of PART-FOR-JOB-1, and the message of the assertion it names). Read too; it changes no product code. The verdict holds for it.
In short: the join is sound. No line, right, amount, test or control was lost. No recorded live change is refused or rebuilt differently: compiled on both trees, same results. One false sentence for a customer whose credit was already given (note 1). The record still has five placeholders.

## Blocking defects
None found.

## What was asked, one by one
1. **Merges.** All nine redone by git and compared with what was committed. ea250135b, f0ac88385, 84079231a and b98c2059f are git's own result. In the other five every hand change is a number, a shared list, or a place where both sides stand: `nameRecordApprovals(view, gateways, requests)`; Record approvals holds the landing words and the step's text; `earlyNotice` beside `billStops`; `unbilledLines` beside `orderedFor` in both composition roots; `booked-stock-read.ts` keeps `places` and `placesOf` on 259's `readsOf`. By script, every line that a piece added or 259 had and that is gone is explained.
2. **Silent clashes.**
   - Readers from 140 on: 140 to 163 (once each), 165, 172 ENGINE_HAPPENED, 173 LINKED_STEP_APPROVAL_OPERATION, 174 LINE_STOCK_ORDERED_ON_OPERATION, 175 SHOWN_TOTAL_SURFACE. No number twice, 187 is gone. Next free 176. `reader-rung-registry` green.
   - Migration 0260: three NEW functions and one trigger on `active_release_pointers`; it restates nothing, so no live body can lose a clause. Rights are taken from PUBLIC, none is given. Next free 0261.
   - `db/schema.snapshot.json`: 259's plus exactly those three functions, their rights and the trigger, in sorted place; the order of everything older is unchanged. The second picture (`fresh-tenant-full-replay-schema`) holds none of these functions and is rightly unchanged.
   - Shards: 594 files in 274 shards, two matrices of 137 jobs, none twice, none missing, longest 946 s. `regen-shared --check` and `pack-postgres-shards --check` clean. CLASSIFIED 1729 (its test green), tables 325.
3. **Meaning across the pieces.** By reading:
   - An approved Close lets go of what arrived, once: the press and the linked step share one write path, the hold is released by an update that asks for its live state, in one transaction; a refused step rolls all of it back. No test has this name (note 3).
   - A stopped stage for billing and the release of holds are asked of different rules and do not disturb each other. A part with a live hold or an open order is not merged away (tested).
   - Totals: stored totals are refreshed first after every move. A total over an item's cost is "not shown to you" on the page and in the list.
   - Over-billed, then cancelled: blocks the merge of the customer, as wished. See note 1.
   - Repairs (a) and (b) of PART-FOR-JOB-1 are in and tested; (c) is not built, and the record says so with its numbers. `inPart` gives away no figure of what came: only ordered, expected, the order's stage and what is held.
4. **GENERAL RULE: PASS, measured.** None of the five locks a company out of Customize.
   - The combined business's 88 recorded changes (built on 259) were compiled on 259 and on 260 after 10, 30, 50, 70 and all 88: the same root five times (last 9bd547fe...). The nine changes of the clocked-time design: the same root too.
   - Suspects, each looked at: (i) `placeAddedField` now places added fields, links, addresses and dates: same order, numbers and limits. It now also asks the arranged layouts after a link on LINES; those layouts hold fields of the header only, so nothing changes (by reading, not in the measured chains). (ii) `aggregateStageField` refuses a total by a stage that a posting moves, for example "receipts that are Posted". 259 refused every total over such a type already; the posting's permission names the posted type in all eight postings of the two designs. (iii) `baseLayout` leaves totals under a table out of the details: `children[].totals` is a new key. (iv) approval beside a linked step: refused before, so free. (v) "Lines take stock" beside an approval: the new sentence is the form's.
5. **Controls: PASS.** 5,792 entries (5,706 on 259), none lost, no name twice, every `original` exactly once, every test file there. 86 new, 13 re-pointed, each on the live body. The nine of BATCH-260 are genuine by reading.
6. **The record.** Below.

Run by me on this tree, green: `reader-rung-registry`, `merge-points-at`, `part-for-record`, `approved-linked-step`, `bill-stage-issue-words`, `totals-shown`, `record-move-after`, `merge-owed`, `charge-so-far`, `bill-stages`, `totals-kept`, `merge-live-bodies` (unit) and `expected-red-live-target`.

## Notes, none blocks
1. **A cancelled contract that WAS credited still says a credit is owed.** Rental cancelled: 2,800.00 invoiced, 1,000.00 due, then 1,800.00 credited. `billing-generate.ts` (about line 939) asks what was credited (`creditedOnLines`) only for rules with "price reached". An ordinary rule goes on to answer `billing.negativeDifference`, which `charge-so-far.ts` (`leftOpen`) reads as "credit". So the customer can never be merged as a duplicate, and reads an untrue sentence. It is loud, touches no amount, and voiding the invoice and billing the right amount is a way out. A closed contract does this since 259; this batch adds the cancelled one. Fix: take the credits off there too. Test: the same contract before and after its credit.
2. A cancelled contract with an issued charge whose unit never came back is followed through its periods up to 60, and then says "Generate charges first", which cannot be done in that stage. Loud and rare.
3. Missing test: an action that needs approval, has a linked step and closes a record with arrived goods. Expect one release, and none when the step is refused.
4. The approver of such a Close is not told that arrived goods become free for others.

## Controls not genuine
None found.

## Controls that must run on GitHub
- All 86 new: PART-FOR-JOB-1 32, BILL-LINES-STAGE-1 18, TOTALS-SHOWN-1 13, BATCH-260 9, TOTALS-KEPT-1 8, ONE-DOOR-1 6.
- The 13 re-pointed. Nine stand in the record. The other four, for @@REPOINTED@@: CUSTOM-RESERVATION-SOURCE-1 `hold-relief-credit` and `hold-relief-applied`; CUSTOMIZE-LINK-LATER `link-later-places-in-arranged-layouts`; HOLD-EDIT-1 `hold-edit-rides-hold-writers-late-hold`.
- Every older entry on a file listed under "For GitHub" in PART-FOR-JOB-1's record; G13-FILTERED-AGGREGATES and UNIVERSAL-CALCULATIONS-2 whole.
- PART-FOR-JOB-1 `sent-back-still-received` again: 6fb46e93d changed what it declares.

## What the record must say
- Placeholders left at 6fb46e93d: @@SHARDS@@ (274 shards, 594 files, 137 and 137, longest 946 s), @@MEASURE@@ (the list of 25 jobs that are cost objects with a total), @@GATES@@, @@REPOINTED@@, @@RUN@@.
- The branch line lacks the last merge of 259, e9122469b. 259 now stands at dd48d652d (records only; merges clean).
- "The first two only allow more" is too short for TOTALS-KEPT-1: it adds a refusal of a total by a posted stage. Say why it is not stricter (point 4, ii), and that the roots were compared.
- Note 1, in "From batch 259's join review": "a credit still owed blocks" is not all; one already given blocks too.
- `expected-red validate` on the final tree: 5,792 entries, not 5,744.

## Before the merge
Fill the placeholders from runs on the final code; run PART-FOR-JOB-1's and TOTALS-SHOWN-1's PostgreSQL files on the joined tree; merge 259 as merged; full CI on the pull request. READ-RIGHT-1 is meant for 260 when its JOIN NOW line comes: it is not in this review.

## Not verified
Nothing on PostgreSQL or in a browser; no control was run red; hosted times; the measurement of the list; the platform upgrade of a stored lineage through the service (only the chain compiler was run). The compared chains have no arranged layout with a line link added after it.
