# TICK-ACT-1 — Tick several rows, read once, one yes

Status: BUILDING
CI tier: pending full
Branch `packet/TICK-ACT-1` from `packet/BATCH-281` 8ff7509bb. Critical by content: money, stock, rights.
**RULE ZERO, the test:** the block "Action on ticked rows" (Customize, on any list) makes this; a company puts the same button on its own list, for its own record type, without us.

## What exists and is reused
- All steps of one yes in one transaction, and the same run undone for the review: `record-writer-transaction.ts` `commitConfirmedSteps`, `rehearseConfirmedSteps`, `withConfirmedStepRequest`.
- What can be done: `step-catalog.ts`; which entry an operation is: `linked-step.ts` `linkableAction` (1066), `linkableMove` (817).
- The review of one press by its own engine: gateway `prepareIssueConfirmation` (3646), `prepareMoveReview` (2786), `previewFollows` (4697); rights: `previewTaskEligibility` (3824), `mayTouchRecord` (6427).
- One payment for each supplier and currency: `payment-run.ts` (its press stays; its own page and its own offer go).
- Tick boxes and bar: `component-registry.ts` `selectionCell` (9095), `renderBulkActions` (2026). Clear selection stays.

## Contract
1. **The design** (`canonical-model/src/tick-actions.ts`): `tickActions[]`, one entry = list, operation, button text, `together` (`all` or `each`), what is asked (a field of the operation; once for all or in each row; starts empty, today, or from a field of the row), the field whose figure is added up, and its place in the bar. A release without one keeps every byte.
2. **The catalogue** says of an entry in `ticked` whether rows can be ticked for it, how rows are put together (`row`, or `link`: one result for each value of a link and currency) and which of `all`/`each` the books allow. An entry without `ticked` is offered nowhere. One entry is added: `settle` (one document pays the ticked ones of one party and currency).
3. **An engine** joins by `runtime/src/tick-engine.ts`: it takes a group of rows and answers with figures, sentences and what it made. It knows no list and no page. The runner knows no engine: it asks the catalogue and the registered engines.
4. **The runner** (`postgres-provider/src/tick-run.ts`): `offers`, `review`, `press`. A review is the press itself, undone at its end. Its digest covers company, action, answers, every row's revision, and every figure and sentence told. The press works it out again and compares before it commits. `all`: one commit. `each`: one commit for each group, each with its own digest; a refused one is named and the others stand.
5. **Twice**: every step's key comes from the form's key; a form that was sent before finds its stored receipts and says what it did.

## Doors that change
- Lists: bar and boxes only where the person may do an action on that row. The post goes to the list's own address (`tickStep`); no new address.
- The review and result are one general page (`apps/web/src/tick-review.ts`): rows, groups, totals for each currency, left out and why, one yes.
- Customize, the assistant and the approver: change kind `declareTickAction`, one schema. Closed in the real sign-in (`STAFF_KINDS_AFTER_OWN_REVIEW`).
- No role, permission, ledger role, account, tax rule or grant is added.

## Slices
1. Design, catalogue, change kind, reader. 2. Runner: moves and Issue, by row, both ways. 3. Bar, boxes, review, result. 4. A repair shop by clicking. 5. `settle`; "Pay several bills" made again, page deleted. 6. "Ready to check" made again (issue several; one date for several). 7. Reminders to send. 8. Order from this list. 9. Plan for made parts.
Slices 7 to 9 stand on lists of an engine's rows: they wait for `contract(ENGINE-SOURCES)` of SMART-LIST-1, which is not pushed yet.

## Limits
50 rows and 10 results of a group in one press, said in words before anything is read. A press of several steps has 30 s, its review 15 s.
An action with steps of its own opens its own commit: only `each`. A move with a follower: `each`, and the review says what follows.

## Questions
- None that stops work. Decided here: one list holds one record type, so one press pays bills of that type; the hand-made page mixed bill types.

## Where it meets others
- BUTTON-ACTS-1 adds three entries to `step-catalog.ts`: `ticked` is optional, so its entries compile without it and are not offered on ticked rows until it says so.
- SCREENS-UPGRADE-1 (PR 379) changes `component-registry.ts` row buttons and list look: this lane touches only the selection cell and the bar.

## Red tests with amounts, controls, gates
Pending.
