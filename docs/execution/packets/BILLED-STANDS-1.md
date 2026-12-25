# BILLED-STANDS-1: work that is billed is not cancelled, turned back or billed past its price

Status: DESIGN (building)
CI tier: pending full
Branch `packet/BILLED-STANDS-1` from `packet/BATCH-270` at 50bda0f31. Money: Critical. No migration, permission, role, account, tax rule or option.

## What exists
- Which live bill lines were made from a record: `open_item_line_invoiced` (0159), read by `docgen-invoiced-guard.ts` (BILLED-CHARGE-1, batch 264) for a collected record or one line; and by key, for a record's own lines, by `record-invoiced-read.ts` `linesOf`. Two spellings of one question.
- Every writer of a stage passes `assertRecordStateMove` (`record-state-move.ts:107`). It asks only whether a COLLECTED record leaves its billed stages (`billedStageRefusal`). A job whose LINES or TIME are billed, or whose sections are, is asked nothing.
- "Bill it once it is In work" (`runtime/src/bill-stages.ts` `billStop`) reads the record's stage only, not whether what let it into that stage still stands.
- Shares of a line (0280) keep where each starts; Void (`open-item-capability-executor.ts` `#void`) gives back any of them in any order.

## What is wrong (PROOF-2)
MAKE 38, 39, REPAIR S36: cancelled, or a quote again, with 3,200.00 / 50.00 issued. MAKE 37: closed with a section at 40 %. MAKE 31: billed again, 3,200.00, after its only work order was cancelled. MAKE 30: 33.00 taken back before 34.00. REPAIR S13: 150.00 agreed and 214.00 beside it.

## The cure: one question, `billed-stands.ts`
**What is issued and not credited from these records?** Issued, not voided lines whose source is the record, one of its lines or its time, less what issued credit notes name of them; a line stands while anything of it is left. How much a credit is worth is not decided: a line credited in part stands. Asked at:
1. **A move of the record** (`assertRecordStateMove`: page, list, board, step of another press, assistant, workflow). Refused when something stands on it, its lines or the records that belong to it, and the move
   - *cancels*: marked as cancelling, or into a cancelled end (`isCancelledEnd`, as the bill buttons read it);
   - *turns back*: to its first stage, or from work in progress to a stage before it in which its own buttons do not bill. Reopening finished work stays free (S1: 182.00, then 68.00);
   - *closes*: into a stage from which no action leads further and its own buttons bill nothing, while a line is billed in part (40 % of 2,000.00).
2. **What belongs to it**: records that link to it and that its own design waits for (`linkedHereIn`) or keeps as agreed with it (`whileLinked`). A machine, a customer or a place is not held by the jobs that name it.
3. **What its bill rested on**: a section got into "In work" because a work order was live. The last such work order is not cancelled while the section is billed; another live one lets it go.
4. **The bill press** (lines, taken, time): refused when the record's stage waited for such a record and none is left.
5. **Void**: a share is not taken back before a later one: 33.00 waits for 33.01 and 34.00.
6. **The other bill buttons**: while a line of the record holds an agreed price that is billed in shares, the buttons for its other lines, parts and time bill nothing and say so. Taken off: 214.00.

The refusal names the bill ("issued bill B-0004") to a person who may open such bills, and the way out: void it, or credit it, first.

## Stays as it is
Drafts; engines' own moves (stock, posting); what a credit gives back; the owner's own rules on actions; voiding in order; archive guards.
## Live work this can stop (to be named in the record)
Cancel, back to the first stage and close with a part billed; hours billed beside an agreed price on one record.
## Not held here
A customer's answer on a link (`contact_decide`, SQL): open since BILLED-CHARGE-1, needs a decision and a migration.
