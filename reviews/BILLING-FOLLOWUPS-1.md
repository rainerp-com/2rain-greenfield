Verdict: REVISE
99d6c6b26a596f416edb9ba953a7ba495e126b3e

BILLING-FOLLOWUPS-1, round 2. Read: the lane's own commits after `c2a751aa0` (what the merges of BATCH-251L brought in is
left out), BATCH-251L `12b491d25`, RUNNING-CHARGE-2 `4c6dc0069`, BATCH-253 `6c350416c`. By reading only.

Round-1 B1 is closed for the orders the review named: daily then flat, flat then daily, void and bill again, ID used again.
Round-1 B2 is closed: the record now states its controls and gates. But the new check compares the days PRINTED on a new
line, not the days its amount is for. For time those can differ, and one more order of steps still bills a week twice.

## Blocking defects

**B1 (money, silent). A voided FIRST week, billed at a flat price, is billed again by the day when the earlier rules return.**
Where: `periodBilledBefore` (`packages/canonical-model/src/billing-charge-set.ts:555-606`) trusts the period `chargeSetOf`
gives the line (`:275-311`), called at `packages/postgres-provider/src/billing-generate.ts:826`.

Time is rated as one running total from the service start, but its line is labelled from the review's cycle start
(`quote.ts`, the `occurrenceId('time', band.id), periodStart` call). `chargeSetOf` reaches further back only as far as the
earliest LIVE line. When the first week is released and a later one is live, the money for week 1 is labelled as a later week.

Failing scenario (CAD), reached by using both ways out that the new refusal itself offers:
1. Plan T: time, 30.00 a day, every 7 days, in arrears. The order starts 1 December, open. Two Generates, both issued:
   I1 = 210.00 for 1 to 8 Dec, I2 = 210.00 for 8 to 15 Dec.
2. T is rolled back; plan F, flat 180.00 a week, is bound. Generate refuses. When it names I1's charge, the person voids I1.
3. Generate drafts F for 1 to 8 Dec, 180.00: right, since I2 does not touch those days. It is issued. The next Generate
   refuses, for I2, and says: void it, "or put the earlier billing rules back".
4. The person puts them back: F rolled back, T bound again with the same terms. 17 December, Generate:
   - `chargesBilledAgain`: a flat fee and a time plan share no work: null. `unaccountedLines`: none.
   - checkpoint 15 Dec (I2). The last closed cycle is reviewed again: start 8, end 15 Dec. Owed 14 x 30 = 420.00, live
     210.00, difference 210.00. The only live line starts 8 Dec and there is no gap after it, so the line is labelled
     8 to 15 Dec, as a "supplement" of I2.
   - `periodBilledBefore`: F's 1 to 8 Dec and the new 8 to 15 Dec do not overlap: null.
   - 210.00 is drafted. Week 1 is now billed at 180.00 AND 210.00, and the answer is "succeeded".
A week later it is the same: one line of 420.00 labelled 15 to 22 Dec that holds week 1.
BATCH-251L alone refuses here (any live charge of a plan it does not draft), so this packet opens it. The wrong label is
older (s3b tests a voided SECOND week, never the first), but until now only words hung on it; now the guard does.

Fix expected, no migration: judge a time line by the days its amount is for. Best at the cause: `chargeSetOf` receives the
service start (`first.evidence.anchor`) and, for a time line, looks for uncovered days from there. That also corrects the
invoice period and the false "supplement". A test with a zero-priced first week must say what the label then is.
Fee lines carry their own exact period and need nothing.
Tests: (a) in `billing-drafts` beside "finding 8": issue three weeks, void D1, expect `[['D4', 0, 7, '21000']]` and no
supplement; (b) through PostgreSQL the four steps above: `billing.coverageUnknown`, live amounts still 180.00 and 210.00.
A control that restores the old start of the search and kills (b).

**B2 (loud, not silent, but new since round 1 and it is the packet's own N2). Time beside a rolled-back WEEKLY fee stops
again, and the way out in the sentence does not work.**
Where: `billing-generate.ts:825-832`. `withdrawn` lines are taken out of the list that is searched for charges that are gone
AND out of the list that proves a component already stood beside the gone charge.
Scenario: time 210.00 and a weekly fee 25.00 for 1 to 8 Dec, on one DRAFT. The fee rule is rolled back. Anything on the
order is edited. Generate: the 210.00 is stale, so it is withdrawn and drafted again, but its old line no longer vouches for
it. Refused: "already billed 25.00 ... would bill some of those days again. Void the invoice ... (issue it first if it is
still a draft)". That draft cannot be issued (`openItem.lineSourceChanged`; the packet's own N2 test shows it), so it cannot
be voided. Only putting the fee rule back helps. At `c2a751aa0` this case billed. The tests have a one-off fee only.
Fix: remove the withdrawn lines only when looking for GONE charges, and let them count as having stood beside one; they
were themselves admitted beside it. Test: the N2 "only drafted" case with a weekly fee. It needs its own control.

## Checked and found right
- Daily to flat and back, replaced, bound as quotes only, one plan ID used again (component dropped, or the same component
  of another kind): each is refused by one of the three checks. All other live charges are read after the locks in the same
  transaction. Two presses: the second waits on the coverage rows and finds the first's lines. Void then Generate bills once.
- BATCH-251L's guard is intact: `unaccountedLines` stands before every "nothing due", after `coverage`, before
  `coverageEvidence`; the old refusal at the head of `review` is not back. Both sentences offer the earlier rules.
- The new vouching rule cannot be earned by the replacing plan with a line whose label is right: its first overlapping
  line is always refused.
- One-off fees stay allowed, meters are compared with meters only, both as ruled; the record says so.
- No migration, grant, permission or AI exception. No industry word in runtime code. No owner ruling taken.
- 65 control entries that mutate the files changed here: each `original` occurs exactly once. The new and re-pointed ones
  (`bf1-other-kind-of-price-billed-twice`, `bf1-reused-plan-id-billed-twice`, `b251l-dropped-component-refused`) each have a
  case that only their own check catches.

## Non-blocking notes
1. "Issue it first if it is still a draft" is untrue in all three sentences once the record has changed: that draft can be
   neither issued nor voided. Say then only: put the earlier rules back.
2. Approver's text (`packages/customization/src/render.ts:2492`): the next Generate "also drafts these charges for its earlier
   dates, even when its other charges are already invoiced". Where a plan that is gone billed those days, NOTHING is drafted,
   also not the other plans' charges. A plan bound after a rollback, with none beside it, gets no sentence at all. Add one:
   records already billed for those days under a plan that is no longer bound are refused until that invoice is voided.
3. Voiding releases every charge on that invoice. One whose rule is also gone (a cleaning fee) is never drafted again and
   nobody says so. Add to the sentence: charges on it whose rule is gone are not billed again.
4. The sentence names one charge, in line-ID order and without a currency. With three old weeks the person voids and presses
   three times. Name the earliest, say how many there are, add the currency.
5. A stale draft line of a component the plan no longer has is withdrawn without a word (BATCH-251L's rule); in BATCH-253
   the preview names it.

## Controls that are not genuine
None.

## Join notes for packet/BATCH-253 (trial merge: 8 files conflict)
`billing-generate.ts`, `billing-quote.ts`, `billing-many-possession.test.ts`, `owner-clicks-second-approver.test.ts`, `ci.yml`,
`package.json`, `run-matrix.sh`, `reachability-producers.ts`. BATCH-253 has moved the review into `reviewChargeBinding`, so:
1. NEITHER side of the big conflict is right. This packet's side brings the old inline `review` back; BATCH-253's side drops
   `others`, `left`, `allLines`, `chargesBilledAgain` and `heldBack`. Keep `reviewChargeBinding` and put those before its loop.
2. Outside the conflict marks, `reviewChargeBinding` still opens with `if (unknown.length) throw coverageUnknown(unknown)`.
   Delete it (it is the N2 fault) and `draftedPlans` with it if unused. Keep `unaccountedLines` where it stands.
3. `if (previews.has(r)) throw new ChargesPreviewed(charges)` lands BEFORE `periodBilledBefore`. Move the preview below it,
   or the preview shows 180.00 and the press then refuses. Test one preview on the flat-after-daily case.
4. "Charge so far" (`charge-so-far.ts`) calls `reviewChargeBinding` alone. Once 2 is done it has only `unaccountedLines`
   left and would show 180.00 unbilled for a week already invoiced. It needs all three checks: `chargesBilledAgain` over the
   record's whole live set, and `periodBilledBefore` over the lines of EVERY period `untilNothingIsDue` followed. Put them in
   one shared function that Generate, the preview and the panel all call. `billing_charges_page` is asked for the drafted
   plans only: ask also for the IDs in `livePlans` (at most 16 a call). No migration is needed. RUNNING-CHARGE-2 today
   carries only BATCH-251L's two checks. Add a panel test and a control that drops the shared function from the panel.
5. `billing-quote.ts`: keep BATCH-253's `rowRead` reuse and wrap both of its paths in `billingAnswer`.
6. The control `b251l-dropped-component-refused` merges to the right text by itself. If the checks move to a shared function,
   the `original` texts of the bf1 and bm1 controls on `billing-generate.ts` move too: re-point them and run them red.
7. Shards 179, 185 and 189 carry new times (240, 350, 290 s); repack.

## Not verified
- Nothing was run: no test, control or typecheck. Both defects are traced by hand through the code named above.
- The gate and control counts in the record are the lane's own.
