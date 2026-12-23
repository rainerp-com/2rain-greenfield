Verdict: REVISE
3a807bbce4236cfc298757ab08aa9bf79f1bff0b

Round 3. Read: the packet's own commits after 5f4bc243d, what the merge of BATCH-256 changed by hand, and the code they rest on. In a folder of my own I ran pure functions only: the stage function on 14 designs, the billing review on the form's own price rules, the drafted bytes with and without stages against d8c936bb3, and every control's `original` at this tip. No test, control, browser or database was run. The gates and controls lines of the record are still placeholders, as announced.
In short: B2 is closed at the cause, on the server. But "never in Cancelled" is new, and Cancel tells a person about lost money in only one of three cases. In the other two the hire can never be billed and nothing is said. The fix is one sentence in one function.

## Blocking
**B3. "Cancel contract" loses used time without a word when nothing is due yet, or when the charge stands on a draft that was not issued.**
- Where: `apps/web/src/surface-runtime.ts`, `moveUnbilledWarning`: the last `return` gives nothing when `charge.unbilled` is 0.00. That figure is what Generate would draft at this moment. It leaves out time that falls due later, and it counts a draft as billed (`billing-running-charge.ts`: "a draft included").
- Case 1, not due yet: day price 45.00, "charge until the agreed end", contracted 4 to 10 May, back on 6 May. On 7 May the page says 0.00 not yet billed (I ran the form's own rule: `notDue`, 0.00, "Billed once, when it ends"; the same with a monthly bill). The unit is back, so Cancel contract is allowed. The confirmation says nothing. On 10 May 270.00 falls due, and Generate answers "its charges can no longer be generated". A customer who brings the unit back early is just when a person presses "Cancel contract".
- Case 2, on a draft: 4 to 6 May, back; Generate drafts 90.00; nobody issues it. Cancel contract says nothing: unbilled is 0.00. The move raises the record's revision, so the draft can no longer be issued (`open-item-capability-executor.ts`, `#suppliedFence`, `openItem.lineSourceChanged`), and Generate, which used to draft it again, is now refused. The packet's own test shows the silence for Close: after Generate, with the draft not issued, `closing()` must not say "Not billed yet".
- The same later: an invoice issued before the cancelling and voided after it cannot be billed again. The confirmation is the only place to say so.
- Before this round none of this was lost: Generate worked while Cancelled. Point 2 of the ruling asks for the sentence, and claim 10 ("Cancel says before Confirm what is not billed and that it can never be billed afterwards") is not true today. What is left is an invoice typed by hand, for somebody who remembers.
- Also in other designs: the warning is asked only when no action at all leaves the new stage. With Contracted, Cancelled (cancels), then "File" to Filed, the function gives only Contracted (run), so the press that loses the money says nothing.
- Fix expected: ask the warning whenever no action leads from the new stage to one where charges are generated (`chargeStageRefusal` already works out that way), and then never return nothing. Add one sentence that holds for everybody and shows no figure: "After this nothing more can be billed for this record: not time that falls due later, and not a draft invoice that is not issued yet." The amount goes before it when it is known and above zero. Nothing changes for Close or for designs without the limit.
- Test, in `booked-stages-billing.test.ts` with its `confirming(..., 'cancel_contract')`: (a) Trip, returned before the agreed end; (b) Visit, after Generate, draft not issued. Both must say it; both say nothing today. One control that removes the sentence for a zero amount.

## B2 of round 2: closed at the cause
- `refuseChargeStage` runs in Generate's own transaction, after the coverage locks and before anything is worked out. The stage is read at the exact revision the press names. The later FOR SHARE on the same revision refuses when a move got there first; when Generate wins, its draft cannot be issued after the move. Both orders are safe.
- Every route to this action runs through that executor: page, preview, assistant, direct request, linked step. A repeated request returns its first answer and drafts nothing. A limit the program cannot read is refused, not ignored.
- A void or credit gives nobody a way round: a void frees the lines, and billing again is Generate, with the same question.
- The refusal names the way in the right order, from the released actions. The author, the approver and the staff worker's rebuild all read the same limit.
- Without stages: byte for byte the same rule and the same design as d8c936bb3 (run, by end and by month). With stages only the limit is added.
- A program below rung 153 refuses, also when no stage is locked. The merge brings no migration.

## Which stages, on other designs (run)
- One way out (Contracted, Out, Returned, Closed): all four. No limit: nothing. Several roles: only what each allows; none in common: refused while drafting.
- "Reopen" from Closed to Contracted: only Contracted; the way back is named. Safe.
- **Strict:** a step for corrections, Returned back to Contracted, takes the charges away while Out and Returned. A long hire could then not be billed while it is out. The author and the approver read it. List it.
- **Loose:** where Quote and Contracted both lead to Closed, Closed is allowed, also for a record that went back to Quote and straight to Closed. This form has no such action. List it.
- A stage added later is refused by Generate; the person who moves a record there is told once B3 is fixed.
- **A price rule that is live before the booking limit stays without one**, and nobody who sets the limit is told; only the record says so. The staff form cannot make this order for a new record. Say it in the limit's own sentence: "Generate charges keeps working in every stage until a price rule is drafted again."

## Not blocking
- "Bill clocked time" and "Bill lines" are other buttons with an optional choice of stages of their own; this limit does not reach them. The ruling speaks of Generate, so I do not count it, but claim 9 should say it, and the orchestrator should know: a business that bills clocked time on such a record can still do so on a Quote unless it chose stages.
- The branch "after this it can never be billed" also shows when the new stage does allow charges (a design with Approved to Closed directly). False there, on the careful side: look at `after` first.
- Close with a draft not issued: the draft can no longer be issued until Generate is pressed again. True to say, not said.
- A person who may not see charges is still told nothing at Close when the hours differ (round 2). Nothing shows a figure to such a person.
- The assistant's own confirmation of Close or Cancel does not carry these warnings; only the page and the board do.

## The four journeys
- They prove what their names say, by clicks, each in its own company, with one owner. Read on the way: refused as a Quote, nothing drafted, 70.00 once after the second approval, the balanced books; stock out, back, value 4.00 unmoved, Close refused while booked; signature refused, then given in a second browser; the deposit held, said, given back.
- Lost by the split and said in the record: a signed document with stock in one company, and a deposit that pays the invoice. "Change the contract" is now clicked.
- Every journey has a limit of 1,100 s; each closing step has 60 s and names what it waited for. A close that ends late is not reported twice.
- The estimates (400 s each) are round numbers until the gates are recorded.

## Controls
- 26, each `original` occurs once; so do the 5,405 mutations of all packets at this tip (four, in files I did not unpack, not checked). The four new ones remove what they name; `bs1-charge-limit-old-reader` is tested with no stage locked, so the older protection cannot hide it. The re-pointed ones keep their mutation; `close-in-order-throws-at-once` too.
- `bs1-cancelled-unbilled-untold` covers the amount above zero only: see B3.

## Join notes for BATCH-257 (c69b4e2a9)
- **Rung 153 is taken twice:** `DOCUMENT_SENDING_OPERATION_READER` (MARK-SENT-1) and `LOCKED_STAGE_OPERATION_READER`. Git joins it without a conflict; `rungTable` then throws when the program loads. Give this one the next free operation number after LOT-SERIAL-2 has its own (its 147 and 148 are taken too). EARLY-OUT-1's 153 and 154 are of the surface family: no clash.
- Text conflicts, tried: `package.json`, `run-matrix.sh`, the count in `expected-red-live-target.test.ts` (1630 and 1636: count again). `billing-generate.ts` and `surface-runtime.ts` join by themselves.
- **Shards:** 257 put 300 s of its own in 252; this packet's three files there hold 470 s. Move one side. EARLY-OUT-1 uses 252 to 254.
- **CUSTOMIZE-OPEN-1:** `contract-draft.ts:94` still works out every list, twice per Preview. Give it `documentTemplateTargets` and the customer link's list alone, and time Preview with ten types. `chargeStageWords` drafts and applies the rule once more for its sentence: time that too.
- **BOOKING-EDGES-1, GREEN-TAG-1:** both call `settleSignedTerms` in `guard-move.ts` (665 and 702); it is `settleEditLimits`. Git does not say so; the typecheck does.
- **GREEN-TAG-1:** a stage both `editableIn` and `locked` is refused; this form's record has an approval, so `editableIn` is refused on it anyway.
- **BILL-AT-CAP-1:** its one place is `CHARGE_STOPS` / `refuseStoppedCharge`, empty today. Put this limit there as one entry, reading the stage as `refuseChargeStage` does, and drop the second call, so list, amounts and press agree. Careful: that place is also asked by the charge so far. At a Quote the page would then say "refused" in place of the figure, and Cancel quote would lose its amount. Keep the figure for the warning, or let the sentence of B3 stand alone. It needs `definition.precondition` passed in.
- **RATE-START-1:** conflicts in `billing-generate.ts`, `billing.ts`, `booked-record-draft.ts`. Its new refusal (billed under an earlier form of the rule) is no edit of the record: do not add its code to `EDITS_RECORD`.
- **EARLY-OUT-1:** `hoursNotBillable` must not warn about an early start where the rule charges from the hand-over or the agreed start; the form's sentence "only then can those hours be billed" and the "Owner may change" line follow.
- **LOT-SERIAL-2:** conflicts in `app-server.ts`, `component-registry.ts`, `surface-runtime.ts`, `composition-root.ts`, `ai-draft-kinds.ts`. Hand over and Return must carry the unit's own number: run the stock journey again and read its two stock sentences.
- **SCHED-3A:** only shared lists and the database snapshot; its 0237 needs a new number.
- After the join run: `booked-stages`, `-lock`, `-billing`, the four journeys, `billing-binding-possession`, `charge-so-far*`, `rate-card*`, `document-sends*`, `test/unit/booked-record-draft`, `locked-stages`, `document-send`.

## Not verified
Every PostgreSQL and browser result, all controls red and restored, the journeys' times, the build, full CI. Case 1 of B3 was worked out with the billing functions, not pressed; case 2 was read. My folder's paths and scripts are not part of the packet.
