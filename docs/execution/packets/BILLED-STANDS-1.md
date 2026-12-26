# BILLED-STANDS-1: work that is billed is not cancelled, turned back or billed past its price

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51870310147
Branch `packet/BILLED-STANDS-1` from `packet/BATCH-270` at 50bda0f31. Money: Critical. No migration, permission, role, grant, ledger account, tax rule, option, change kind or dependency.

**For the orchestrator:** REPAIR S13 types "Agreed price" as a line of the list *Other costs*. The same list holds costs that ARE billed beside the hours (S14: 395.16 on one bill), and nothing stored tells the two apart, so that set-up still bills 214.00 beside 150.00. The cure holds where the agreed price is a line billed **in shares** (EVERY-LINKED-1), the block that means "agreed amount".

## Claims
**One question** (`billed-stands.ts`): what is issued and not credited from a record, its lines, its time and what belongs to it? A line credited in part stands; a line of a void bill never does. **The rule for all of it:** only what the design says plainly is refused; where it would have to be guessed, a move is as free as before.
1. **Cancel** and **turn back** are refused, naming the bill and the way out. MAKE 38, 39; REPAIR S36. Turned back is: out of unfinished work, to a stage every way to the present one goes through, that is the first or bills nothing. Finished work is always opened again.
2. **Closing work billed in part asks:** "Not billed yet: CAD 1,200.00 of South (40 % is billed)"; a person says why it never will be. Reason, lines and amounts are kept in the record's change document with who and when; the history shows the reason. The yes holds for the figures shown and is asked again under the lock. An agreed line of which nothing is billed is named too, as "0 % is billed": North 8,000.00 at 40 % and South 2,000.00 at nothing ask for 6,800.00. Where nothing at all is billed, it is only told, and closes as before. A board, a step and the assistant are refused and sent to the page. MAKE 37: section and job each ask.
3. **What a bill rests on stays.** The last work order behind a billed section is not cancelled, put away unfinished or moved to another section; a second one that is not cancelled, done ones too, lets it go. MAKE 38.
4. **No bill without the work.** A section whose every work order was cancelled is not billed again. MAKE 31. Issue refuses a draft of a cancelled record or of one whose work is gone, also where the button names no stages, and names the record; the button takes the line off, and Cancel warns of the draft before the yes.
5. **Shares are taken back last first.** Void of 33.00 waits for 33.01 and 34.00 and names the record and the bills. MAKE 30.
6. **Beside an agreed price** the other bill buttons are off the page and bill nothing by any door. "Parts are billed" takes the parts of such a job as covered **once a part of that price is issued** (also one credited since: its button bills it no more); until then Close is refused with "bill the agreed price first": 150.00 agreed and nothing billed, a draft, and a void bill. An hourly job in the same type still waits for its 54.00. A draft of 54.00 from before the price was agreed goes off by its own button, which stays on the page until then. An extra is a line with its own price beside the agreed one: 32.00, tested. Agreed price taken off: 214.00.
7. **What is let go is said** (review round 2). Closed without the mark Success and with a way back: "Not billed yet: CAD 1,200.00 of South (40 % is billed). You can still confirm." Back to the first stage without the mark In progress: "Issued bill B-000004 stands on this record". The page, the board, the assistant and an approver read it (`previewMoveWarnings`), under their own rights. Cancel names a bill on records that only link to this one ("every job is closed, or there is none"). An automation or a step nobody watches reads none of these sentences. The approver of a design reads which mark decides it.

**What belongs to a record:** records that link to it, of which its own rule needs at least one (`linkedHereIn`), or that are kept as agreed with it (`whileLinked`). A rule content with none holds nothing: a machine is lent again whatever its old jobs billed. The customer of the bills is never held.

## Every door
Page, list, board, assistant, workflow, import and a step pass `prepareMutationOnClient`. The bill buttons ask in `docgen-bill.ts` and `docgen-time.ts`, Issue and Void in `open-item-capability-executor.ts`. The owner's own rules answer first. Issue against Cancel, both orders: one goes through.

## Work that is live today and can now be stopped
- Cancel, or back to the first stage out of unfinished work, with an issued bill: void it, or credit each of its lines in full. **A credit that names no line lets nothing go**; the words offer credit only where the application credits by line. Such a credit has to be taken off before the void.
- Closing a job with one agreed line billed and another at nothing (150.00 and 32.00) asks on the page, and is refused on a board, by a step and by an automation. Of a record that belongs to it, such a line counts only in a stage that a button of the agreed price names or that is marked Success: an extra that waits or was declined is not asked for.
- **A deposit or cancellation fee the shop keeps:** credit the bill, cancel, then bill the fee by hand; or bill the fee on a record of its own.
- A draft of a job that was cancelled is no longer issued. Before, Issue said "only if the customer still owes it". Issue it first, or bill by hand. Four subtests of `bill-stages` and one of `taken-stages` say the new rule.
- Cancelling the last work order of a billed section: make the new one first.
- Voiding an earlier share before a later one (one subtest of `billed-shares`). Where each of two bills holds the later share of the other, credit the later parts.
- Hours or parts billed beside a line billed in shares on ONE record: the extra becomes a line of its own.
- Closing with a rule that needs at least one linked record asks for the rest of all of them, old ones too.
- An action that closes work and needs an approval, or that closes another record by its step, cannot carry the answer: close that record by its own button.

## Decisions
- An end is a stage no action leads on from, or one marked as a success from which each action leads back. **Without that mark a stage with a way back may be a pause, so it asks nothing:** the review's words would have asked "why will this never be billed" of a job put on hold. An unmarked "Closed" with "Open again" is therefore told of, not asked.
- An unmarked stage with only ends and ways back after it is finished work, so "Agreed" needs its "in progress" mark to be held from "Back to quote".
- Putting an old finished record away is not refused.
- Where the button of the agreed price also bills in Closed, closing at 40 % says nothing: the rest can still be billed there.
- "Cancelled" now means the same to the button, the approver, the forms and a merge of customers: also a stage that only cancelling actions lead to and from which a record may come back. A button without stages stops billing there; a fee for the cancellation is billed by hand.

**Speed** (measured in round 2): Cancel of a job with nothing billed takes 110 to 143 ms with 50,000 claims in the company, 127 to 193 ms with a few; a refusal 244 ms. It reads by the record and its lines, not by the type.

## Not held, listed
- A customer's answer on a link (`contact_decide`, SQL): open since BILLED-CHARGE-1, needs a decision and a migration.
- A move an engine makes at a person's press (undoing a hand-over): `assertRecordStateMove` does not ask this. An UNFINISHED job with 50.00 issued can be archived. A purchase order with a supplier's issued bill can be cancelled where only its own guards look.
- Rent drafted by a rate plan is still issued after its order was cancelled: used days are owed.
- Work billed first and given an agreed price afterwards is not compared with it. A draft from before is still issued beside it by whoever does not press its button. A section's draft is still issued after its project went back to a quote with nothing issued.
- A section of a project with nothing billed, in a stage that is not marked and that no button of its agreed price names, is neither asked for nor told of when the project closes. Cure: mark that stage Success, or name it in the button.
- Not checked: two buttons that bill one line in shares from two different amount fields. If a design may have that, such a line is named twice.

## For the join
- PROOF-2: "TODAY WRONG" 30, 31, 37, "38, 39" and S36 turn; their files are on `claude/wip-BILLED-STANDS-1-proof2`. The four `proof2-*` helpers here are PROOF-2's own.
- MONEY-ASKS-1: this check in Void stands before the lines are released. SECTIONS-ONE-BILL-1: `pressStop` is asked for each section, and one refused section must be named, not stop the others.

## Review
Five rounds (`origin/claude/review-BILLED-STANDS-1`), accepted at d9720b508. After it only tests, evidence and this record changed. **ef7bc4088 must not be used alone:** it was committed while a control had changed `module-runtime-interpreter.ts` in the same folder; f1651ca89 puts the file back, and `packages`, `apps` and `scripts` are equal to d9720b508.

## Controls and gates, run in the lane (Node 22.22.2, PostgreSQL)
- 25 of 25 own controls red and restored, and 6 older ones on the same lines (4 re-pointed in BILL-LINES-STAGE-1 and INVOICE-WORDS-1). Five own ones ran on round 4 (6a698a30b), before the filter for declined extras; one own and one older on f1651ca89; the rest on d9720b508.
- PostgreSQL, 38 files, 390 pass, 0 fail: `billed-stands` 14, `-free` 9, `-clicks` 9 (browser), `parts-settled` 8, `bill-stages` 22, `billed-shares` 14; and the files of time, parts, credits, merges, moves and bookings that these doors touch.
- PROOF-2 with this tip: `make-contract` 23 pass and 2 fail (rows 34 and 35, which fail on BATCH-270 too), `repair-stock` 13, `repair-hours` 23.
- Unit: 176 files, 2,413 pass, 3 fail, the same three on 50bda0f31: `merge-points-at`, `learn-tour`, `customization-ai-draft-slice2`. The new "Go on" button is listed in `learn-tour`.
- tsc, eslint, prettier, regen-shared, boundaries, app-release, language-coverage and expected-red are green. Four architecture tests need Docker and fail on 50bda0f31 too (`dependency-boundaries` 17 to 19, `repository-hygiene` 9).
- **Not verified:** the full matrix, `check:reachability` (needs its files), a phone, two companies in one test of this packet. `company-rule-pins.json` did not move.

## Test it yourself
1. Bill a job for 50.00, issue it, press Cancel: it names the bill. Void the bill: Cancel goes through.
2. Agree 2,000.00, bill to 40 %, press Close: it asks about CAD 1,200.00. Give a reason, confirm, and read it in the history.
3. Give a job an agreed price of 150.00: "Bill time" is gone from its page. Add an extra of 32.00 beside it and bill it.
