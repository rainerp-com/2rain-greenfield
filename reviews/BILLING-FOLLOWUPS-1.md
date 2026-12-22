Verdict: REVISE
902d75dd46f3882a65c321f722992c0650c8738d

BILLING-FOLLOWUPS-1, round 3. Read: the lane's own commits after `99d6c6b26`, and what the merges of BATCH-253 `3fe4ec9f6`
and `claude/older-controls-254` changed by hand. The pure functions and unit tests were run in a copy of the tree; no database.

Round-2 B1 and B2 are closed at the cause, and there is now really one question for Generate, the preview and the charge so far.
One order of steps still lets a week be paid twice, silently, because a total can pay for a week that no line names.

## Blocking defect

**B1 (money, silent). A week the daily invoice already paid for is billed again at the flat price when the start, or the
hand-over, was corrected in between.**
Where: `periodBilledBefore` (`packages/canonical-model/src/billing-charge-set.ts`) compares the days stored when the line was
drafted. A running total may since have set that same amount against another week, and stores that nowhere.

Failing scenario (CAD), run with the packet's own functions (`reviewArrearsCharges`, `chargeSetOf`, `chargedBefore`):
1. Plan T: time, 30.00 a day, every 7 days, in arrears. Order starts 1 December. Generate, issued: I1 = 210.00, days 1 to 8 Dec.
2. The hire really began a week later. The start is corrected to 8 December.
3. 15 December, Generate under T: owed 8 to 15 Dec = 210.00, already charged 210.00, so nothing is drafted and the week is
   closed. The engine has now used I1 to pay for 8 to 15 December.
4. T is replaced by F, flat 180.00 a week. Generate under F starts from 8 December. I1 is kept with 1 to 8 December, the days
   do not meet, nothing is refused: 180.00 is drafted for 8 to 15 December and the answer is "succeeded".
The customer is billed 390.00 for one week of hire. Step 3 is not needed: without it the same 180.00 is drafted beside I1.
Output of my run: `T [21000, days 0-7]`, `T drafted []`, `T nothingDue`, `F drafted [18000, days 7-14]`.

The same happens without moving the start, when the time is billed by actual use and only the hand-over is corrected from
1 to 8 December: F costs nothing for the unused first week, so nothing meets I1, and the second press drafts 180.00.
BATCH-253 alone refuses here (any live charge of a plan it does not draft), so this packet opens it. The record lists that
"a running total nets ... the sum is right"; after a change of rule the sum is no longer right.
If F itself had billed week one, the engine would refuse after the move (`issuedChargesUnmatched`). T coming after F does not:
it drafts 210.00 beside the 180.00 of the week that never was.

Fix expected: a standing charge of a rule that is gone, for days the record no longer runs on (before its present start, or
where nothing was in use), counts for every day until it is voided. Refuse with the sentence that exists; its way out (void the
invoice) works. The present start is `first.evidence.anchor`; the days in use are in the review's coverage. A component that stood
beside the gone charge stays free, as now.
Tests: both cases above through PostgreSQL (still only 210.00 standing, `billing.coverageUnknown`; void I1; then 180.00 once), the
charge so far refusing the same, and a control that removes the rule. Add "move the start by a week" and "correct the
hand-over" to the steps of the generated test; its account must then also hold: what stands never exceeds what the record owes.

## Should be fixed in the same round (loud, so it does not decide the verdict)

**N1. Time beside a weekly or monthly fee billed IN ADVANCE still stops when the fee's rule is retired, always, not only "before
the time beside it was first billed" as the record says.** On 8 December Generate drafts time 210.00 (1 to 8), fee 25.00 (1 to 8)
and fee 25.00 (8 to 15). The fee is retired. On 15 December the time for 8 to 15 meets the second fee, the earlier time line does
not, so it is refused, and every later week too. The two were drafted in one press. An advance fee is always one period ahead,
so no moment is a good one. Run with `chargedBefore`: refused for 8 to 15 and again for 8 to 22 December.
The way out costs money: voiding takes the 25.00 back and it is never billed again. The sentence warns of that only when ANOTHER
gone charge is on that invoice (`beside` leaves out the charge itself), so with only time beside it the person is not told.
"Put the earlier billing rules back" only moves the fee one period further ahead.
Fix: a component also stood beside a gone charge when both were drafted by the same press (`billing_charge_sets.invocation_id`);
do not use "stood at the same moment" alone, that opens round-2 B1 again. Always say that the voided charge is not billed again.
The packet's test uses a fee in arrears only.

## Checked and found right
- One function: `refuseChargedBefore` over `chargedBefore`, in Generate before and after the review, above the preview's exit, and
  in the charge so far over every period it follows. The assistant, a workflow and a page press all run the same executor. Nothing
  else writes `billing_record_charge_set`. Billing by button and hours are other suppliers and never asked this; unchanged.
- Stored days: my own random walk over the pure functions, about 78,000 orders (42,000 of them with rules that
  replace each other), up to 16 steps and 8 weeks, with an account of its own: two daily and two weekly plans, time and fees in advance and in arrears, day/week/four-week prices, a free first week,
  a changed quantity, an end added, moved and removed, lines stripped of their days, drafts left standing, invoices voided in any
  order, a rule rolled back several times, a clock change. No day was charged at two replaced prices, no line's days missed a day
  it charges for, every refusal between replaced prices had a way out that led out. (It did not move the start; that is B1. Time beside a
  rolled-back fee stopped only as in N1 and note 1.)
- Two at once: coverage rows are locked before anything is read; `supplied_at` and `released_at` are clock times written after
  that read, so a void during a waiting press cannot make a replaced line look as if it had stood beside.
- Currency, customer and company: a gone charge in another currency still refuses, with its currency named; another customer is
  refused as before; two records on one plan have their own coverage. Customer prices stay pinned.
- Migration 0241 against 0082 (the last definitions; 0227 only calls them): only `covers`, `currency`, `suppliedAt` and `releasedAt`
  are added; same signature, SECURITY DEFINER, search path, revision check and order of writes; no grant, no lock change.
- Lines written before it: days unknown, so they count up to their end. Refused, never billed again.
- The merges: `reviewChargeBinding` kept, the old refusal at its head removed, both sides' checks and tests kept.
- The generated test (20 s here, 2 of 2) keeps its own amounts per day and compares every line's cents with them; it is
  independent of the stored days. It copies Generate's order of steps by hand, so a change there must be made in both.
- Approver's sentences are true; no industry word in runtime code; no owner ruling taken; no permission or AI exception.
- `billing-followups` 10 of 10, `billing-drafts` 18 of 18.

## Non-blocking notes
1. Where a line's total also corrects days, it covers every day, also a free week. Then time beside a rolled-back fee stops after a
   quantity change if one week had no price. Named, rare today; see the join note on RATE-CARD-1.
2. A draft of a rule that is gone, which a person has archived, still counts as standing. The sentence calls it "a draft that can no
   longer be sent" and offers only the old rule. An archived draft bills nobody; let it go.
3. Before the review `sendable` compares only the record's revision. After a return was recorded (its own counter) or the parent
   changed, "issue the draft, then void it" is offered though that draft cannot be issued. The second way out works.
4. A gone draft on another invoice type is looked up under the present type, so it is always called unsendable.

## Controls that are not genuine
None. Every `original` in the changed source files occurs once (the workflow file was not in my copy). The four controls with a
pure test go red here for their stated reason; the ones that need PostgreSQL were read only.

## Join notes
- All four neighbours clash in `ci.yml`, `package.json` and `reachability-producers.ts`, and all but PRICED-SUPPLY-1 in
  `run-matrix.sh`; `render.ts` merges by itself.
  0241 needs 0231 to 0240 beside it. New shards 205 and 206.
- RATE-CARD-1 (`97da203aa`): one source conflict, `untilNothingIsDue` in `charge-so-far.ts`: keep `BillingChargeLine[]` for `drafting`
  AND return `reasons`; the later `refuseChargedBefore` call still needs `drafting`. Outside the conflict: (a) "rates used and why" is
  written for the reviewed period, but a voided first week is now printed as the first week: test the words on that line; (b) its
  extra covers in `calculate` run again for each instant `owedThrough` asks: skip them there; (c) with "three weeks = 1,000.00" the
  fourth week costs nothing and has no line, so note 1 becomes an ordinary case: test a weekly fee rolled back beside it.
- HOURS-TO-BILL-1 (`dfc735e1a`): no source conflict. Hours billed by the button and a time rule on the same job do not see each other.
- BILL-TAKEN-1 (`20d915fe7`): its `0231_supplied_quantity_claims.sql` must become its assigned number; 0241 reads `supplied_at` and
  `released_at` of `open_item_supplied_lines`, so that migration must keep both.
- PRICED-SUPPLY-1 (`a85fbd36d`): nothing shared but `render.ts` and the lists.

## Not verified
- Nothing on PostgreSQL or in a browser. That a person can move the start of an issued order was read (the refusals speak of it),
  not pressed. The lane's gate and control counts are its own. The parts of the merges in test lists were skimmed.
