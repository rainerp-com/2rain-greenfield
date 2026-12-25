# BILLED-STANDS-1: work that is billed is not cancelled, turned back or billed past its price

Status: BUILDING (code final; controls and gates running)
CI tier: pending full
Branch `packet/BILLED-STANDS-1` from `packet/BATCH-270` at 50bda0f31. Money: Critical. No migration, permission, role, grant, ledger account, tax rule, option, change kind or dependency.

**For the orchestrator, one thing to know:** REPAIR S13 types "Agreed price" as a line of the list *Other costs*. The same list holds costs that ARE billed beside the hours (S14: 395.16 on one bill), and nothing stored tells the two apart, so that set-up still bills 214.00 beside 150.00. The cure holds where the agreed price is a line billed **in shares** (EVERY-LINKED-1), the block that means "agreed amount". The test here uses it.

## Claims
**One question** (`billed-stands.ts`): what is issued and not credited from a record, its lines, its clocked time and the records that belong to it? It reads the claims every bill stores, less what issued credit notes take back of each line. A line credited in part stands; a line of a void bill never does, also when it keeps its claim because it is never to be billed again (MONEY-ASKS-1).
1. **Cancel** and **turn back** are refused, naming the bill and the way out: "issued bill B-000004 stands on this record or on what belongs to it. To go on, void it first, or credit it in full." MAKE 38, 39; REPAIR S36. Turned back is: to the first stage, or from unfinished work to a stage its own buttons do not bill in. Reopening finished work stays free.
2. **Closing work billed in part asks** (your correction): the page names each line, "Not billed yet: CAD 1,200.00 of South (40 % is billed)", and a person says why it will never be billed. The reason, the lines and the amounts are kept in the record's own change document with who and when; the history page shows the reason without the amount. The yes holds for the figures shown and is asked again under the lock. A board, a step and the assistant are refused and sent to the page. MAKE 37: section and job each ask.
3. **What a bill rests on stays.** The last live work order of a billed section is not cancelled, put away unfinished or linked elsewhere; a second live one lets it go. MAKE 38.
4. **No bill without the work.** A section whose every work order was cancelled is not billed again, and a draft from before is not issued. MAKE 31.
5. **Shares are taken back last first.** Void of 33.00 is refused while 33.01 and 34.00 stand, and names the record and the bills. MAKE 30.
6. **Beside an agreed price** the buttons for other lines, parts and time are not on the page and bill nothing by any door; the close page no longer calls that work "not billed yet". An extra is a line of its own with its own price beside the agreed one: 32.00, tested. Take the agreed price off: 54.00 + 128.00 + 32.00 = 214.00.

**What belongs to a record:** records that link to it and that its own design waits for (`linkedHereIn`) or keeps as agreed with it (`whileLinked`). A customer, a machine or a place is never held by the jobs that name it.

## Every door
Page, list, board, assistant, workflow, import and a step of another action pass one place, `prepareMutationOnClient`. The bill buttons ask in `docgen-bill.ts` and `docgen-time.ts`, Issue and Void in `open-item-capability-executor.ts`. The owner's own rules answer first, because they name each open record. Two at once: Issue holds what it bills; Cancel waits for it, or says "Try again".

## Work that is live today and can now be stopped
- Cancel, or back to the first stage, with an issued bill: void or credit it first. **A credit that names no bill line lets nothing go**; that bill has to be voided.
- Cancelling the last work order of a billed section.
- Voiding an earlier share before a later one. EVERY-LINKED-1 said "in any order"; one subtest of `billed-shares` says the new order. The figures are the same.
- Hours or parts billed beside a line billed in shares on ONE record (a long job in phases with extras by the hour): the extra becomes a line of its own.
- An action that closes work and needs an approval, or that closes another record by its step, cannot carry the answer: close that record by its own button first.

## Decisions
- Paid or unpaid makes no difference: a paid bill has its payment released before a void, as before.
- Putting an old finished record away (archive) is not refused: it cancels nothing.
- Only a person's actions are asked. Moves an engine makes (stock, posting) correct facts and stay as they were.
- A record whose stage was reached before its owner made the rule, and that never had a work order, is billed as before.

## Not held, listed
- A customer's answer on a link (`contact_decide`, SQL) still moves a billed record: open since BILLED-CHARGE-1, needs a decision and a migration.
- Collect does not ask claim 4 when it makes a draft. A draft bill of a section is still issued after its project went back to a quote with nothing issued.
- Work billed first and given an agreed price afterwards is not compared with it.
- A record that only links to another, where the design neither waits for it nor keeps it, is not found.

## For the join
- PROOF-2: the subtests "TODAY WRONG" 30, 31, 37, "38, 39" and S36 turn. Their files with the new expectations are on `claude/wip-BILLED-STANDS-1-proof2`; the four `proof2-*` helpers here are PROOF-2's own, unchanged.
- SECTIONS-ONE-BILL-1: the void rule works line by line, so several records on one bill are each named. MONEY-ASKS-1 also edits Void: this check stands before the lines are released.
RESULTS PENDING
