# CANCELLED-CHARGES-1 — A cancelled record charges for no time after it was cancelled

Status: CODE FINAL
CI tier: pull request
Branch `packet/CANCELLED-CHARGES-1` from `d11d42a25` (packet/BATCH-283). Critical: money. No migration, permission, grant, role, account, tax rule, setting or reader number.

**Rule zero:** which blocks make this, and can a company build the same without us? The engine's own calculation, for every charge plan; it is shown by the block "charge so far" that exists. A company makes the record type, its stages, the mark "this action cancels the record" and the plan in Customize. Proof: Moorings, Kilns, Lofts, Vaults and Racks, whose cancelled stage is called "Struck off"; no name of them is in the program.

## What existed
- "Cancelled" is one rule already (`isCalledOff`, `cancelledStagesIn`), by the owner's mark, never by a name.
- Every accepted change of a stage is stored with its moment (`trust_business_change_documents`).
- One review (`reviewArrearsCharges`) is behind Generate, its preview, the daily run, the charge so far, "Ready to bill" and a stage that prepares the bill. A loss ends a service there.
- A cancelling move is refused while a booking is open, and while an issued bill stands (BILLED-STANDS-1).
## What was missing
- The review never asked whether the record was cancelled, so time and repeating amounts went on.
- Nothing left out the time between a cancelling and an opening again.
## What was built
- `called-off-times.ts`: when the billed record, or the one it is a line of, was cancelled and opened again. One read for a page. A type without a cancelled stage is not asked.
- `calledOff` in the evidence of a review; `canonical-model/called-off.ts` cuts that time out before any price, fee or allowance is counted. Without it the evidence has the same bytes.
- One sentence at the charge so far: "Cancelled on 16 May 2026, 09:00, and its charges stopped then: CAD 1,300.00 for the time before is still to bill." A record with lines says it once.
- The words beside "this action cancels the record" in Customize say what it does to charges. ADR-0083, one paragraph.

## Claims, with amounts
1. 100.00 a day and 50.00 for every ten days on one record: cancelled on day 12 at 09:00, 1,200.00 and 100.00; at 23:30, 1,300.00 and 100.00; 200 days later nothing more.
2. 120 / 480 / 1,200 for 28 days, a fee of 30.00 once: cancelled on day 30, 1,200.00, 240.00 and 30.00. 1,000.00 a month from 4 May, cancelled 10 June 09:00: 903.23 and 300.00.
3. Cancelled before the first day: nothing, also no fee and no least time.
4. **In advance, cancelled on day 5, not billed yet (ruling A):** 500.00, not 2,800.00; by month to 10 June 1,203.23; 480.00 and at the 28-day price 1,200.00. Opened on day 9: 2,400.00. Whole only where it was billed before, or where the plan states `keepPaidPeriod`; then the page says until when it is charged.
5. Opened again: 5 days, 17 days cancelled, 6 days: 500.00 and 600.00. Cancelled, then "Filed" (ruling B): nothing more; fetched back, it counts from then.
   **A working stage with "Put back" to the first one (second read, B1):** 500.00, taken up on day 9, and 8,600.00 at the end; also when it is marked Success.
6. The action that cancels prepares the bill itself: the page names 1,200.00, 240.00 and 30.00 before the yes, and those are drafted once. The way back takes the draft off.
7. Two people at one moment: once. A bill seen before the cancelling is not made after it.
8. A cancelled record with three lines: 400.00, 1,200.00 and nothing. A line moved to another record (ruling C) brings its own days: 3,000.00; and 2,000.00 the other way.
9. **Issue (ruling D):** a draft made before the cancelling is refused, and Generate makes it anew. A draft made after it by the old program is issued as it stands; pressed first, Generate makes it anew: 500.00 instead of 2,800.00.
10. Billed ahead, credited in full, then cancelled: 1,000.00 stays as billed and nothing else is asked; taken up on day 9, the next period is due on day 28.
11. The sentence before the yes of a taking up has one source: the page, a board, the assistant and a workflow step read the same. It is silent where nothing will be charged, and a plan that keeps its period promises no "never".

## Decisions
- What the plan itself says of an early end still counts: a least time, a least amount, "billed to the agreed end", a stated kept period. That is the "existing choice" of the brief; the page then says until when it charges.
- A stage limit on Generate stays as it is: where Cancelled is not among its stages, nothing is generated there, also not for the days before.
- A meter read once a period: its last period ends at the full minute of the cancelling, so its reading can be entered for that minute.

- Which stage only closes a cancelled record (`staysCalledOff`): a stage reached without a cancelled one, with a cancelling action out of it, is work. Otherwise it closes when it is marked Success, or when nothing leads on but back. One reached only from a cancelled stage, with only a cancelling action out of it, closes unless it is marked In progress; the owner reads that where the design is approved.
- Where a plan bills ahead and gives no time back, the refusal of a cancelling advises only to void the bill: a credit would free no day (F3).
- Two plans with two time zones on one record: the sentence before the yes names the time in the zone of the first (F7).
- "Struck off", then "Awaiting refund", then "Filed": the middle stage has a way on, so it counts as taken up again; the page says so before the yes, and In progress or Success on a stage decides it (F9).

## Question for the owner
**An issued bill stands: cancelling is refused until it is void or credited in full** (BILLED-STANDS-1, unchanged here). So a hire with its first month invoiced cannot simply be cancelled; void, cancel, and the days before are billed once more. May a bill of a charge plan stand while its record is cancelled, now that its charges stop there?

## Controls (`test/evidence/CANCELLED-CHARGES-1.expected-red.json`, 11)
`cc-goes-on`, `cc-time-between`, `cc-before-its-start`, `cc-ahead-not-billed`, `cc-least-time-kept`, `cc-its-own-bill`, `cc-lines-too`, `cc-billed-ahead-kept`, `cc-closing-stage`, `cc-working-stage`, `cc-moved-line`. Re-pointed, same meaning: `credit-ahead-down-time-once`, `pr1-correction-lost-between-bills`, `pr1-costless-period-hides-the-next`.

## Where this stands
Finished; nothing is open for the lane. The orchestrator accepted 62c1bce80..f5d4f92e0; after it only this record and one declared kill in the evidence file changed. packet/BATCH-283 is merged at b3fdd18bcb, not later.
- Whole-tree typecheck, eslint, boundaries, regen, shard packing, app, demo and lineage checks: clean. Expected-red: 8,550 entries valid; all 11 controls and the 3 re-pointed ones red and restored.
- Unit, every file: green. Two whole-chain compiles passed their 90 seconds beside other work (`fab-project-discovery`, `logistics-discovery`); alone 56 and 90 of 90 pass. Integration: 484 pass, 30 files.
- PostgreSQL: own files 13 and 5; 59 neighbour files, 401 pass, 0 fail. Largest database 135 MB.
- Architecture: 6 reds, all need real Docker or a user other than root (three "matrix pre-lock/refuses to start", "matrix lock and legacy-process waits", two "cannot record its lease").
- Not verified: GitHub's own run, clicking in a browser, check:schema, check:reachability, check:language-coverage (they need the full run). `tasks-rental`, tasks 31 and 37, was red on the untouched base too.

## Review
First read (`claude/review-CANCELLED-CHARGES-1-code`): REVISE at d053093d1; rulings A to D are built. Second read (`claude/review-CANCELLED-CHARGES-1-diff`): REVISE at 62c1bce80, one point; B1 and F1 to F10 are cured or named above. To be read again: the difference since 62c1bce80.

## Filed
- From the first review: a record in a cancelled stage without a stored change of it counts from the moment of the review (F3; no way to make one was found). Who reads a line reads when its record was cancelled, never by whom (F5). More than 256 cancellings of one record are refused; a parent's parent is not asked (F6). No test yet of a break together with a booking's use, nor of a second company (F7).
- The bill a cancelling prepares ends at the start of that press, the stored moment is milliseconds later: a price counted by the millisecond could ask a cent more.
- Several cumulative meter readings on a record that was opened again wait for readings at both edges, or are billed by hand.
- "Cancelled" is read by today's design: an action marked as cancelling later also counts for records it moved before.

## Test it yourself
1. A record type with a day price of 100.00 and an action marked "this action cancels the record", with a way back. Start it five days ago, press the action: the page says when it stopped and "CAD 500.00 ... still to bill".
2. Generate charges: 500.00. Tomorrow: nothing more.
3. Press the way back: from then on it counts again, and the page names the time that is not charged.
