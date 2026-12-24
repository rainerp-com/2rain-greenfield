# CREDIT-LIMIT-2 — An action stops when the customer's credit limit is reached

Status: DESIGN, ready to read (building goes on meanwhile)
CI tier: pending full
Branch `packet/CREDIT-LIMIT-2` from `origin/main` 28e63b0b0. Critical: money and rights. Released from the hold by the owner on 24 December. No trade word in the code; used by hire, fabrication, repair, wholesale.

## Start: what exists
- `guardMove` ("Rule on an action") puts conditions on an action; the one state writer asks them under the record's lock, for every route. "Warn" shows what was found before the yes.
- Every action has a right of its own (`..._action_<name>`), which the company gives to its own roles. An action can ask for a text ("needs a reason").
- The built-in order checks a limit at Confirm (`settlement-capability-executor.ts`): open invoices, plus confirmed orders not invoiced, plus this order, under one lock for each customer.
- No own record type can ask this. No unmerged branch has it (CREDIT-LIMIT-1 was never begun).

## Design
1. **One new condition, `creditLimit`, in `guardMove`.** The company chooses: the action; the link to the customer; the customer's limit field; the record's amount (a money field of the record, or one of its lines, added up); the stages in which the record counts as **agreed work**. Every action that brings a record from outside these stages into them is stopped, not only the one chosen. The first stage cannot be one of them. "Only warn" is not offered.
2. **What counts, in the limit's currency:** (a) open invoices and charges less unused payments and credits, own types and built-in invoices; (b) agreed and not billed: each live record of every type with this rule, in its agreed stages, line by line its amount less what issued invoices took from that line, never below zero; and confirmed built-in orders not invoiced; (c) this record. Over all legal companies of the customer, as the built-in order does. Stopped when a + b + c is more than the limit: 3,200.00 + 1,000.00 + 800.00 passes at 5,000.00, 800.01 is stopped.
3. **Empty is no limit; 0.00 is nothing on credit:** an order passes only if the customer has paid ahead.
4. **What cannot be known stops, in words:** no customer, a line without an amount, a record in another currency than the limit. Invoices and agreed work in another currency are named with number and amount, never converted.
5. **A person the company names may let it through.** The company names a second action into those stages ("Confirm over the limit") and a text for the reason. That action shows the same figures as a warning, is refused while the reason is empty, and has its own right: only the roles that hold it can press it. It moves that one record; the next one is stopped again. The action, the person and the reason stand in the record's history. **No new kind of right.** The approver reads which roles hold it now.
6. **Two at once:** one lock for each customer, the same one the built-in Confirm takes. The second reads "Somebody is working on this" and nothing changes.
7. **One rule, not two:** one module adds up the figures; the built-in Confirm calls it. In an app without the new rule the built-in order is as it was, to the byte, with 0 as "none". In an app with it the built-in Confirm counts own work too and reads 0.00 as nothing on credit; its form "Set credit limit" then says so and may be left empty.
8. **What a person reads:** the three figures, the limit and what is over, on the review before the yes and in the refusal. Who may not read one of the record types, or where another company's records count, reads only that the limit is reached.
9. **Real sign-in:** closed (`kind=creditLimit` until its own review), in the worker and in the database: migration 0306 (that one list, nothing else).

## Decided, tell me if wrong
- The rule asks at the action only. A later change of amount or customer, where the stages still allow edits, is not asked again; the approver reads this.
- Tax not yet invoiced is not in "agreed"; an issued invoice counts with its tax.
- A credited invoice line does not become "agreed, not billed" again.
- Money still held as a deposit: counted as the page "Who owes us" counts it.

## Tests planned
The owner's numbers through the real writer; empty, 0.00, paid ahead; part billed, part paid, credit; draft and void; another currency; two at once, six rounds, own with own and own with built-in; second customer and second tenant; who may not read; the let-through with and without right and reason, and the next record; an app without the part byte for byte; one clicked journey. A control for each claim.
