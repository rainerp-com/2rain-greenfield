# COST-FOLLOW-1: a hidden cost stays hidden wherever the design copies it

Branch packet/COST-FOLLOW-1 from main 5d5a975ddf. Critical (who sees a cost), small. No new right, role, grant, migration or change kind. It joins batch 287.

THE FAULT, confirmed by reading (not run). `packages/runtime/src/agreed-prices.ts` works out which fields tell an item's cost or an agreed price. Its `copiesOf` follows a button that makes a record (`documentGenerations`), a step that opens one (`opensOf`) and a fill (`filledOf`). It does NOT follow a step that ADDS A LINE (`linked-step.ts` `addLine.values`, kind `bookedField` and whatever else reads a field). So: a step adds a charge line with an amount taken from a field that starts from the item's cost, or from the customer's agreed rate, and a person without the right to costs or price lists reads that amount.

WHAT TO BUILD
1. First the proof: a made-up record type of a company, a role without costs and without price lists, one step that adds a line with an amount from a field that starts from the cost, and one from a customer's agreed rate; the amount and every total over it is shown today. PostgreSQL, through the page as that person, and through a list, a report, search, a download, a notice's text and a printed paper wherever they show the field.
2. The cure, GENERAL: one list, in canonical-model, of EVERY way a design writes into a field from another field or a fixed value: made records, opened records, fills, added lines (values and relations), steps that set a field, page buttons that set or mark, bill buttons, linked records that update another, a moved or split line, a bundle's or a kit's lines, a code's or an import's writes where the design names them. `agreed-prices.ts` asks that list and nothing of its own. Before writing it, read `packages/canonical-model/src/outside-costs.ts` on branch packet/OUTSIDE-1-DOOR (`copiesOf`, `fillsOf`): the same question is being answered there. Give the list a shape both can use and say in the record how that one moves onto it at the join; do not change that branch.
3. A test that cannot forget: it walks the step catalog and the change kinds, and is red when one that writes a value into a field is neither on the list nor named as exempt with a reason.
4. What an invoice or a built-in order shows stays as it is (the rule stands in the comment above `copiesOf`): whoever reads an invoice reads its prices.
5. A step whose person may not read the source: what is written stays right, and the person reads the field as withheld, with the words of today. No refusal that was not there.
THE LIST IS YOURS ALONE: put it in packages/canonical-model/src/design-writes.ts, with two questions, copies from a field and fixed values. Lane OUTSIDE-1-DOOR cures only its own narrow points beside you and moves onto your list at its join. First fetch packet/OUTSIDE-1-DOOR: if that lane has already pushed a test that walks every place where a design writes into a field, take it over instead of writing another.
RULE ZERO: name no record type, document or page in the engine. One control (expected-red) for the added line. Measure `pnpm` speed tests that touch reading (page budget) once: the list is worked out once for each release, as today.
Then CODE FINAL COST-FOLLOW-1; one independent read follows.

THE SHAPE OF THE LIST (agreed with the lane that uses it next). For each write: the field written into; the field it comes from, or the fixed value; what does it, in words ("the button Take back"), for a refusal names it. No exception for invoices or built-in records inside the list: the asker chooses, and `agreed-prices.ts` keeps its exception as an asker. A stable order. It answers from an old release too, because every design that was ever live is walked. Values that start from a linked record are read apart already and stay so. Look also at what packet/OUTSIDE-1-DOOR names in its record as further ways it noticed.


## FROM THE DOOR LANE, 29 December: ways of writing it saw and did not build
Yours, in the one list of design writes: `addLine.relations`, `parentRelationId`, `numberFieldId`; `shortfall.toFieldId`, `unit.toFieldId`, `stampFieldIds`, `backLinkRelationId`; a bill's `describeFieldId` and `draftNameFieldId`; the links of a record that a step opens. Where from: docs/execution/packets/OUTSIDE-1-DOOR.md on packet/OUTSIDE-1-DOOR (f5abc3b279), and `writesOf` in its outside-costs.ts, which is a good start for the walk. Read it, do not merge that branch. The test that closes the class must be red for each of these when it is taken off the list.
ORDER of these: `describeFieldId` first (it can name an employee). ALL of them are on the list before the door's word is ever stored: one added later changes the digests and asks owners for a new yes. Calculations stand in two lists on the door's branch; yours is one.


## THE CODE IS READ, 29 December: REVISE at b6b2112f13 (claude/review-COST-FOLLOW-1-code). One commit, batch 287 waits for it
1. A fill that copies a cost onto an invoice's LINES is withheld on main and is shown now (`design-writes.ts` 286, `agreed-prices.ts` 342 to 346). Mark a fill's amounts in the list and do not apply the invoice exception to them. One case in the PostgreSQL proof. Then go over every OTHER entry of the list the same way: for each, is anything withheld on main and shown now? A test that holds main's answer for each way against yours, on one design that has them all.
2. The sentence on the join with OUTSIDE-1-DOOR (record line 23): leave out only what goes into the amount the invoice bills; a copied mark-up stays followed.
3. "Every way" is made true: document forms start fields from other fields (`defaultFrom`, `derived`); put them on the list, and take the wrong reason out of the test.
4. The test compares its own names with what `designWrites` gives: an entry deleted from the list is red. Show it by taking each out once.
Push CODE FINAL AGAIN COST-FOLLOW-1; the same reader reads that difference alone.
