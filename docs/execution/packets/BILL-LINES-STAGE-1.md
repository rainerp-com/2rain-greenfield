# BILL-LINES-STAGE-1 — the owner says in which stages a record is billed, and a cancelled one is not

Status: IN PROGRESS
CI tier: pending full
Branch `packet/BILL-LINES-STAGE-1` from `packet/BATCH-258`. Money: Critical.

## Start
**Exists.** The billing button carries a limit already (`gateStateIds`, `document-generation-schema.ts`): the press of "Bill lines" (`docgen-bill.ts`) and of "Bill clocked time" (`docgen-time.ts`) refuse outside it, and the approver reads it (`render.ts`). A lifecycle says what an end means: an action may be marked as cancelling the record (`meaning: 'cancels'`), a stage as Success or Blocked (`statusRoles`).
**Missing.** No form and no assistant input sets the limit for lines; for hours only "approved in these stages" does. With no limit, both buttons bill a cancelled order. The record page says nothing before the press, and Cancel does not say what lines are not billed.
**Slice.** (1) "Billed in these stages" on the forms for lines and hours, one input for form and assistant, written as the existing limit. (2) A design that says nothing: a stage no action leaves, marked as a cancellation (never by its name), is not billed. (3) One sentence for page, Confirm, press and assistant; Cancel says what is not billed; Issue names a cancelled order.
