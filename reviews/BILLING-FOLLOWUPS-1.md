Verdict: REVISE
c2a751aa078e7d2be068293ddc3946f110fe7bf7

BILLING-FOLLOWUPS-1, round 1. Read: the three commits `cacd284d7..c2a751aa0`, the review of BATCH-251L, and the parallel
fix `claude/wip-BATCH-251L-fix` at `b242149d0`. N2, N3 and the reused plan ID (N5, the same defect as B1 of BATCH-251L)
are fixed at the cause. But the refusal was relaxed further than N2 asked, and that opens a new silent double charge.

## Blocking defects

**B1 (money, silent, NEW with this diff). A price plan replaced by one of another KIND bills the same days again.**
Where: `packages/canonical-model/src/billing-charge-set.ts:440-453` (`billsAgain`), used at `billing-generate.ts:549-560`.

On the base, any live charge under a plan Generate does not draft refused. Now an old `time` charge stops only a new
`time` component, and an old fee only a fee with the same component ID. A flat price per week or month replacing a
daily price (or the reverse) is seen as different work, so nothing is refused.

Failing scenario (CAD), no plan ID reused:
1. Plan A: time, 30.00 a day, billed every 7 days. An order starts 1 December, no end. Generate and issue: 210.00.
2. The owner goes over to a flat price: rolls A back, then binds plan B: one recurring fixed fee `weekly-hire`, 180.00
   every 7 days, in arrears. Publishes the price.
3. 11 December, Generate. A's charge is `["time",..]`, B has no time component: no clash. B's coverage is empty, its
   cycle 1 to 8 December is due: 180.00 is drafted for the week already invoiced at 210.00.
The base refuses here, names A and says to void. The other way round is the same: 180.00 issued, then daily time drafts
210.00 for that week. I ran the packet's own `chargesBilledAgain` on both: it answers `null`. The rest I traced by reading.

Nobody is told. The go-live preview warns that a new binding also bills earlier dates only when another binding is live
beside it (`render.ts:2483-2493`); after a rollback there is none. The record states the rule, but not this result.

Why "the rule at binding" does not carry over: two plans bound together are the owner's statement that both are owed.
A plan that is gone and one that came after it never stood side by side; more likely one replaces the other.

Fix expected, no migration needed: keep N2 (a fee and a time plan that billed the record side by side), refuse the rest.
For example: a live charge for a PERIOD (time, recurring fee) of a plan that is gone also clashes with any time or
recurring-fee component of a drafted plan that has never charged this record (its `stored.sets` is empty). One-off fees
keep the present rule. In every N2 test the time plan has charge sets, so those stay green. If the orchestrator prefers
the present rule, that is a ruling to write down, with a sentence at go-live; the lane should not decide it silently.

Test that catches it: in `billing-fee-rolled-back` or beside it: bill and issue a week by time, roll back, bind a weekly
flat fee under a new plan ID, Generate; expect `billing.coverageUnknown` and amounts still `['210.00']`; then the reverse.
`billing-followups.test.ts:194` now asserts that an old `weekly` fee never stops time: limit it to plans that billed
side by side. Add a control that removes the new condition.

**B2 (evidence). The record says "gates green in lane" and holds no gate.** `docs/execution/packets/BILLING-FOLLOWUPS-1.md`
lines 24 and 27 are the unfilled marks `@@CONTROLS@@` and `@@GATES@@`; the last commit calls it a "draft record". No test
count and no red control is stated anywhere, so nothing shows that the six controls went red. Fill both before the join.

## The two fixes for the reused plan ID (this packet and BATCH-251L's)
They AGREE on the case the 251L review reported (time plan ID reused for a fee not yet due, another time plan beside
it): both refuse `billing.coverageUnknown`, nothing drafted. They OVERLAP there and do not contradict each other in
behaviour. Neither covers the other, so a joiner must keep BOTH:

| Case | This packet (`chargesBilledAgain`) | 251L (`unaccountedLines`) |
|---|---|---|
| Reused ID, component gone, another plan bills the work | refuses | refuses |
| Reused ID, SAME component ID now another kind (251L lists it as open) | refuses | misses |
| Same plan ID alone, component renamed, new one billed in advance (`arrears.ts:211-216` drops the old lines) | misses | refuses |
| B1 above (another plan ID, another kind) | misses | misses; its base refusal would catch it |

In the third row this packet alone is normally still loud, because the pinned prices disagree. If the record's start time
was moved so that no price window opens at a pinned instant, it is silent. So 251L's check is needed, not a duplicate.

What the joiner must do (trial merge: real conflicts in `billing-charge-set.ts` and `billing-generate.ts`):
1. Keep `chargesBilledAgain` before the reviews, and `unaccountedLines` with `versionUnknown` inside `review`, after
   `coverage` is built and before `coverageEvidence`.
2. Do NOT bring back the old check at the head of `review` (`if (unknown.length) throw coverageUnknown(unknown)`): it is
   the N2 fault. `coverageUnknown` now takes two arguments.
3. Write one comment above `draftedPlans` that says both; both present versions are half true after the join.
4. 251L's PostgreSQL case will fail on its sentence: this packet's check answers first ("under rate plan ... before the
   billing rules changed"), not "under an earlier version of rate plan". Turn the sentence, keep the amounts.
5. **Two controls stop proving anything after the join**, because the other check still refuses:
   `b251l-dropped-component-refused` and `bf1-reused-plan-id-billed-twice`. Give each a case only its own check catches:
   for this packet, the reused plan's fee under the SAME component ID as the old time; for 251L, one plan ID alone with
   the component renamed. Run both red again on the joined tree.
6. Correct "not recognised until coverage returns the stored plan version" in design note 5.3, BATCH-251L.md,
   BILLING-MANY-1.md and the comment on `unaccountedLines`: this packet recognises it when another plan bills the work.
   Design note 5.3 merges without a conflict and then contradicts itself.
7. Way out: 251L's sentence says void only. This packet's record says rightly that voiding does not release the pinned
   prices of the same plan ID. Add "or put the earlier billing rules back" to that sentence too.

## Checked and found right
- N2: the fee issued, only drafted, on an unchanged record, and bound again: nothing charged twice. A draft that still
  holds the old fee takes no new line; the time taken off it goes to a new draft in one transaction, and the database
  refuses to withdraw an issued line.
- Old charges are read after the locks, in the same transaction, through the existing company-scoped function. No
  migration, grant, permission or AI exception. No industry word in runtime code. No owner ruling on tax or currency.
- An unknown occurrence counts as a clash. All six kinds the engine writes are recognised.
- Quotes-only bindings (N4 of BILLING-MANY-1) are still compared, as plans that are not drafted.
- N3: only listed messages without an error code are worded; a lost connection stays a system error.
- Controls: 63 entries in all manifests that mutate a file changed here: each `original` occurs exactly once. The
  re-pointed `bm1-coverage-read-before-lock` keeps its mutation. The six new ones each remove the protection they name.

## Non-blocking notes
1. A blank quantity (or blank end) with ONE binding is still a raw system error ("identity, currency or interval
   disagrees"); the record's list of raw errors leaves it out. It is likelier than a zero.
2. A one-off fee drafted again under another plan with a different component ID is charged again, by the component rule of
   ADR-0083. An owner or the AI drafter who retypes a fee will hit this; the go-live preview should say it.
3. Reused plan ID, same meter component, other stream, beside a plan that reads the old stream: `own.streamId` is the NEW
   stream, so no clash. Customize cannot bind meters today, so nobody can reach it. List it with the stored-stream follow-up.
4. After N2 on a changed record, Generate says "succeeded" while the old fee sits on a draft that cannot be issued. The
   record says so; the person learns it only when pressing Issue.

## Controls that are not genuine
None on this branch. Two after the join, see point 5.

## Join notes
- Shards: 185 gets 230 s here while 251L raises `billing-binding-rollback` in 185 from 135 to 290 s; 179 gets 240 s. Repack.
- BATCH-252 and RENTAL-FORMS-1: conflicts in `ci.yml`, `package.json` and `reachability-producers.ts`; `billing-generate.ts`
  merges by itself. RENTAL-FORMS-1's charge preview runs the same Generate, so its preview must show the new refusals:
  run one of its preview tests on a rolled-back fee after the join.

## Not verified
- No test, control or typecheck was run by me; the record gives no results either. B1 through PostgreSQL is by reading;
  only the pure function was run (Node 22.22.2, a copy outside the repository).
- The third row of the table with a moved start time: by reading only.
