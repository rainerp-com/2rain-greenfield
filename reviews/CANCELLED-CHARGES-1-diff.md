Verdict: REVISE
62c1bce808e68751fda6a9b0f888719afffb30eb

CANCELLED-CHARGES-1, second read: only `git diff d053093d1 62c1bce80`. By reading alone (git show, diff, grep). No test, database or pnpm was run; every figure below is worked out from the code and compared with what the tests assert.

One blocking finding, in the new rule for ruling B. A and C are cured in the amounts. D is answered and tested.

## Blocking

### B1. Which stage "only closes" is guessed wrongly in two ordinary designs: a record that is taken up again is never charged again, and a filed one is charged on

Where: `packages/canonical-model/src/billed-moves.ts` 120-131 (`staysCalledOff`), used by `packages/postgres-provider/src/called-off-times.ts` 127-138, 183-206 and 242-247, and by `takenUpSince` (370-385).

**Case 1, too little.** Made-up type "Berths": Pencilled (first) -> Taken; Taken -> Pencilled ("Put back"); Taken -> Struck off (cancels); Struck off -> Taken ("Take up again"). No stage has a meaning. 100.00 a day from 4 May 10:00, agreed for 90 days. Struck off 9 May 10:00, taken up again 13 May 10:00.
- The code for "Taken": it is not the first stage, not In progress, not cancelled, not Success; actions leave it; `onward` drops the cancelling one and leaves only Pencilled; `liesBefore(Pencilled, Taken)` is true because Pencilled is the first stage. So `staysCalledOff` = true and the taking up is stored as `closed`, which ends no cancelling (`calledOffTimes`).
- Written: 500.00, for good. Right: 5 + 81 days = 8,600.00. 8,100.00 is on no bill.
- Nothing is said before the yes (`takenUpSince` returns null for a `closed` stage). Afterwards the page of a record that stands in Taken says "Cancelled on 9 May ..., and its charges stopped then".
- The same with no way back at all when the working stage has the meaning Success (for example a green "Active"): line 127 answers true before the ways on is asked.
- At d053093d1 both were charged on rightly, so this difference brings it in.

**Case 2, too much (ruling B not kept).** "Struck off" -> "Filed", and "Filed" -> "Struck off" ("Take out of the file"). That action must be marked as cancelling, or Struck off is no cancelled stage any more (`isCalledOff` asks it of every action into it). For "Filed": actions leave it; `onward` drops the one into the cancelled stage; `next` is empty; `next.length > 0` is false. So "Filed" counts as taken up again.
- Struck off on day 5, filed on day 8, agreed end day 90. Written: 500.00 + 82 days = 8,700.00. Right: 500.00.

What I tried in order to disprove it:
- `isCancelled(Taken)` is false: the action into it does not cancel.
- `inProgress` does save case 1, and the ready-made booked record marks its working stages so (`booked-record-draft.ts` 156-157). But Customize offers "Neutral" first and asks no meaning, and nothing warns.
- The test's book (`test/unit/cancelled-charges.test.ts`, "from cancelled to a closing stage...") gives "taken" a way on to "done" and "filed" a way to "taken", so it meets neither case. MOORINGS has no way back out of Taken either.

Cure (one function):
1. A stage that is reached without passing a cancelled one, and out of which a cancelling action leads, is work: never closing, also with the meaning Success.
2. Otherwise it is closing when it is marked Success, or when every action on from it, those into cancelled stages left out, leads back to a stage before it; none left counts as closing too.
3. One design stays open: a stage reached only from a cancelled one, with only a cancelling action out of it ("Reinstated" or "Filed"?). The graph cannot tell them apart; the meaning In progress can. Say that to whoever approves the design, or in the review of the move.
4. Tests: both cases by name in the unit book, Success on the working stage, and one record on the database with "Put back" in its design: 500.00, then 8,600.00 at the end. Give `cc-closing-stage` a partner for the other direction (a working stage counted as closing).

## A to D

- **A, amounts cured.** `quote.ts` 1178-1210, 1303-1315, 1729-1748, 2150-2181. A cycle in advance is kept only where a line stood on a bill before the cancelling, or where the plan states `keepPaidPeriod`. One review serves the press, a stage that bills, the daily run, "Ready to bill" and the charge so far, so all have the same figure. A rent that simply ends early reads as before (`off` is empty). Two sentences are still wrong: F1, F2.
- **B, not cured.** See B1. It works for the design in the tests.
- **C, cured.** `called-off-times.ts` 78-95, 263-307. A line's own move does store its old and new record (`module-runtime-interpreter.ts` 14427-14435), so the times are bounded rightly both ways. A billed or drafted line cannot be moved.
- **D, answered and tested.** A draft from before the cancelling is refused at Issue and made anew: 500.00. A draft of the old program from after the cancelling is issued as it stands (2,800.00) unless Generate is pressed first. Pre-tenant, and the record says so.

## Figures worked out (100.00 a day unless said)

| Case | Owed | Code | Asked by a test |
|---|---|---|---|
| 28 days in advance, 2,800.00 billed, cancelled day 5 | 2,800.00 stays, nothing more, no credit | same | only half, F5 |
| The same, not billed | 500.00 | same | unit and database |
| The same, taken up on day 9, read on day 27 | 2,400.00 | same | unit |
| Cancelled day 5, taken up day 9, cancelled day 12 | 800.00 | same | this one no; the stage times and a similar 28-day case yes |
| 930.00 a calendar month from 1 July 10:00, cancelled 15 July 11:00 | 15 started days = 450.00 | same, billed or in advance | the like: 1,000.00, 903.23 + 300.00 |
| The same, cancelled 15 July 09:00 | 14 days = 420.00 | same | as above |
| Least amount 300.00, cancelled day 2 | 300.00 | same | the like: a least time |
| Cancelled 4 days 1 hour after the start | 5 started days = 500.00 | same | the like: 23:30 |
| Fee of 30.00 with the first bill, cancelled day 5 | 500.00 + 30.00, the fee once | same | yes |
| Line moved from a live record to one cancelled on days 5 to 15 | 30 days = 3,000.00 | same | database |
| Line moved the other way | 20 days = 2,000.00 | same | database |
| Draft made before the cancelling | made anew: 500.00 | same | database |
| 2,800.00 billed, credited in full, then cancelled day 5 | see F3 | 0.00 more | no |
| Taken up again with "Put back" in the design | 8,600.00 | **500.00** | no, B1 |
| Filed, with a way back to Struck off | 500.00 | **8,700.00** | no, B1 |

- Free days: I found no price rule with free days in the domain or the model. An allowance follows the billed time, which is cut the same way.
- Two companies, two currencies: one review is of one record, company and currency, and every new query binds tenant and environment. No amounts can mix. No test asks it (the record says so).
- Charging twice after taking up again: not found. It is one running total less what is billed.
- A company without a cancelled stage: nothing is asked, `off` is empty, the figures and the evidence are as before.
- A rule with ONLY a 28-day price and no day price still asks the whole 2,800.00 on day 5. That is the price rule's own whole block, as in arrears, and not the advance period.

## Filed

- F1. **A false sentence before the yes; take it with B1.** `billing-running-charge.ts` 292, `charge-so-far.ts` 1467-1489. Where the plan states `keepPaidPeriod` (Crypts: cancelled day 5, fetched back day 9) the page promises "never for the time since 9 May"; Generate then writes the kept 28 days whole, those four among them. The amount follows the ruling, the promise does not. It also promises "charge again from this moment" after the agreed end, into a stage where Generate is closed, and for a line whose record is still cancelled. Cure: leave out "never ..." where the plan keeps the period, and say nothing where nothing will be charged.
- F2. `quote.ts` 1303-1315 with 2508: a plan that gives unused time back, 2,800.00 billed and credited in full, cancelled day 5. 500.00 is right, but the page says "it is charged until 1 June": `keptAhead` is filled although that rule keeps nothing. Leave it empty where `used` is set.
- F3. A plan in advance that says nothing, billed 2,800.00 and credited in full so that it may be cancelled: the credit frees no charge (ADR-0083, unchanged), so the five days, 500.00, are never asked, and the page speaks of "a bill that stands". After a void they are asked. Belongs to the record's question for the owner; the refusal should advise Void here.
- F4. `billing-generate.ts` 1278-1292 (`draftedPast`): a fee that repeats with a least time of its own (`minimumTerm`) has a line that ends after the cancelling by right. Drafted after the cancelling it counts as out of date for ever: each press and each daily run makes the draft anew, and the page says "still to bill" beside the draft. Never charged twice. Leave such fees out as `keepPaidPeriod` is.
- F5. Tests: nothing asks `billedBeforeCalledOff` or its wiring in `billing-quote.ts` 738-773; the unit helper writes `billedAhead` by hand. "billed ahead and then cancelled" drops negative differences, so it stays green when the kept period is lost. Assert there that no difference is below nothing, and add one test of the function. Also untested: a stated kept period where a cycle opens during the break.
- F6. The assistant's yes and a workflow step do not carry the taking-up sentence: only the pages ask `wordsBeforeMove`; `operations-agent/src/session.ts` 1866 asks the owner's warnings alone.
- F7. `charge-so-far.ts` 1476-1485: the zone of the first plan of the type is used; with two plans in two zones the moment can be told in the other's time.
- F8. `render.ts` 3694 still tells the owner of a plan that says nothing "an early end keeps the paid period"; after a cancelling that holds only of what was billed.
- F9. "Struck off" -> "Awaiting refund" -> "Filed": the middle stage counts as taken up again. The page says so before the yes, so it is not hidden.
- F10. The record still says BUILDING and holds `GATES_HERE`.

## Controls: can each go red, and on which sentence

- `cc-ahead-not-billed`: yes. On `c.timing?.earlyEnd === 'keepPaidPeriod'` (once in the file). Gives 2,800.00 for 500.00 and 4,400.00 for 2,100.00.
- `cc-billed-ahead-kept`: yes. On `componentId === c.id`. It hangs on the reopened case alone (nothing instead of 1,600.00), see F5.
- `cc-closing-stage`: yes. On the "no action leads on" sentence; "put away" and "done" fall out. It guards one of four sentences and one direction, see B1.
- `cc-moved-line`: yes. On `within`'s `since`; 5 May appears for 6 May. The reading of a line's moves (`stoodOn`) is guarded by the database test only.
- Repaired after renames, same meaning: `cc-its-own-bill`, `cc-lines-too`. `cc-ahead-meanwhile` gave way to `cc-ahead-not-billed`, which follows the ruling.

## Rule Zero, rights, tests

- No type, stage or page name in runtime code; the sentences are general. No page, button, setting, right, grant or migration.
- No test seen weakened. The unit test that held 2,800.00 changed by ruling A. The guard in `g16-linked-reads-s2.test.ts` was widened for the new read and still names every value read.

## Not read

- Results of the wide tests and gates (may still run).
- Skimmed: `cover.ts`, `calendar.ts`, the composed page code around the confirmation, the rest of `lines-moved.ts` and of the interpreter.
- Not read: `service-use.ts`, `meter-readings.ts`, `reached-periods.ts`, the Issue executor, how the daily run picks its records, import, merged records.
