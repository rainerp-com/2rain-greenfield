# BILLED-STANDS-1: work that is billed is not cancelled, turned back or billed past its price

Status: BUILDING (code final, round 2; controls and gates running)
CI tier: pending full
Branch `packet/BILLED-STANDS-1` from `packet/BATCH-270` at 50bda0f31. Money: Critical. No migration, permission, role, grant, ledger account, tax rule, option, change kind or dependency.

**For the orchestrator:** REPAIR S13 types "Agreed price" as a line of the list *Other costs*. The same list holds costs that ARE billed beside the hours (S14: 395.16 on one bill), and nothing stored tells the two apart, so that set-up still bills 214.00 beside 150.00. The cure holds where the agreed price is a line billed **in shares** (EVERY-LINKED-1), the block that means "agreed amount".

## Claims
**One question** (`billed-stands.ts`): what is issued and not credited from a record, its lines, its time and what belongs to it? A line credited in part stands; a line of a void bill never does. **The rule for all of it:** only what the design says plainly is refused; where it would have to be guessed, a move is as free as before.
1. **Cancel** and **turn back** are refused, naming the bill and the way out. MAKE 38, 39; REPAIR S36. Turned back is: out of unfinished work, to a stage every way to the present one goes through, that is the first or bills nothing. Finished work is always opened again.
2. **Closing work billed in part asks:** "Not billed yet: CAD 1,200.00 of South (40 % is billed)"; a person says why it never will be. Reason, lines and amounts are kept in the record's change document with who and when; the history shows the reason. The yes holds for the figures shown and is asked again under the lock. A board, a step and the assistant are refused and sent to the page. MAKE 37: section and job each ask.
3. **What a bill rests on stays.** The last work order behind a billed section is not cancelled, put away unfinished or moved to another section; a second one that is not cancelled, done ones too, lets it go. MAKE 38.
4. **No bill without the work.** A section whose every work order was cancelled is not billed again. MAKE 31. Issue refuses a draft of a cancelled record or of one whose work is gone, also where the button names no stages, and names the record; the button takes the line off, and Cancel warns of the draft before the yes.
5. **Shares are taken back last first.** Void of 33.00 waits for 33.01 and 34.00 and names the record and the bills. MAKE 30.
6. **Beside an agreed price** the other bill buttons are off the page and bill nothing by any door. "Parts are billed" takes the parts of such a job as covered, so it closes; an hourly job in the same type still waits for its 54.00. An extra is a line with its own price beside the agreed one: 32.00, tested. Agreed price taken off: 214.00.

**What belongs to a record:** records that link to it, of which its own rule needs at least one (`linkedHereIn`), or that are kept as agreed with it (`whileLinked`). A rule content with none holds nothing: a machine is lent again whatever its old jobs billed. The customer of the bills is never held.

## Every door
Page, list, board, assistant, workflow, import and a step pass `prepareMutationOnClient`. The bill buttons ask in `docgen-bill.ts` and `docgen-time.ts`, Issue and Void in `open-item-capability-executor.ts`. The owner's own rules answer first. Issue against Cancel, both orders: one goes through.

## Work that is live today and can now be stopped
- Cancel, or back to the first stage out of unfinished work, with an issued bill: void it, or credit each of its lines in full. **A credit that names no line lets nothing go**; the words offer credit only where the application credits by line. Such a credit has to be taken off before the void.
- **A deposit or cancellation fee the shop keeps:** credit the bill, cancel, then bill the fee by hand; or bill the fee on a record of its own.
- A draft of a job that was cancelled is no longer issued. Before, Issue said "only if the customer still owes it". Issue it first, or bill by hand. Four subtests of `bill-stages` and one of `taken-stages` say the new rule.
- Cancelling the last work order of a billed section: make the new one first.
- Voiding an earlier share before a later one (one subtest of `billed-shares`). Where each of two bills holds the later share of the other, credit the later parts.
- Hours or parts billed beside a line billed in shares on ONE record: the extra becomes a line of its own.
- Closing with a rule that needs at least one linked record asks for the rest of all of them, old ones too.
- An action that closes work and needs an approval, or that closes another record by its step, cannot carry the answer: close that record by its own button.

## Decisions
- An end is a stage no action leads on from, or one marked as a success from which each action leads back. **Without that mark a stage with a way back may be a pause, so it asks nothing:** the review's words would have asked "why will this never be billed" of a job put on hold. An unmarked "Closed" with "Open again" is therefore not asked.
- An unmarked stage with only ends and ways back after it is finished work, so "Agreed" needs its "in progress" mark to be held from "Back to quote".
- Putting an old finished record away is not refused.

## Not held, listed
- A customer's answer on a link (`contact_decide`, SQL): open since BILLED-CHARGE-1, needs a decision and a migration.
- A move an engine makes at a person's press (undoing a hand-over): `assertRecordStateMove` does not ask this. An UNFINISHED job with 50.00 issued can be archived. A purchase order with a supplier's issued bill can be cancelled where only its own guards look.
- Rent drafted by a rate plan is still issued after its order was cancelled: used days are owed.
- Work billed first, or on a draft, and given an agreed price afterwards is not compared with it; pressing the button takes the draft's lines off. A section's draft is still issued after its project went back to a quote with nothing issued.

## For the join
- PROOF-2: "TODAY WRONG" 30, 31, 37, "38, 39" and S36 turn; their files are on `claude/wip-BILLED-STANDS-1-proof2`. The four `proof2-*` helpers here are PROOF-2's own.
- MONEY-ASKS-1: this check in Void stands before the lines are released. SECTIONS-ONE-BILL-1: `pressStop` is asked for each section, and one refused section must be named, not stop the others.
