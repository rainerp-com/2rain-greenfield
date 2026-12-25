Verdict: ACCEPT
b811eac8e3436d100b51ac574b7704c895a77cd1

# MONEY-ASKS-1, round 4 (Critical: money)

Read only, 7b6c3bcd4..b811eac8e; nothing was run. The open point is done. No wrong amount of medium weight is left, no wider right, no fault under rule J. Two controls must be re-pointed at the join or their gate fails.

## The open point (R1b): done

- `packages/canonical-model/src/let-go.ts:69-76`: another bill is taken for its stored days only when they lie inside its printed period, else for the printed period. A bill that also corrects earlier ones is printed for its own week, so it no longer touches the waived week.
- `packages/postgres-provider/src/billing-generate.ts:1439-1440`: where the printed days overlap in part, nothing is drafted and the page says why, with a way out ("Bill it again", or by hand).
- `billing-generate.ts:1182-1185` and `billing-corrected.ts:426-459`: there the waived line counts as nothing, so only what is surely too much is said, and it can be credited (`unused-time-plan.ts` no longer refuses).

Worked by hand, checked with a small sum of my own. Bill 1 is waived. "Down" = days of period 1 that were down; "later down" = days of period 2 entered after bill 2 was issued.

| Price | Down entered | Waived counts | Bills 2, 3, 4 | Cost of all four |
|---|---|---|---|---|
| 30.00 a day, weekly; down 3-4, later 10 | after the waiver | 150.00 | 210.00, 180.00, 210.00 | 750.00 = 150.00 + 600.00 |
| the same | before bill 2 and the waiver | 150.00 | 150.00, 240.00, 210.00 | 750.00 |
| at most 180.00 a week; down 3-4, later 10-11 | after | 150.00 | 180.00, 150.00, 180.00 | 660.00 |
| the same | before | 150.00 | 150.00, 180.00, 180.00 | 660.00 |
| at most 600.00 for 28 days; 10 down, later 9 | after | 540.00 | 600.00, 570.00, 600.00 | 2,310.00 |
| the same | before | 540.00 | 540.00, 630.00, 600.00 | 2,310.00 |

- "Before": bill 2 took 60.00 (30.00 at the week price) off for bill 1, which then still stood. After the waiver bill 3 asks that back once. Without a later down day bill 3 is 270.00, 210.00 and 660.00. Right by the ruling.
- If the hire ends right after bill 2, the 60.00 is a bill of its own, printed for week 2, so it does not block later reviews.
- A 28-day bill made early because its price was reached, then waived: it now counts what the time costs so far (`let-go.ts:85-91`). It cannot be asked again: a bill is made only once the price is reached, and at that moment the waived line counts the whole 600.00 too.
- Time billed ahead still counts in full while it runs, and after an early return what its time costs.

## Tests and controls

- Not weaker. The rent test goes two bills further (180.00, then 210.00), with and without down days in week 1. In "Goes on" the expected end is now 150.00 + 210.00 + 210.00 = 570.00 = 19 days, which is right. A bill with overlapping printed days drafts nothing, and 210.00 too much on standing bills is still said.
- 680 control texts in files this branch touches were counted. The two new ones match exactly once. **Two older ones of this packet no longer match**, because round 4 changed those lines (`test/evidence/MONEY-ASKS-1.expected-red.json`):
  1. `security-taken-for-a-payment`: must be `  if (now > possible && !plan.partOfPrice) {` with the replacement `  if (now > possible && !plan) {`.
  2. `above-the-price-unsaid`: must be `        ...(above && { [HELD_ABOVE_WORTH]: above }),`.
  Both corrected texts match exactly once. Run both again in the joined batch.

## Smaller points, none blocking

1. `let-go.ts:82`: not only a meter reading but also a one-time fee stays "as billed" when it is waived. Example: B-1 210.00 stands; B-2 of 210.00 rent and a 75.00 return fee is waived; the return is then taken back and the unit is out on day 16. Cost 480.00 less 210.00 less 285.00 reads as 15.00 too much; it is 60.00 still to bill. It lasts until the unit is back and the fee is due again. The record's known limit names only meters: add the one-time fee.
2. Where nothing can be told, billing stays stopped for that record, its other charges too, and it stays on the list "a person does these" even after someone billed by hand; only "Bill it again" ends it. Rare (bills printed for parts of the same days). Say it in the record.
3. Status line `docs/execution/packets/MONEY-ASKS-1.md:3` still says BUILDING.
4. Closed from round 3: the figures stand on the hold's page (without amounts for whoever may not read them), the drafts-only answer and the meter are written as limits, the PostgreSQL rent test is named in its control.

## Crossings for BATCH-273 (on 271 at 7e3792592 and 272 at 732a0d354)

1. **"Bill it again" beside shares (BILLED-STANDS-1): needs a check, not only a test** (`db/migrations/0304_void_asks.sql:190-230` frees every waived line at once, in any order). 271 refuses to void a bill while a later share of the same price stands (`laterSharesStand`), because shares are taken back last first. "Bill it again" releases a share in the same way and does not ask that. Example: 40 % of 1,000.00 waived, 600.00 issued after it, then "Bill it again" on the 40 %. Ask `laterSharesStand` there too; joined test with these amounts.
2. **Void itself:** both change `#void` in `open-item-capability-executor.ts`. The shares check must run for both answers, before anything is written. 271 already counts a void bill that keeps its claim as "nothing stands" (`billed-stands.ts:385`): test that a job with 182.00 waived can be cancelled, and that a waived later share does not stop the void of an earlier one.
3. **SECTIONS-ONE-BILL-1:** `docgen-bill.ts` is changed by both. One bill of several sections, one of them waived: the next bill must leave it out, and the worth for a deposit too.
4. **272 (sales tax):** `billing-generate.ts`, `docgen-bill.ts` and `open-item.ts` are changed by both. A rent bill with tax, voided "not billed again": the reversal and the tax report take the tax back once. A deposit where the tax comes from 272's new rules must still say "not compared". Income spread over months (`0307_income_over_months_waits.sql`) after such a void.
5. **Migrations:** 0304 is taken in both batches (271 goes to 0316, 272 to 0309): renumber last. No migration of 271 or 272 restates `open_item_mark_supplied` or `open_item_supply_lines`, so this packet's texts are the ones to keep.
6. **HIRE-FAULTS-2, MADE-PLAN-1, WAITING-STOCK-1:** no shared rent file; only shared lists, `surface-runtime.ts`, `component-registry.ts`, reader numbers and the Customize kinds. To be remade: schema snapshot, company-rule pins, reader 227, test shards. PROOF-2 rows MAKE 32 and REPAIR S38 are to be turned.

---

# Earlier rounds

Round 3 was REVISE at 7b6c3bcd428c585cb9a0080d1b4583fb6134245c.

# MONEY-ASKS-1, round 3 (Critical: money)

Read only, 4bd64944d..7b6c3bcd4; nothing was run. R2 is done. R1 is done for the bill that follows, but the same 60.00 is lost again one or two bills later. One blocking point, with a small repair.

## Blocking

**R1b. After one correction in a week the customer does pay for, the waived week counts in full again.**
- `packages/canonical-model/src/let-go.ts:93-96` (`waivedCounts`): when another live line covers waived days AND other days, the answer is "cannot be told" (null). `packages/postgres-provider/src/billing-generate.ts:1181-1186` (`countsAs`) then counts the waived line at its full old amount, and the next bill is drafted from that.
- Such a line is ordinary, not rare. `runningCover` (`packages/canonical-model/src/billing-cover.ts:122-172`) gives a bill "every day since the start" as soon as it also corrects an earlier bill, for instance by one down day entered after that week was invoiced.
- Example at 30.00 a day:
  1. Days 1-7 = 210.00 waived. Days 3 and 4 were down: it counts 150.00. Right.
  2. Days 8-14 = 210.00 issued. Right.
  3. Day 10 was down too, entered afterwards. Bill 3 on day 21: 18 days = 540.00, less 150.00 and 210.00 = 180.00. Right, but it is stored as covering days 1-21.
  4. The waived week meets that line: "cannot be told", so it counts 210.00 again. Bill 4 on day 28: 25 days = 750.00, less 210.00, 210.00 and 180.00 = **150.00 instead of 210.00**. The 60.00 of round 2 is gone after all.
- The page does say "no amount is named: look at the bills of this record by hand", but the bill is drafted with the lower amount all the same.
- The same without any down time in the waived week: the money is right, but from bill 3 on that sentence stands on the record for good. It hides what is really too much on other bills (`billing-generate.ts`, `untold ? WAIVED_UNTOLD : ...`), and `unused-time-plan.ts:369` refuses a rightful credit.
- Second way in: down time entered, week 2 drafted at 150.00, and only then B-1 voided "not billed again". Week 2 stays at 150.00 instead of 210.00.
- Repair: a line whose stored days are wider than its printed period is taken for its PRINTED period here (`periodStart` to `periodEnd`). Bill 3 is then days 15-21, does not meet the waived week, and it counts 150.00: bill 4 is 210.00. In the second way in, 60.00 more is billed, which is right. Only where the printed periods overlap too is it "cannot be told", and then the next bill must not be lowered by the unknown amount: draft nothing and say why.
- Test: the lane's own test "down time inside a week that was let go" already enters day 10 at its end; go on two bills from there: 180.00, then 210.00. The unit case with a line over days 1-14 needs one more with a narrower printed period.

## Round 2, point by point

- **R1, the examples: done.** A (week 2 not billed): 12 x 30.00 = 360.00 less 150.00 = 210.00. B (week 2 issued): 360.00 = 150.00 + 210.00, no credit asked. C (later start, 11 days = 330.00): 120.00 waived + 210.00 issued, nothing owed. Ends sooner, 8 days = 240.00: 210.00 + 60.00 is 30.00 too much, on the live bill. All four are in PostgreSQL tests. Claim 6 and the "newest line first" decision are corrected. What is left is R1b.
- **R2, rule J: done** (`held-worth.ts:480`). 300.00 on a 150.00 repair goes through, with "comes to CAD 150.00. With this CAD 300.00 is held for it, CAD 150.00 more than it bills". The guess from the Return is gone. Refused only where the company marked that kind of held money as part of the price; a security of another kind then does not count against it. The mark is a new choice in Customize, off until taken, read by the approver, no permission.
- **Smaller 1** (`charge-so-far.ts:230`, only drafts reads "nothing"): not done, not recorded. Harmless.
- **Smaller 2** (rent tests with down time and a later start): done.
- **Smaller 3** (the control `waived-rent-by-hand` names only the unit test): not done.
- **Status line:** not done. `MONEY-ASKS-1.md:3` still says "BUILDING (code final comes next)", third round.
- **Lists of holds that cross may deadlock:** recorded as a known limit. Fine.

## New smaller points

1. `let-go.ts:67`: a waived 28-day bill made early (day 21) counts in full until day 28. If down time is entered in between, the page says "The next bills are smaller by it" until then. The words are wrong, the money comes right on day 28.
2. `heldAboveWorth` is written into the action's own data and shown on no page. An owner cannot find it. One line on the hold's page, under the same reading rights, would do; it can wait.
3. After a rule or a start was changed under a weekly fee, two old refusals still say "void" for a void invoice (the record says so). The way out, "Bill it again", is not named there.

## Checked and found right

- Migration 0304 is unchanged since round 2; both restated functions still come from their last text. No issued paper is written to: only what a waived line COUNTS as is lowered, in memory.
- "Bill it again" after down time: 150.00 for the 5 days, once, then 210.00 for week 3 (tested). Two presses at once run the same review under the same locks. Two holds at once: unchanged, one lock per record.
- Another company and rights: `letGoLines` stays inside the tenant, the new mark is on the company's own type, and a release without it keeps its bytes. Whoever may not read the prices gets the sentence without figures.
- Tests: none weaker. The deposit test keeps all its amounts in a company with the mark; the hire test now proves the ruling. The old unit case for "comes back" was turned, as ruled.
- Controls: all 16 match exactly once, and so do the 678 checked, those of others on changed files included.

## For the join

`HELD_PRICE_OPERATION_READER` 227 is provisional. The rest as in rounds 1 and 2: BILLED-STANDS-1 must leave out lines on a VOID invoice; two migrations are called 0304.

## Not verified

R1b is worked out from the code, not run. Rules billed by meter readings with a waived line have no test, and I could not settle them by reading.

---

Rounds 1 and 2 in full: commits 23715c378 and c20eaf7e0 of this branch.
