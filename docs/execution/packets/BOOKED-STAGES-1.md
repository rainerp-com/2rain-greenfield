# BOOKED-STAGES-1 — one booked record with stock, stages, amounts and a document to sign, by clicking

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51294385989
Lane 2026-12-22 and 23, `packet/BOOKED-STAGES-1`. Holds `packet/BATCH-256` d8c936bb3 (batches 253 to 256 with every packet this one rests on). Design: RENTAL-JOURNEY-1, P2 and P6.
Migrations: none. Since batch 258: operation reader rung 160; shards 260 to 265 (153 and 252 to 257 in the lane).

## Start (what exists, what was missing, the slice)
- Existed: the form "New record with a booked period", and apart from it "Bookings that move stock"; stages, an approval and the booking limit as change members without a signed-in form.
- Missing: one design with all of it; a stage in which a record cannot be edited; one proof from quote to final bill in one company.
- Slice: optional boxes on that one form, one optional setting on a stage, clicked journeys. Nothing in the code names an industry.

## Claims
1. A design without the new boxes is byte for byte the one RENTAL-FORMS-1 drafted (digest pinned). A form drawn before the boxes existed still posts.
2. **Stages**: Quote, Approved, Contracted, Closed, Cancelled. The unit is held, confirmed or handed over only while Contracted, and the record is not closed or cancelled while a booking is live.
3. **Who approves**: the form asks who approves the quote and whether the person who asks may decide. Default: anyone who may approve, never the person who asks. A sole owner gets past Quote by saying Yes, or by naming a role nobody holds; the page then says nobody else checked it.
4. **What was approved stays** (ruling after this record's STOP): `declareLifecycle` takes one optional setting on a stage, "Records cannot be edited here". It holds for the record and its lines, by page, assistant and direct request; import only creates records, in the first stage, which can never be locked. The compiler refuses a release that says it and does not keep it, and a program older than rung 160 refuses such a release. This form sets it on Approved, Contracted, Closed and Cancelled, with or without a document. To change something a person presses Revise; the approval must then be asked again, a request sent before can no longer be signed, and a document signed before no longer lets Contract through. The signature is not voided by itself: the page says "This document was signed for an earlier version of the record", and a person voids it.
5. The document to sign is made and offered only while Approved, and Contract waits for the signature. This follows from the lock: it holds wherever the waiting action leaves only locked stages, and changes no other design. A preview works in every stage. A request made by hand for an older document is still accepted by the server, but the customer cannot sign it (tested); refusing it there needs a migration.
6. **Stock**: Hand over and Return move one unit between its two places. **Amounts**: up to three named money fields in the record's currency.
7. The staff worker admits such a design only when its choices rebuild all of it. The assistant drafts the same bytes for stock, stages, approver, limit and amounts.
8. **Changing a contract** (review B1): "Change the contract" takes a contracted record back to Quote; approval and signature are asked again. It is refused while the unit is held, confirmed or out, and works once it is back. So a hire whose real hours differ from its dates can be billed. Generate charges, when it says to change the start or end of a locked record, names this action. Hold and Hand over say beforehand when the hours could not be billed. Closing says what is not billed yet and what is still held; it does not refuse.
9. **Charges wait for the agreement** (review round 2, B2, ruled strict): where a record's bookings are limited to stages, a price rule drafted for it limits Generate charges to those stages and the ones after them that do not lead back to booking: here Contracted and Closed, never Quote, Approved or Cancelled. It is the condition of the released action, worked out from the design by the one function that the form, Customize and the assistant share; nothing names an industry. The server refuses in the press's own transaction, by page, assistant, direct request or linked step, and says the way on ("Press “Approve”, then “Contract” first"). A move at the same moment: one of the two wins, nothing is drafted from the Quote. The author and the approver read the limit. The limit is Generate's only: this form drafts no other billing button. "Bill clocked time" has a choice of stages of its own (none ticked: every stage). **"Bill lines" has none, on the form or for the assistant, and bills in every stage, Cancelled included.** A design without such a limit keeps its bytes; a program older than rung 160 refuses one with it.
10. **Cancel** (review round 3, B3): "Cancel contract" always says before Confirm: "After this nothing more can be billed for this record: not time that falls due later, and not a draft invoice that is not issued yet." So does any move from a stage where charges are generated to one that leads to none. The amount stands before it when it is known, above zero and may be shown. "Cancel quote" and "Cancel approved" say that nothing more can be billed when there is an amount, or when it is hidden or cannot be worked out; at 0.00 they say nothing. Close is unchanged. The page and the board say it.
11. **Four clicked journeys**, each in its own blank company, by the owner alone. `owner-clicks-contract`: quote, approve, Revise, approve again, sent, signed by the customer in a second browser, Contract, closed. `-stock`: the tool booked, out, back in stock, its value unmoved, Close refused while booked. `-money`: booked, out and back, taken back to Quote (charges refused there), contracted again, CAD 70.00 billed once, the trial balance balances. `-deposit`: CAD 300.00 held, said on the record and before closing, released, the customer's credit again. **No single company shows them together.** Not shown by clicking any more: a signed document with stock in one record (`owner-clicks-booked-stages` makes that design live), and the deposit paying the invoice or paid back (`owner-clicks-deposit` shows both).

## Done by a fixture and not by a person, in the journeys
- The hosting company's two steps: the tenant with its company, and the first owner's invitation.
- Passkeys: a virtual device in each browser (`passkeyDevice`). The virus scanner: a stand-in behind the scanner process's socket (`customer-signing-services`).
- Time: no clock is moved in the journeys. The booking starts a minute or two ahead and the test waits, so one day is billed. `booked-stages-billing` does hold the booking clock, for hires of one and four days.

## Found
- A role with a fixed list of permissions cannot be named on this form: the compiler refuses an approver who may not approve, and nobody can give a right on a record type that does not exist yet. Only roles with all permissions are offered (as shipped: Admin). The form says how to name another role afterwards.
- The review of a charge shows a period that begins at the agreed start (12:44), not at the hand-over (12:57). Only the period SHOWN starts there: the amount follows the time used. The once-only fee is dated at the agreed start.
- The invoice form allows a number prefix of one letter, but then refuses with "Choose a listed invoice type". Older; not fixed here.
- A record page has no Change hours button: a page takes the hours in Hold only.
- On the record page two buttons read "Approve": the action and the decision. The journey decides on "Record approvals".
- A save refused because the record changed says only "The provider refused this operation" (MODULE_REVISION_CONFLICT).
- `contract-sign-browser` no longer needs the fixture's permissions: the owner holds them (DOC-GRANTS-1), and the test checks each one.

## Controls (`test/evidence/BOOKED-STAGES-1.expected-red.json`)
27. Red and restored on the joined tree: all but the seven marked *, whose code this round did not change (run after round 1, left for GitHub). bs1-closed-unbilled-untold and the two bs1-cancelled ones ran on round 3's code; most others ran before the last test cases were added.
- The lock: bs1-lock-page-only* (page), bs1-signed-amount-changed* (server), bs1-lock-lines-open* (lines), bs1-approved-unlocked, bs1-locked-stage-still-edited, bs1-locked-stage-old-reader, bs1-lock-goes-with-a-new-stage.
- Approval and signature: bs1-old-approval-counts*, bs1-paper-from-a-quote*, bs1-handed-over-unsigned, bs1-asker-decides-unasked.
- Charges and money: **bs1-charged-as-a-quote** (the server's condition), bs1-charge-limit-left-out, bs1-charge-limit-old-reader, bs1-cancelled-unbilled-untold, bs1-cancelled-zero-untold (these five are new), bs1-contract-never-changed, bs1-hours-not-warned, bs1-refusal-names-no-way, bs1-closed-unbilled-untold, bs1-time-billed-twice, bs1-deposit-left-on-books.
- The form: bs1-whole-change-compared, bs1-no-stages-unasked, bs1-any-consent, bs1-quote-not-booked*, bs1-booking-given-back* (it also protects "not while the unit is out"). Re-pointed, the same claim: close-in-order-throws-at-once (OWNER-JOURNEYS-4).

## Gates (Node 22.22.2, sandbox PostgreSQL 16, on the joined tree)
- PostgreSQL, 21 files, passed/failed. The journeys, each alone on the machine: owner-clicks-contract 1/0 (289 s), -stock 1/0 (387 s), -money 1/0 (377 s), -deposit 1/0 (349 s). On a machine twice as slow each stays under 800 s; each has a limit of 1,100 s, and each closing step of the fixture 60 s with the name of what it waited for.
- booked-stages 5/0, -lock 6/0, -billing 7/0 (red before the fix: a Quote was billed); billing-binding-possession 16/0, billing-many-bindings 12/0, billing-binding-button 5/0, charge-so-far 8/0, -possession 6/0, -at-end 3/0, rate-card 18/0, rate-price-form 9/0, signed-move 10/0, contract-draft 4/0, booked-stock 5/0, booked-stock-orders 12/0, owner-clicks-booked-stages 1/0, owner-clicks-deposit 1/0. Those after -billing ran before round 3, which changed a warning, a sentence and tests.
- Unit, all files before round 3: 3793 passed, 3 failed, all in `rental-customize-discovery`: its order books only when Reserved, so its expected binding now carries the stages; corrected, 58/0. After round 3 the 25 files that touch the change: 449/0.
- Typecheck, eslint, prettier, `regen-shared --check`, shard packing, `expected-red validate`, production build, `check:app-release`, `check:demo-release`: clean.

## Not verified
Full CI, and the times on GitHub's machines. Six architecture tests fail in this sandbox as before (3 container guards, 1 lock deadline, 2 leases).

## Owner may change
- The stage names and moves are fixed by the design, the lock on Approved too. "Change the contract" has its own right, as every action has: give it to whoever may Revise.
- Closing with time not billed or a deposit held is allowed, with a sentence; so is cancelling, after which nothing can be billed.
- **A long hire picked up early is not billed until the unit is back**, because its contract cannot be changed while it is out. That misses the owner's rule of a bill at least every 28 days. Owed as EARLY-OUT-1.
- Anybody who may write designs can choose the approver on this form, not only the owner: the record type is new, so no existing approval is weakened, and the design's own approver reads the choice.
- A limit on bookings set or changed after a price rule is live does not move the limit of its charges; the change says so ("keeps working in every stage until a price rule is drafted again").

## Decisions
- The three ways to cancel have their own names: one lifecycle cannot hold two actions of one name. Stock is offered only with a new booked type.
- The test "the rebuild refuses a design..." no longer refuses "the asker may decide": that is a choice now. It refuses an approver the form cannot name and an approval of another action instead.
- "A stage that would lock a record for good with no move out" is read as: no action leads on to a stage that can be edited, or to an end the owner marked Success or Blocked. Closed and Cancelled are such ends, so this form may lock them. A line table's own stages cannot be locked. Archiving is not an edit.
- Outside my files, kept small: `document-attachments.ts`, `surface-runtime.ts`, `customize-screen.ts`, `compiler/documents.ts`, `apply/document.ts` (`settleSignedTerms` is now `settleEditLimits`), `render.ts` (one sentence shared), `customer-signing-services.ts` (an empty permission list owes nothing), two controls of SIGNED-MOVE-1 re-pointed.

## Join notes
- BOOKING-EDGES-1: `guard-move.ts:663` there still calls `settleSignedTerms`; it is `settleEditLimits` now. Keep every reader floor and both refusals in `compiler.ts`.
- BILL-AT-CAP-1: "Ready to bill" presses this same Generate, so the limit holds there; show its sentence for each row. GREEN-TAG-1: refuse a stage that is both `editableIn` and `locked`; `settleEditLimits` is the one writer.
- A refusal now names the way back by its code, after `billingAnswer` (`EDITS_RECORD` in `billing-refusals.ts`): a new refusal that asks for an edit of the record adds its code there.

## Follow-ups
Owed: **STAGE-CORRECTION-1**: a step for corrections back into the booking stage (Returned to Contracted) makes the stages between lead back to booking, so charges stop there, also while the unit is out. A stage that Quote and Contracted both lead to is allowed; this form has none. **BILL-LINES-STAGE-1**: "Bill lines" gets a choice of stages (the language has it, `gate`). **GENERATE-POOL-1** (older): Generate holds one database connection and reads the quote on a second; several people pressing at one moment can wait for each other, and the pool waits without a limit. Lock a stage that is already live. After a new approval the page still lists documents made for an earlier version, which the customer cannot sign. Own words for the stages. A second record type that books units already in stock. Hold filled from the record's dates (P9). Adding a document to a live record type (P8). The confirmation of "Change the contract" does not itself say that approval and signature are asked again (the form and the approver's text do). A move that also moves another record does not say what is lost on that one (nor does the held money); the assistant's own confirmation carries neither warning. "Change the contract" and then "Cancel quote" with nothing due yet says nothing. Taking a booking limit away does not say that the charges stay limited.

## Test it yourself
1. As the owner: any location, More, Customize, "New record with a booked period". Choose the stages, who approves, two amounts, stock and the document. Preview, Save draft, Send for review, approve on Decisions, wait for Live.
2. Make a record, approve it, and look for Edit: there is none until you press Revise. Look for Generate charges on a Quote with a price rule: it says to approve and contract first.
3. Or watch it all (about six minutes each), after `export ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu PATH=/tmp/fakebin:$PATH`: `node --import tsx --test test/postgres/owner-clicks-contract.test.ts`
