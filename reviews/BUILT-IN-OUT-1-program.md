Verdict: REVISE
fcf3270dfc2e075d41af238c56dfd1eb927ac601

Read of the program half (`packages apps scripts db package.json`) against main `5d5a975ddf`. Read only: nothing was run.
The removal itself is sound. No right opened by itself, no old page left, no own type can take an old name.
Three things must be cured first. All three are small and need no migration.

## Blocking

**B1. "Put on credit hold" stops nothing any more, and the page still promises that it does.**
- `packages/domain/src/party/workspace.ts:486-503`: "None of this customer's orders can be confirmed until the hold is released."
- The only code that ever asked for the hold is the confirm step of the old sales order (`settlement-capability-executor.ts:1751`), which no shipped page reaches now. A company's own types never read it (record of CREDIT-LIMIT-2, line 35). The ready-made step "Stop at the customer's credit limit" does not either.
- What a person meets: they put a customer on hold, the page shows "On hold", the assistant asks for a yes first because it is "a gate", and the next order of that customer opens as usual. The packet's record does not mention it.
- The same page, lines 440-447: "An order is not confirmed when ... would exceed the limit". True only where the company has set the credit limit rule. A fresh company has none.
- Cure, best: the credit limit rule a company sets on its own type (a general block) also refuses while the hold is on, with one test on an own type and one on the ready-made set. Cure, least: take the two buttons and the field off the page until a block reads them, and say of the limit that it counts where the company set the rule.

**B2. A person who may not see costs is told a wrong reason, or sent to a role that cannot help.**
Two places still know only the cost records of the old application (`isStockCostSource`). What goods cost now always comes from a company's own arrivals, which carry the mark `costSource`.
- `packages/postgres-provider/src/press-told.ts:310-314` (`rolesFor`) finds no cost read, so it asks only who may press. The page says "you may not see costs" and then names every role that may press, the reader's own among them.
- `packages/postgres-provider/src/inventory-posting-service.ts:4024-4030` (`requireDocumentReads`): where goods come back (`document-stock-executor.ts:270`), and at the confirm itself, the reader gets the general "You may not do this here" instead of the sentence about costs, and no role.
- Not seen by the tests: the case that guards both (`test/helpers/lost-unit-page-cases.ts:243`) takes away the read of the old receipt line and runs on the frozen design. It asserts that the reader's own role is not named.
- It fails closed: nothing opens, no figure is told.
- Cure: the test that `withTick` (same file, line 3974) and `cost-source-words.ts:115` already use, `read.costSource === true || isStockCostSource(...)`, in both places; and that case once on an own arrival on the shipped design.

**B3. Before a rollback the owner is told less than what happens.**
- `packages/customization/src/cost-source-words.ts:67`: "average costs and stock values are then shown to nobody ... Goods still move, and stock and books stay right". It does not say that finishing goods and undoing a finish are refused until the change is activated again. The packet's record says this is now what every company meets.
- On the press the owner, who holds every right, then reads that a right is missing (`stock-finish.ts:249`, "You do not hold both here", or the general "You may not do this here"). That is the wrong reason and sends them to give out roles.
- The outcome itself is safe: whole refusal, the unit and its cost stay together. It can land as it is.
- Cure now, words only: name the finish and its undo in the rollback sentence, and let the refusal say that a record type that brought goods in at a cost was taken out and can be activated again. The real cure (the finish asks who may SEE a cost) needs a migration and can follow; give it a packet.

## To write in the record, and to tell the owner

**O1. Who sees costs changes for every company.** Seeing an average cost, freight or the cost of a finish now asks for the right to read the company's own arrivals, no longer for old bills and orders. Somebody who receives goods and may read no bill will see average costs. The record of COST-HOME-1 (line 9) foresaw this; the record of this packet does not say that it happens now.
**O2. A database from before cannot take this version.** The compiler refuses a design that drops tables (`packages/compiler/src/storage.ts:2441-2448`), which is right. What is shown is a code, `$.entities` and a table's id, not a sentence. So "no database keeps any" is true only once every trial company has been set up again, and what somebody built in one in Customize goes with it. List those databases before this lands. The words matter only to whoever installs.

## Small, not blocking

- S1. `party/workspace.ts:334, 384, 423, 550`: "New orders for this customer start with this currency / this salesperson / this ship-to address / are taxed by this code". Only where a company set such a starting value. The page's own introduction was already made careful ("can start from"); these four were not.
- S2. Customize still explains itself by the old orders: `apps/web/src/customize-screen.ts:4230` ("a text field on a sales or purchase order"), `packages/customization/src/apply/link.ts:47` (the refusal sends the person to "a built-in document such as a sales or purchase order", which does not exist), `credit-limit-draft.ts:300` ("The built-in sales orders keep to the same rule", said whenever the customer's own limit is chosen, so in every company).
- S3. The assistant: `ai-draft-kinds.ts:700` still offers "a posted goods receipt" as a start, although the list below it hides that start and a draft with it is refused; `canonical-model/src/record-members.ts:425` says "Only for a text field on the header of a built-in order (Sales order, Purchase order)", though what it needs is a type with a document editor, as own priced types have. It will not offer it for those.
- S4. `packages/canonical-model/src/layout.ts:32-38` still lists `purchase_order` and `sales_order` among the types Customize may extend. Harmless; remove them, or say why they stay.
- S5. Comments that are no longer true: `domain/src/party/credit.ts:7-11` ("on each of its orders"), `domain/src/app/immediate-edits.ts:57` ("confirmation reads them"), `domain/src/party/definition.ts:28-31, 322-323, 357-359` (goes with B1).
- S6. `apps/api/src/erp-capabilities.ts:38-42` still registers the executors for receiving, supplier returns, receivables and payables. No operation of the release leads to them. They go with the old posting code; the record says so.

## Looked at and found right

- Rights: the 104 bindings that went all belong to old document types (and two uses of a price override and an order approval). Nothing else was added, removed or changed. The 124 left are the same as on main.
- Own types: their names always start with `custom_`, so none can become an old receipt, order or bill to the code that stays. No page, import or design reaches that code.
- The undo check of the assistant: only names shown are left out. Prices, currency, dates, quantity breaks, priority, status and roles still ask first.
- Free stock per place, the words of movements and the value of a lot (the packet's own three): cured in the engine, for every posting role.
- Holds: same ids, now under Stock. Letting one go works; reserving without a line is refused.
- Stock by item and Buying count own orders through what the type declares; without a declaration the list says it counts stock only.
- RULE ZERO: no page, list, form or button was made by hand; the two hand-made sections and the seam for them are gone. Shared code names fewer document types than before. The retired names live in one file that may only shrink.
- Shipped design: no surface, query or operation names an old document. Only choices of a stock movement still say "receipt" and "shipment".

## Not read

- Tests, except where one was needed to judge a claim; the frozen design; the 82 controls that went.
- The compiled release files line by line (compared by record type, page, action, read, right and field only).
- Migrations, except the parts on costs and roles named above.
- Papers, bank files, notices, search and scans were judged from the record and from names in the code, not read whole.
- The join of batch 286, which starts after this head. The places in B2 should be searched again after it.
