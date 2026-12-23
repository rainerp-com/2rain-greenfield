# PAIRS-1 — which parts refuse to work together

139 parts (every change kind of Customize that is more than a picture, and each option of one that changes what happens), every two
of them, first one then the other. The company is neutral: Orders with lines, Jobs with tasks, Units that are stock, Bills, a
customer. Each part is drafted by the form's own function where there is one, applied as Save applies it, and compiled.

| Outcome, for 9,591 pairs in both orders | Orders |
|---|---|
| Work | 18,560 |
| Refused with a sentence an owner can act on | 236 |
| Refused **without** a clear sentence | 144 |
| Only one order exists (one stands on the other), or one excludes a choice the other needs | 242 |
| Crash | 0 |

69 pairs work in one order and not in the other. The refusals have few causes: the first four below are 60 % of the unclear ones.
Paths: `CU/` = `packages/customization/src/`, `CM/` = `packages/canonical-model/src/`. "Reproduce" names the parts of
`test/helpers/part-pairs-parts.ts`; `pairSays('stock.lines', 'stage.plain')` in `test/helpers/part-pairs-sets.ts` runs one.

## 1. Missing connections, most useful first

1. **Stock on the lines first, stages afterwards: never possible.** 69 orders. Says only `lineStock.reopenMoves`.
   - Who: a florist who starts with "what I take from the shelf" and later wants Ordered, Made, Delivered; a machine shop the same.
     The other way round works, so the owner cannot know what they did wrong. Everything that needs stages is lost with it:
     approvals, posting, boards, rules, steps.
   - Where: `CU/apply/lifecycle.ts`, `declareLifecycle` does not write the stock setting again; `extendLifecycle` does
     (`redeclareLineStock`). The check that refuses is `CM/line-stock.ts` ("lineStock.reopenMoves").
   - Reproduce: `stock.lines`, then `stage.plain`.
2. **Bills with sales tax: no button bills an order's lines, and a button or price made before the tax blocks it for good.** 22 orders.
   - Who: any shop that registers for sales tax after its first months; a caterer or a repair shop that is taxed from day one can
     collect and bill hours, but the forms "Bill lines", "Bill what was taken" and "Price" have no place for a tax code. No sentence
     says why the choice is missing.
   - Where: `CU/document-generation-draft.ts` (`billingTargets` leaves taxed bills out), `CU/booked-record-draft.ts`
     (`PriceRuleChoice` has no tax code). A button cannot be changed later: "already has a button" (`CU/apply/document-generation.ts`).
   - Which code applies stays the owner's own choice; how tax works is not touched by this.
   - Reproduce: `books.tax`, then `raise.bill`; `raise.bill`, then `books.tax`.
3. **Deliveries that count an order's lines close the order to bookings, prices, billing, the clock and the work log.** 27 orders.
   22 of them say "A capability writer of a progress record requires a posting seat with the progress block"; clock and log say it well.
   - Who: a tent hirer who counts what was delivered of each line and books the van on the same order; a wholesaler who bills the
     lines it delivers in parts.
   - Where: `CM/progress.ts`, the last loop of the binder. Known in BLOCK-GAPS; the count of pairs is new.
   - Reproduce: `count.delivered`, then `booking.tracked` or `raise.bill`.
4. **"Edits of an agreed order need approval" first, a button or a price afterwards: never possible.** 12 orders. Says "A change
   approval is declared on an update operation". The other order works.
   - Who: a builder whose changes after signing are approved, and who then wants to bill the lines; a studio that then adds a day rate.
   - Where: the new button is copied from the order's Edit with its approval on it: `CU/apply/document-generation.ts` and
     `CU/apply/billing-binding.ts` take off `precondition` and leave `changeApproval`.
   - Reproduce: `approval.edits`, then `raise.bill` or `price.day`.
5. **An approval on an order that already takes stock.** 7 orders say `lineStock.approval`. The approval form says it in words, the
   assistant and a typed change do not. The other order asks "Choose the steps in which Take works" (36 orders): right.
   - Who: a workshop that adds a second pair of eyes once it has staff. They must first change the stock setting; nothing leads there.
   - Where: `CM/line-stock.ts` (`LINE_STOCK_APPROVAL`). Reproduce: `stock.hold`, then `approval.order`.
6. **Bill lines that choose their account: no form bills an order's lines onto them.** 10 orders. Clocked time and prices do ask.
   - Who: a garage that keeps parts and labour apart in its books.
   - Where: `CU/document-generation-draft.ts` (`lineRoleFieldId` is left out). Reproduce: `books.lineAccount`, then `raise.bill`.
7. **A rule that waits for a signature, and later a second action into the same stage.** Says "Bind the guard to every action that
   moves the record into the guarded state", which no form can do: the rule would have to be taken off and made again.
   - Who: a hirer who has "Agree" wait for the signature and adds "Agree by phone".
   - Where: `CU/apply/lifecycle.ts` (`extendLifecycle`) against `CM/normalize.ts`. Right to refuse; the way out is missing.
   - Reproduce: `rule.signed`, then `stage.second`.
8. **What the customer decides by a link can do nothing else.** 17 orders with a booking, 14 with steps, approval, posting or stock.
   With a booking the sentence is good. Else it is one long list of ten engine words.
   - Who: a photographer whose client says yes online, which should also date the order and make the job.
   - Where: `CU/apply/document.ts` and the compiler's customer decision check. Reproduce: `step.makes`, then `paper.decide`.
9. **A step on another record cannot press an action that has steps itself.** 7 orders, a clear sentence, but only one level deep.
   - Who: a repair shop: Start job agrees the order; agreeing the order makes the paperwork.
   - Where: `CM/linked-step.ts`. Reproduce: `step.makes`, then `step.agree`.
10. **Credit notes take back lines of a plain invoice only.** 7 orders: not with a chosen account, a named job, months or tax. The form
    does not offer it and does not say why; the compiler does. Tax waits for the owner. Reproduce: `books.lineJob`, then `owed.credit`.
11. **A total of the jobs an order makes itself.** 6 orders. "Total records that people add themselves" is clear; that a hand-made job
    counts and a made one does not surprises both a joiner and a cleaner. `CM/filtered-aggregates.ts`. `raise.once`, `calc.totalLinked`.
12. **One button for each kind of record.** 8 orders: an order cannot both make one job and make a job for each line, or bill its lines and
    what was taken. The message begins with a permission ID. `CU/apply/document-generation.ts`. `raise.once`, `raise.lines`.

## 2. Right as they are

- **What was approved, posted, signed or decided is never edited** (29 orders): opening later stages for editing beside any of these.
- **A posting is never skipped** (5): a step or a customer's yes cannot press the action that posts.
- **Stock and unit move together** (8): a step cannot hand over a unit that is stock, nor can a second role, a pool or a customer.
- **Nothing is billed twice** (4): two time prices on one order; a job both collected and billed by its hours.
- **An approval covers the record as it is** (6): the approved action cannot also change a field of it.
- **Two records never wait for each other** (2), and one finished job never stands for two kinds of upkeep (2).
- **One choice of a thing** (37): a second set of stages, stock setting, posting or approval on the same record. Change the one there is.
- **A paper that is used is taken away with what uses it** (13): signature slot, template, customer link. Only the message "A customer
  link needs a unique ID ..." is wrong for this case: it should say that the paper is gone.
- **Hours only means hours only** (12): exchange, stock, hand-over steps and a price by use need a booking that is handed over.

## 3. Silent: accepted, and nobody is told

1. **A second action into the stage that posts, posts nothing.** Agreeing an order posts its fee; add "Agree by phone" and an order agreed
   that way has no journal entry. Shown on PostgreSQL: agreed, 0 entries, and Reopen works as if there were nothing to undo. The
   approver reads only "New action on Orders". Beside it, stock says "leaves held stock as it is", approvals refuse the second way in, and a
   linked step into that stage is refused because "the posting would be skipped". `CU/apply/lifecycle.ts` could ask the same.
   Reproduce: `books.order`, then `stage.second`; `test/postgres/part-pairs-order.test.ts`, "STANDING GAP".
2. **The same with steps.** Agree makes the job; "Agree by phone" does not. `step.makes`, then `stage.second`. A design choice, unsaid.
3. **Lists made before a stage was added leave it out:** a board, and planned demand when "Paused" comes later. `view.board`, `stage.more`.

Read differently, behave the same (PostgreSQL, both orders): working hours of a unit and a second record that books it; publishing a price
from an agreed order. The order's own bookings, hours and log pages list the columns there were when they were made.

## 4. The unclear sentences by themselves

`lineStock.reopenMoves` · `lineStock.approval` · "requires a posting seat with the progress block" · "A change approval is declared on an
update operation" · "every component on a taxed document names a tax code" · "Bind the guard to every action ..." · "A customer link needs a
unique ID ..." · "A customer decision needs two different ordinary moves ..." · `Permission northstar.app:permission... already exists`.
A refusal by the compiler is shown as "the compiler refused the customized application" and the whole diagnostic as JSON
(`CU/candidate.ts`, `apps/web/src/customize-screen.ts`), so even a good sentence there is hard to find.
