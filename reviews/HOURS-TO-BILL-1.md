Verdict: ACCEPT
ddcaf5c02a342cf43ba803b29d020b970ad6cf47

Second round, by reading. The first review (REVISE dfc735e1a) is kept as `HOURS-TO-BILL-1.r1.md`. Read: the packet's own commits after dfc735e1a, and what its four merges of PRICED-SUPPLY-1 changed by hand (only f718f5840 did). PRICED-SUPPLY-1 9c40a591b itself is accepted elsewhere and was not reviewed again.
No silent defect of medium or higher severity found. One gate is missing (the production build, below): run it at the join, before the pull request.

## Is round 1 closed
- **B1, closed at the cause** (`docgen-time.ts:496-596`, `950-1011`). Draft lines the button's own invoice type does not hold are looked up in every other invoice type of the release.
  - Line or draft removed there: the row is released, a line still standing on a removed draft is archived in its own type's table, and the hours are drafted here in the same transaction, with a note.
  - Draft still live there: the hours stay on it; the press names its kind, total and number (or says it has none yet) and the way out.
  - Found nowhere: kept, and now said.
  - When the press is refused for another reason nothing is released; the next press finds the row again.
  - The test walks the review's steps on PostgreSQL: 2 h at 90.00 on "Customer bill", button moved to "Service invoice". Live: refused and named. Line removed, and draft removed: 180.00 once. Issued: refused until voided, then 180.00 once. Button moved back: named again. The old code goes red at the first of these; the control `htb-other-type-lost` goes red at "hours were lost".
- **Hours left out are said on the page.** The test presses the real page and reads "Bill time: done, with notes 1 time entry is not approved: it did not end before Job 9 was approved."
- **Long refusals.** People are named in one sentence (five, then a count). The four-people test reads the page, not the engine.
- **Approval withdrawn after drafting.** Test: the issue is refused, the next press takes the line off and says so, a new approval bills it again and it can be issued. The control drops the hold and goes red because the invoice is issued. The binder now also refuses hold states wider than the approved ones.
- **The form** says when the rate is read and fixed, that older hours follow a new rate, and that a plain number is in the record's currency. The approver's text says the rate is read without checking the presser's right to it.
- The untrue "clocked after it was approved" sentence is gone; a missing history has a sentence of its own.

## Can an hour be billed twice or left out
- **Two presses, two people, two buttons:** one lock per record, taken before the entries and the drafted rows are read. The new lookup runs under the same lock. A row issued in between cannot be withdrawn; the whole press rolls back.
- **A removed line that comes back:** the issue refuses a line whose row was released, and the line's revision has moved, so a released line on the old draft can never be issued beside the new one.
- **Voided:** free again, also across invoice types (tested). **Credited** (CREDIT-PART-1): stays billed until the invoice is voided, which is what that packet's page says.
- **Corrected or gone after billing:** named with both durations, never billed again. **Running:** left out and said. **Another customer:** the old draft cannot be issued; the next press moves the line.
- Arithmetic, rounding, rate lookup, company borders, the right to see time and the pay-rate wall are unchanged since round 1, where they were worked out and held.

## The split tests: was an assertion lost
- `time-billing-invoice-type` now installs its own company. Compared line by line: every assertion is the same; only the installation and the closing changed.
- The shared clock world starts its container at first use instead of before the file. No assertion changed.
- `three-in-one-repair` was split in two. Not asserted together any more: parts and labour in one margin (-(7.50 + labour)), and stock beside revenue in one trial balance. The record says both and where else they are shown. The job is now closed before anything is billed; closing a paid job is no longer clicked. That last one is not in the record.

## Controls
All nine controls of the packet remove what they name. By script over the 335 mutations whose file changed since dfc735e1a: each `original` text still occurs exactly once. `tio-technician-sees-invoices` keeps its mutation and points at the billed journey. No older test or control was weakened.

## Not blocking, one line each
- **Production build:** the ruling "every lane, one more gate from 19:57Z" is not met; the record names `tsc` only. By reading, every function the packet exports has a written return type, so TS4058 is unlikely.
- `time-billing-invoice-type` took 213 s alone; the ruling asks for under 200 s only of the repair files, but the reason is the same. GitHub can be twice as slow, so it can pass 300 s there. Fewer visits or a second file would do; raise no limit.
- `draftWords` tells the total of the other draft, summed from its lines, to somebody who may read that invoice type; it does not ask for the right to read its lines. Add the line type to `about`.
- "Issue that draft" is wrong advice when the job has moved to another customer since, or its approval was withdrawn: that draft cannot be issued. Removing the line works.
- `oneSentenceEach` always keeps the LAST sentence. With five people whose names are 50 characters or longer and one long note, the reason (no selling rate) is dropped and the page says "1 more like this." Nothing is billed; put the reasons last or give them the room first.
- The lock has no control, and the two-press test uses one person (as in round 1).
- "Found in no invoice type" has no test; the record says so.

## Join notes
- **BATCH-255** (a3a0b8d19, and 13695d2b7, which adds RATE-CARD-1). A trial merge in memory conflicts in five files only: `ci.yml`, `package.json`, `run-matrix.sh`, `reachability-producers.ts` and `three-in-one-repair.test.ts`.
  - Take THIS packet's version of the repair journey. Its control merges without a conflict and names `three-in-one-repair-billed`; the batch's old one-file journey would leave two copies of one proof.
  - Rung 145 merges silently but is now below 147 (FILL), 148 (PRICED) and 149 (RATE): give it the next free number. If 145 stays, a runtime without this packet accepts the release.
  - Shards 204 to 210 are used by other files in the batch; renumber them in the first line of the test files, `package.json`, `ci.yml` and `run-matrix.sh`.
  - The row "R3 Bill the time" of THREE-IN-ONE-1's record must keep this packet's text ("works"); the batch still says "workaround". COST-MANY-1 changes R4 beside it and the same journey.
- **BILL-TAKEN-1** (2e368b836; conflicts in 13 files).
  - Its press looks for a draft only among its own rows (`docgen-bill.ts:1307`) and has no `openDraftsOf`. At the join it must also ask for `['$time', type]`, and the time press for `['$taken', type]`; Bill lines and the taken press must find each other too. Otherwise one job gets two invoices. Test all three orders.
  - Keep three kinds of lines everywhere. The priced-line refusal here reads `copy` only for `relation`, so time and taken are both refused on priced types: keep that. `projections.ts` asks for the priced rung for `relation` only, which is then right.
  - Its database rules compare source records with order LINES; a time row names the job itself, so they do not meet. Time rows carry no quantity and no source revision; both stay allowed.
  - For its own review: `taken && !now` counts goods on a REMOVED draft of another bill type as billed and says they are "already on a draft". That is B1 of this packet again. Use the lookup built here.
- **CREDIT-PART-1** (7b829dbc7): conflicts in `three-in-one-repair.test.ts` and `three-in-one-setup.test.ts` besides the lists; same rule as above, the count of own types is 29 here. No rule in common.
- **BILLING-FOLLOWUPS-1** (c645e2951): only the lists conflict; `render.ts` merges by itself. A rate plan and clocked time stay two sources; nothing warns when both charge the same work.
- **BOOKED-STAGES-1** (7d80f1ad3): only the lists conflict. The time press writes nothing on the record, so "records cannot be edited here" does not stop it. A step back to an earlier stage counts as approval withdrawn, and a new approval counts from its own moment.

## Not verified
- Nothing was run on PostgreSQL or in a browser. The red and restored runs, gate counts and times are the lane's own; the seven older controls were run red in round 1 only.
- The production build, and the joined tree beyond which files conflict.
