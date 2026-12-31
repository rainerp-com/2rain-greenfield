# STANDING-YES-1, slice 3: can more happen than was signed

**ACCEPT WITH MUSTS** (two). Read: 1cff157c74, against dcf3602ac and 6943f7c9ca. By reading only; nothing was run.

The mark that nobody was present, the counting and the closing word hold. What goes past the signature is what an act does beside its quantity.

## Findings

**1. MUST. Goods that go back take what is held for other records, and nobody reads it.**
`packages/postgres-provider/src/standing-yes.ts:227`; `document-stock-executor.ts:725, 800`; `inventory-posting-service.ts:2864-2888, 3053`.

The robot has the same review as a person but stops only on `warnings`. The review of a stock document says these things only in its `summary`:
- whose held goods give way
- that the place was counted later than the document is dated
- that a place is not marked as usable

Steps:
1. An owner signs "send goods back, up to 5 each, 12 a day".
2. Eight pieces stand on the shelf. Six of them, free stock, are held for lines of the jobs Kiln and Lantern, which wait.
3. A program prepares a return of 5. A person would read: "Free stock that is held for lines that wait gives way … Kiln, line 1: 3 of the 3 held". Their yes would be bound to exactly those lines (`givingDigest`).
4. The robot works out the same digest and hands it back to itself. The figure is 5, so the act is done, and Kiln has lost its goods.

The signing page speaks only of pieces moved. The design makes every move that frees a hold a person's (section 4, point 2, for slice 2). Slice 3 lifts that without saying so.

*Certain:* traced to the release that the posting plans and writes. I found no guard on the way; not run.

*Cure:* in `doneAlone`, wait for a person when the reviewed input carries `givingDigest`. Do the same for the later count and the unusable place, handed over in a field of their own and not only in the text. Add a test with such a hold.

**2. MUST. What the draft of a bill sets off is neither told nor part of what was signed.**
`db/migrations/0499_standing_yes_stock.sql:18` and `:64`.

`standing_act_leaves` has a row for a made record and for a slip, and none for a bill. So `standing_act_parts` names neither the bill's type nor its line type.

Steps:
1. A workflow starts whenever a "Fitting bill" is made, and writes to the customer.
2. The owner opens the form for "put hours on the draft". "What that sets off" does not name the workflow.
3. They sign, a program bills one hour, and the workflow starts.
4. If the workflow is added after the signature, the yes does not end.

The page for the owner promises both ("a workflow that starts … When a part of that changes, the yes ends"). That the lines do count as made is shown by this migration itself: the figure reads their `created` occurrences.

Two gaps of the same kind:
- The stage that goods leave (`documentPosting.state.from`) is never "out"; that comes only from a move.
- In `standing_act_never`, `made` is empty for slips and bills. So three refusals never look at the type that is made: reserved types, lines that hold stock, and records that follow. I did not trace what then happens at the act.

*Certain* for the missing words and the missing contract part.

*Cure:* add the bill's document type and line type as "made", and the stage left as "out", in `standing_act_parts`. Give `standing_act_never` the made type of all three. Do **not** put the bill into `standing_act_leaves`: `take` and `standing_yes_its_own` would then look for a made record.

**3. SHOULD. Finished goods are not excluded where the record says they are.**
`0499:36`; `packages/canonical-model/src/standing-acts.ts:108`.

Both places ask for the key `gathered`. The design's key is `gathers` (`document-posting-schema.ts:228`). `gathered` is the word in the grant's reviewed image. So for the database a finish is ordinary "goods", counted in pieces, while it moves the whole cost of a job into stock.

Today only an earlier list holds: a workflow or an app may not prepare a finish (`linked-step.ts`, `goodsMoved`, which spells it right). That is why this is no must. But the database is meant to be the judge, and the record claims this refusal.

*Certain.*

*Cure:* the right key in both places; also what undoes a finish. Better, list the harmless keys inside `documentPosting`, as is done for the operation, so that a new word closes it.

**4. SHOULD. "Today" is asked of two calendars.**
`0499:124`.

A movement's `business_day` follows the calendar of the whole business (`inventory_business_period(tenant, …)`). The day it is compared with, and the day of the books, follow the company's own calendar.

Example: the business is set to Toronto, the company to Vancouver, and no days back are signed.
- Goods dated 9 March 22:00 in Vancouver carry 10 March. On 10 March they pass as "today" and are booked on the 9th.
- From 21:00 each evening, goods of that day are refused.

*Certain* in the text. I found only tests that give a company its own calendar; both live writers set the one for the whole business. So it sleeps today.

*Cure:* compare the company's business day of `effective_at`.

**5. SHOULD. The judge is not tested for what slice 3 lets in.**
`standing-yes-judge.test.ts` did not change. No changed design asks the judge about a goods act, a slip or a bill. "A count, finished goods and a correction stay a person's" is therefore shown by no test, and finding 3 went unseen. Also untested:
- a hold that gives way or is placed
- "What that sets off" for the three new kinds
- the owner lacking the cost right in a second company (only the list of companies is asserted)

*Cure:* a finish, a count, an undo, a bill with a listening workflow, and a return with holds, each with its expected words.

**6. SHOULD. A listed right without an operation is taken for a read, and nothing checks that it is one.**
`0498:651`; `0499:230`.

`standing_yes_prepare` checks only the entries that name an operation. In slice 3 an entry without one also answers in `ledger_may` and the others. A taken-over page server could add a right to post; the owner would see it only in the raw signed text. The guards on audit rows and receipts still hold operation, key and record, so I found no further act.

*Cure:* accept an entry without an operation only for a read permission of the design or the fixed boundaries.

**7. NOTES**
- An arrival may hold what it brings for a job that waits. The signing page could say so in one sentence.
- `standing_yes_offer` asks only `aloneRecords`. With `aloneStock` closed, goods acts are offered and refused at the last step.
- The sum of a day is kept by unit but not by scale. The form always sends 6; a CHECK would make that certain.
- The operation filter in `standing_may` cannot refuse on a list that `prepare` accepts. The control `sy1-a-right-is-for-its-own-act` proves it only on a list changed by hand. What really holds an act to its operation are the guards.

## Traced and found sound

**The questions about rights: nine places in eight functions.**
1. `ledger_may`
2. `stock_read_held`
3. `inventory_valued_route_reads`
4. `business_calendar_read`
5. `booking_require_permission`
6. `time_holds`
7. `docgen_target_permitted`
8. `stock_cost_right`, the companies
9. `stock_cost_right`, the right in another company

For each of them:
- **Another caller:** answers only under work `ask:` with a live yes, its own robot, no stop, and an owner who today has seat, account and every listed right.
- **Another company:** 1 to 7 answer only for the yes's own. 8 and 9 only make the cost question stricter.
- **Another act:** by permission and record type, not by operation (see 6). The guards hold the rest.
- **Another transaction, a pooled connection:** all settings are local. A setting left behind would answer nothing after the act: the lease is gone, and a done use counts only in its own transaction.
- **Left-out roles** are asked of the owner's roles. Ordinary persons get the same answers as before.
- The pages' own question (`standing_ask_may`) goes the same way.

**The mark.** A grant needs the current lease, robot, owner, company and a listed operation. At the commit it must name the use that this transaction took. An old, made-up or foreign use posts nothing. The proof is bound to yes, proposal and lease, is refused for pages, and does not touch persons. The new columns are written only by functions of the owner role.

**Counting.**
- Sizes are added, so returns never lower a sum.
- Another unit, too fine a figure, nothing, or a later day is refused.
- Bill lines are counted by the act's own invocation. A negative, another currency or an extra line is refused.
- The figure is read again at the commit. The day has one lock.
- Goods that an arrival sends straight on to a customer are closed, because that part names the act.

**Failure.** Take, act and count are one transaction. A lost lease leaves nothing, and the proposal's key makes it once.

**Exchanges.** The 32, and the 11 for the grant and the rights, are each installed only if found exactly once. I read the installed text of every changed function and found no weakening for persons or for slices 1 and 2. The field guard now closes by the form of a field's name; every field and link name I saw has that form.

**Closed.** Preparing, signing, claiming and every use of a lease ask `aloneStock`. It is shut in a store with real sign-in.

**General blocks.** No named page or trade. One rule stands twice, in SQL and TypeScript, with the same wrong key.

**Controls.** The five new ones and the changed `sched-3a-no-minted-yes` would go red for the reason they name. The test of another use throws its fault away, but its control shows which check stops it.

## Not read
- the pages, by clicking
- lots and serials beyond the refusal of an expired lot
- the inside of `docgen-time`, and all of `docgen-bill`
- the older engines' own cost arithmetic
- the store with real sign-in as a run
- speed
