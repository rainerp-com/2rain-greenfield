# PAIRS-1 — which parts refuse to work together

139 parts (each change kind of Customize that is more than a picture, and each option of one that changes what happens), every two of
them, one first and then the other. The company is neutral: Orders with lines, Jobs with tasks, Units that are stock, Bills, a customer.
A part is drafted by the form's own function where there is one, applied as Save applies it, and compiled.

| Outcome of 9,591 pairs, each in both orders | Orders |
|---|---|
| Work | 18,380 |
| Refused with a sentence an owner can act on | 270 |
| Refused **without** a clear sentence | 290 |
| No such order (one stands on the other), or one needs a choice the other excludes | 242 |
| Crash | 0 |

101 orders are refused although the other way round works: the owner is punished for the order, and is not told. Four causes make 231 of
the 290 unclear refusals (1.1, 1.3, 1.4, 1.5). Paths: `CU/` = `packages/customization/src/`, `CM/` = `packages/canonical-model/src/`.
"Reproduce" names parts of `test/helpers/part-pairs-parts.ts`; `pairSays('stock.lines', 'stage.plain')` of
`test/helpers/part-pairs-sets.ts` runs one. All 560 refusals with their sentences: `refused` in `test/helpers/part-pairs.json`.

## After PAIRS-FIX-1 (24 December 2026)

| Outcome of the same 9,591 pairs | Before | After |
|---|---|---|
| Work | 18,380 | 18,593 |
| Refused with a clear sentence | 270 | 347 |
| Refused **without** a clear sentence | 290 | **0** |
| Refused although the other way round works | 101 | **7**, each for a named reason |

216 orders were opened; 3 that this list called working were not and are in the 347. A test keeps both zeros and names the reasons.
- **Closed:** 1.1 (stages after stock), 1.3 (counting beside bookings, prices, billing, clock and log), 1.4 (a button or price after approval of
  edits), 1.6 (the account of billed lines is asked). **Asked on the spot:** 1.5 (approval on an order that takes stock).
- **Only the sentence:** 1.2 (tax) and 1.7 (customer links), the owner's; 1.8 to 1.12, where the reason is real.
- **The seven:** a new action or stage behind a rule that waits (2); a signature that was ended (2); a hand-over added behind a step that moves
  the same record (2); lines that take stock and are changed without repeating their choices (1, only typed: the form repeats them).
- **Section 3 is as it was,** its silent posting gap included. Section 4: a compiler refusal is now shown as its sentence.

## On batch 267 (24 December 2026)

Two parts more: "An agreed order is sent to its customer by email" (`paper.email`) and "Jobs are planned day by day on their unit"
(`view.plan`): 141 parts, 9,870 pairs. Every order of the two was tried. Four are refused, each both ways and with a clear sentence: the email
beside a paper that was taken away, and the plan beside a customer's yes or no whose Cancel would cancel a booking (the booking's own rule).
Not parts yet: options that came with batches 264, 265 and MAKE-STOCK-1 (one document for each linked record, percentages at the reached
price, a customer's own rate, finished goods).

With batch 266 a step hands over or takes back a unit that is stock, and the stock moves with it: four orders that were refused (section 2,
"Stock and unit move together") work now, both ways. 347 refusals are left; each was tried again.

What follows is the list as it was found, before PAIRS-FIX-1.

## 1. Missing connections, most useful first

1. **Lines take stock first, stages afterwards: never possible.** 107 orders. Says only `lineStock.reopenMoves`.
   - Who: a florist who starts with "what I take from the shelf" and later wants Ordered, Made, Delivered; a machine shop the same.
     Everything that needs stages is lost with it: approvals, posting, boards, rules, steps.
   - Where: `CU/apply/lifecycle.ts`: `declareLifecycle` does not write the stock setting again, `extendLifecycle` does
     (`redeclareLineStock`). `CM/line-stock.ts` then refuses.
   - Reproduce: `stock.lines`, then `stage.plain`.
2. **Bills with sales tax: no form bills an order's lines, and a button or price made before the tax keeps the tax out.** 19 orders.
   - Who: any shop that registers for sales tax after its first months; a caterer taxed from day one. Clocked hours and collected jobs do
     take a tax code. "Bill lines", "Bill what was taken" and "Price" have no place for one, and no sentence says why the choice is gone.
   - Where: `CU/document-generation-draft.ts` (`billingTargets` leaves such bills out), `CU/booked-record-draft.ts` (`PriceRuleChoice`).
     A button cannot be changed later (12). Which code applies, and how tax works, stay the owner's; this is only a place to say it.
   - Reproduce: `books.tax`, then `raise.bill`; `raise.bill`, then `books.tax`.
3. **Deliveries that count an order's lines close the order to bookings, prices, billing, the clock and the work log.** 104 orders. 96 say
   "A capability writer of a progress record requires a posting seat with the progress block"; clock and work log say it well.
   - Who: a tent hirer who counts what was delivered of each line and books a unit on the same order; a wholesaler who bills the lines it
     delivers in parts.
   - Where: `CM/progress.ts`, the last loop of the binder. BLOCK-GAPS knew the cause; the extent is new.
   - Reproduce: `count.delivered`, then `booking.tracked` or `raise.bill`.
4. **"Edits of an agreed order need approval" first, a button or a price afterwards: never possible.** 12 orders. Says "A change approval is
   declared on an update operation". The other way round works.
   - Who: a builder whose changes after signing are approved and who then wants to bill the lines; a studio that then adds a day rate.
   - Where: the new button is a copy of the order's Edit, with its approval still on it: `CU/apply/document-generation.ts` and
     `CU/apply/billing-binding.ts` take off `precondition` and leave `changeApproval`.
   - Reproduce: `approval.edits`, then `raise.bill` or `price.day`.
5. **An approval on an order that already takes stock.** 16 orders say `lineStock.approval` (the approval form has the words since
   TOTALS-KEPT-1; a typed change and the assistant get the code). They must change the stock setting first, and nothing leads there. The other
   way round asks "Choose the steps in which Take works" (36 orders), which is right.
   - Who: a workshop, or a clinic with a supply room, that adds a second pair of eyes once it has staff.
   - Where: `CM/line-stock.ts` (`LINE_STOCK_APPROVAL`). Reproduce: `stock.plannedLeft`, then `approval.order`.
6. **Bill lines that choose their account: no form bills an order's lines onto them.** 10 orders. Clocked time and prices do ask.
   - Who: a garage or a print shop that keeps goods and work apart in its books.
   - Where: `CU/document-generation-draft.ts` (`lineRoleFieldId` is left out). Reproduce: `books.lineAccount`, then `raise.bill`.
7. **What the customer decides by a link can do little else.** 63 orders. With a booking the sentence is good (34). 16 get one long list
   of engine words ("... no approval block, review fields, guard rule, engine, posting or workflow trigger ...").
   - Who: a photographer whose client says yes online, which should also date the order and make the job; a landscaper the same.
   - Where: `CU/apply/document.ts` and the compiler's check of a customer decision. Reproduce: `step.makes`, then `paper.decide`.
8. **A rule or an approval on an action, and later a second action into the same stage.** 10 orders, right to refuse, but the words are "Bind the
   guard to every action ..." and "Every transition on an approved transition's edge declares an approval too", and no form can do either.
   - Who: a hirer whose "Agree" waits for the signature and who adds "Agree by phone"; a school with "Enrol" and "Enrol late".
   - Where: `extendLifecycle` in `CU/apply/lifecycle.ts` against `CM/normalize.ts`. Reproduce: `rule.signed`, then `stage.second`.
9. **A step on another record cannot press an action that has steps itself.** 10 orders. The compiler says it clearly; the form leaves it out.
   - Who: a repair shop where Start on the job agrees the order, and agreeing makes the paperwork; a kitchen fitter the same.
   - Where: `CM/linked-step.ts`. Reproduce: `step.makes`, then `step.agree`.
10. **Credit notes take back lines of a plain bill only**, not with a chosen account, a named job, months or tax. 7 orders. The form drops the
    choice and does not say why; the compiler does. Tax waits for the owner. Reproduce: `books.lineJob`, then `owed.credit`.
11. **An order cannot total the jobs it makes itself.** 8 orders. The sentence is clear; that a job made by hand counts and one made by the
    button does not will surprise a joiner and a cleaner alike. `CM/filtered-aggregates.ts`. Reproduce: `raise.once`, then `calc.totalLinked`.
12. **One button for each kind of record, and it cannot be changed.** 8 orders: not one job and a job for each line, not lines and what was
    taken. The message begins with a permission ID. `CU/apply/document-generation.ts`. Reproduce: `raise.once`, then `raise.lines`.

## 2. Right as they are

- **What was approved, posted, signed or decided is never edited** (31): no opening of later stages beside any of these.
- **A posting is never skipped** (8): neither a step nor a customer's yes presses the action that posts.
- **An approval or a signature covers the record as it is** (15): that action cannot also change a field of it.
- **Stock and unit move together** (8): a step, a second role or a pool cannot hand over a unit that is stock.
- **Hours only means hours only** (10): exchange, stock, hand-over steps and a price by use need a booking that is handed over.
- **A list of steps has one order** (12), and one step opens a record or does the rest, not both.
- **Nothing is billed twice** (4). **Two records never wait for each other** (2). **One finished job never stands for two upkeeps** (2).
- **One choice of a thing** (39): a second set of stages, stock setting, posting or approval. Change the one there is.
- **A paper is taken away together with what uses it** (17). Six of them say "A customer link needs a unique ID ...", which is wrong here: it
  should say that the paper is gone.

## 3. Silent: accepted, and nobody is told

1. **A second action into the stage that posts, posts nothing.** Agreeing an order posts its fee. Add "Agree by phone", and an order agreed that
   way has no journal entry. Shown on PostgreSQL: stage agreed, 0 entries, and Reopen runs. The approver reads only "New action on Orders". For the
   same change stock says "leaves held stock as it is", approvals refuse, and a linked step into that stage is refused because "the posting
   would be skipped". `CU/apply/lifecycle.ts` could ask or say the same.
   Reproduce: `books.order`, then `stage.second`; `test/postgres/part-pairs-order.test.ts`, "STANDING GAP".
2. **The same with steps:** Agree makes the job, "Agree by phone" does not, and the review does not say so. `step.makes`, then `stage.second`.
3. **A list made before a stage was added leaves it out:** a board, and planned demand when "Paused" comes later. `view.board`, then `stage.more`.

Read differently and behave the same (PostgreSQL, both orders): working hours of a unit and a second record that books it; publishing a price from
an agreed order. In 754 more pairs only columns differ: the pages of bookings, hours and log list the fields there were when they were made.

## 4. How a refusal is shown

348 of the 560 come from the compiler. Those are shown as "the compiler refused the customized application" with the whole diagnostic as JSON
(`CU/candidate.ts`, `apps/web/src/customize-screen.ts`), so even a good sentence there is hard to find.
