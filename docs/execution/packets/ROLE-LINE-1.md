# ROLE-LINE-1 — a rule on a line reads the shared record the line links to by the tick that lets the role see it

Status: BUILDING
CI tier: pending full
Branch `packet/ROLE-LINE-1` from `packet/BATCH-277` 13bc904ac. Critical: rights. Found as F1 by TASKS-REPAIR. No migration, no new right, role, permission, account or tax rule. No question to the owner.

## What exists and is reused
- The ticks `customers`, `items`, `locations` of a role (ROLE-CHOICES-1): the policy answers DENY and adds `sharedRecord`; `sharedRecordFieldIds` is the one list of what a tick shows. Only the query gateway knew it.
- What a role may not see of a type it reads: `fieldsWithheldFrom` (costs, hidden fields) and `ownRecordsFor` (own records), READ-SCOPE-1.
- A rule whose value cannot be read refuses already (`inspectValidation`): a value not read never passes, whatever the other half of the rule says.

## What is new
1. **The tick lets the rule read.** `#authorizeValidationReads` decides for each field a rule reads through a link: the read as today, or the tick of that shared type, held in the company of the record that is written, and only for a field the tick shows. A tick held in company A reads nothing for a record of company B. The value is read for the one linked record, inside the write.
2. **What the role may not see is not read:** no tick, a field withheld from the role, a record that is not the person's own. The save is refused in words: `This needs “Base unit” of the linked “Item”, which you may not see. Nothing was saved. Ask somebody who may see it.` The same words for all three reasons and for a record that is not there.
3. **One place, every door.** Every writer decides through the same function: the form, the import, lines made by a button or a list, a linked step, a move's rule, a workflow, the assistant. A workflow keeps both sides: its own role and the approver's each need the read or the tick.
4. The page, a button's refusal and the import show the sentence; the code of the refusal stays `MODULE_VALIDATION_OPERAND_UNREADABLE`.

## Functions that change
- `module-runtime-interpreter.ts`: `#authorizeValidationReads`, `loadFormulaPaths`, `requireFormulaValidation`.
- `current-policy.ts`: one input kind, asked only about a tick in a named company; it allows nothing a read did not allow.
- `workflow-gateway.ts`: the tick of both sides, for the rule's read only.
- `plain-refusals.ts`, `opened-record-run.ts`, the import's findings: the sentence.
- `item-flow.ts` keeps its sentence: it is right for a wrong unit or quantity.

## Where it meets the neighbours
- ROLE-PDF-1 and ONE-SHOP-ROLE-1 add ticks of a role; this packet adds none and touches neither `role-choices.ts` nor a migration.
