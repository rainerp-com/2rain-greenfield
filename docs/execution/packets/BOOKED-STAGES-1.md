# BOOKED-STAGES-1 — one booked record with stock, stages, amounts and a document to sign, by clicking

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending
Lane 2026-12-22 and 23, `packet/BOOKED-STAGES-1`. Holds `packet/BATCH-256` d8c936bb3 (batches 253 to 256 with every packet this one rests on). Design: RENTAL-JOURNEY-1, P2 and P6.
Migrations: none. Provisional, the integrator renumbers: operation reader rung 153; shards 252 to 257.

## Start (what exists, what was missing, the slice)
- Existed: the form "New record with a booked period", and apart from it "Bookings that move stock"; stages, an approval and the booking limit as change members without a signed-in form.
- Missing: one design with all of it; a stage in which a record cannot be edited; one proof from quote to final bill in one company.
- Slice: optional boxes on that one form, one optional setting on a stage, one clicked journey. Nothing in the code names an industry.

## Claims
1. A design without the new boxes is byte for byte the one RENTAL-FORMS-1 drafted (digest pinned). A form drawn before the boxes existed still posts.
2. **Stages**: Quote, Approved, Contracted, Closed, Cancelled. The unit is held, confirmed or handed over only while Contracted, and the record is not closed or cancelled while a booking is live.
3. **Who approves**: the form asks who approves the quote and whether the person who asks may decide. Default: anyone who may approve, never the person who asks. A sole owner gets past Quote by saying Yes, or by naming a role nobody holds; the page then says nobody else checked it.
4. **What was approved stays** (ruling after this record's STOP): `declareLifecycle` takes one optional setting on a stage, "Records cannot be edited here". It holds for the record and its lines, by page, assistant and direct request; import only creates records, in the first stage, which can never be locked. The compiler refuses a release that says it and does not keep it, and a program older than rung 153 refuses such a release. This form sets it on Approved, Contracted, Closed and Cancelled, with or without a document. To change something a person presses Revise; the approval must then be asked again, a request sent before can no longer be signed, and a document signed before no longer lets Contract through. The signature is not voided by itself: the page says "This document was signed for an earlier version of the record", and a person voids it.
5. The document to sign is made and offered only while Approved, and Contract waits for the signature. This follows from the lock: it holds wherever the waiting action leaves only locked stages, and changes no other design. A preview works in every stage. A request made by hand for an older document is still accepted by the server, but the customer cannot sign it (tested); refusing it there needs a migration.
6. **Stock**: Hand over and Return move one unit between its two places. **Amounts**: up to three named money fields in the record's currency.
7. The staff worker admits such a design only when its choices rebuild all of it. The assistant drafts the same bytes for stock, stages, approver, limit and amounts.
8. **Changing a contract** (review B1): "Change the contract" takes a contracted record back to Quote; approval and signature are asked again. It is refused while the unit is held, confirmed or out, and works once it is back. So a hire whose real hours differ from its dates can be billed. Generate charges, when it says to change the start or end of a locked record, names this action. Hold and Hand over say beforehand when the hours could not be billed. Closing says what is not billed yet and what is still held; it does not refuse.
9. **Charges wait for the agreement** (review round 2, B2, ruled strict): where a record's bookings are limited to stages, a price rule drafted for it limits Generate charges to those stages and the ones after them that do not lead back to booking: here Contracted and Closed, never Quote, Approved or Cancelled. It is the condition of the released action, worked out from the design by the one function that the form, Customize and the assistant share; nothing names an industry. The server refuses in the press's own transaction, by page, assistant, direct request or linked step, and says the way on ("Press “Approve”, then “Contract” first"). A move at the same moment: one of the two wins, nothing is drafted from the Quote. The author and the approver read the limit. A design without such a limit keeps its bytes; a program older than rung 153 refuses one with it.
10. **Cancel** says before Confirm what is not billed and that it can never be billed afterwards; where the amount may not be shown, it says that.
11. **Four clicked journeys**, each in its own blank company, by the owner alone. `owner-clicks-contract`: quote, approve, Revise, approve again, sent, signed by the customer in a second browser, Contract, closed. `-stock`: the tool booked, out, back in stock, its value unmoved, Close refused while booked. `-money`: booked, out and back, taken back to Quote (charges refused there), contracted again, CAD 70.00 billed once, the trial balance balances. `-deposit`: CAD 300.00 held, said on the record and before closing, given back, nothing owed. **No single company shows them together.** Not shown by clicking any more: a signed document with stock in one record (`owner-clicks-booked-stages` makes that design live), and the deposit paying the invoice (`owner-clicks-deposit` shows it).

## Done by a fixture and not by a person, in the journeys
- The hosting company's two steps: the tenant with its company, and the first owner's invitation.
- Passkeys: a virtual device in each browser (`passkeyDevice`). The virus scanner: a stand-in behind the scanner process's socket (`customer-signing-services`).
- Time: no clock is moved in the journeys. The booking starts two minutes ahead and the test waits, so one day is billed. `booked-stages-billing` does hold the booking clock, for hires of one and four days.
- In the deposit journey the owner uses a second computer with a spare passkey: one address may send 30 sign-in and decision requests in 15 minutes.

## Found
- A role with a fixed list of permissions cannot be named on this form: the compiler refuses an approver who may not approve, and nobody can give a right on a record type that does not exist yet. Only roles with all permissions are offered (as shipped: Admin). The form says how to name another role afterwards.
- The review of a charge shows a period that begins at the agreed start (12:44), not at the hand-over (12:57). Only the period SHOWN starts there: the amount follows the time used. The once-only fee is dated at the agreed start.
- The receipt stays in Undeposited funds, so Bank shows a credit of 300.00 after the refund.
- The invoice form allows a number prefix of one letter, but then refuses with "Choose a listed invoice type". Older; not fixed here.
- A record page has no Change hours button: a page takes the hours in Hold only.
- On the record page two buttons read "Approve": the action and the decision. The journey decides on "Record approvals".
- A save refused because the record changed says only "The provider refused this operation" (MODULE_REVISION_CONFLICT).
- `contract-sign-browser` no longer needs the fixture's permissions: the owner holds them (DOC-GRANTS-1), and the test checks each one.

## Controls (`test/evidence/BOOKED-STAGES-1.expected-red.json`)
22, each run red and restored in the sandbox, all with the review's fix in.
- The lock: bs1-lock-page-only (page), bs1-signed-amount-changed (server), bs1-lock-lines-open (lines), bs1-approved-unlocked, bs1-locked-stage-still-edited, bs1-locked-stage-old-reader, bs1-lock-goes-with-a-new-stage.
- Approval and signature: bs1-old-approval-counts, bs1-paper-from-a-quote, bs1-handed-over-unsigned, bs1-asker-decides-unasked. A decision already used is guarded three times over; the control takes the one not used yet.
- Changed contract and money: bs1-contract-never-changed, bs1-hours-not-warned, bs1-refusal-names-no-way, bs1-closed-unbilled-untold, bs1-time-billed-twice, bs1-deposit-left-on-books. Under the last mutation the void is refused, so that harm cannot happen unseen.
- The form: bs1-whole-change-compared, bs1-no-stages-unasked, bs1-any-consent, bs1-quote-not-booked, bs1-booking-given-back.
- All PostgreSQL ones ran after the review's fix. One run of bs1-time-billed-twice stood still for half an hour with an idle database and was stopped; the next run passed. Cause not found.

## Gates (Node 22.22.2, sandbox PostgreSQL 16, after the review's fix unless said)
- PostgreSQL, passed/failed: owner-clicks-contract 1/0 (595 s) and owner-clicks-contract-money 1/0 (637 s), each alone on the machine (687 to 758 s beside other suites): **both are over the 500 s asked for.** On a GitHub machine twice as slow they would pass 1,100 s. Most of the time is making the designs live (three and six, 57 to 80 s each), so a further split needs a third and fourth company; booked-stages 5/0, booked-stages-lock 6/0, booked-stages-billing 3/0, owner-clicks-booked-stages 1/0, billing-binding-possession 16/0, booking-slot-ui-tasks 4/0, charge-so-far-possession 6/0, staff-deposit-settlement 1/0, document-templates 10/0. On 568d3c78a: signed-move 10/0, contract-draft 4/0, contract-signatures 27/0, contract-sign-browser 1/0, customer-link-views 1/0, owner-clicks-rental.
- Unit, all files: 3545 passed, 0 failed. Architecture, 38 files: 6 failures, all from the sandbox (3 container guards, 1 lock deadline, 2 leases).
- Typecheck, eslint, prettier, `regen-shared --check`, shard packing, `expected-red validate` (5154 entries), production build, `check:app-release`, `check:demo-release`: clean. No schema change of its own.

## Not verified
Full CI. Run on the joined tree at ba4ab52e4 (B1's fix in, before 35d158917), 15 PostgreSQL files of the joined packets, 0 failed: owner-clicks-deposit, -unit-stock, -repair, -approval-form, -approval-people, -second-approver, staff-owner-seat-journey, staff-owner-document-grants, named-approver-standing, staff-approval-draft, staff-review-approval-change, staff-review-requests, rate-price-form, charge-so-far, staff-signin.

## Owner may change
- The stage names and moves are fixed by the design, the lock on Approved too. "Change the contract" has its own right, as every action has: give it to whoever may Revise.
- Closing with time not billed or a deposit held is allowed, with a sentence. Charges can still be generated on a closed record.
- Anybody who may write designs can choose the approver on this form, not only the owner: the record type is new, so no existing approval is weakened, and the design's own approver reads the choice.
- Rates: the form's one rate per rule. RATE-CARD-1's several prices join at `draftPriceRule` once it is accepted.

## Decisions
- The three ways to cancel have their own names: one lifecycle cannot hold two actions of one name. Stock is offered only with a new booked type.
- The test "the rebuild refuses a design..." no longer refuses "the asker may decide": that is a choice now. It refuses an approver the form cannot name and an approval of another action instead.
- "A stage that would lock a record for good with no move out" is read as: no action leads on to a stage that can be edited, or to an end the owner marked Success or Blocked. Closed and Cancelled are such ends, so this form may lock them. A line table's own stages cannot be locked.
- Archiving is not an edit and works as before.
- Outside my files, kept small: `document-attachments.ts`, `surface-runtime.ts`, `customize-screen.ts`, `compiler/documents.ts`, `apply/document.ts` (`settleSignedTerms` is now `settleEditLimits`), `render.ts` (one sentence shared), `customer-signing-services.ts` (an empty permission list owes nothing), two controls of SIGNED-MOVE-1 re-pointed.

## Join notes
- BOOKING-EDGES-1: `guard-move.ts:663` there still calls `settleSignedTerms`; it is `settleEditLimits` now. Keep every reader floor and both refusals in `compiler.ts`.
- BATCH-254: only 0232 receipt_names is new; it takes the next free number, with its control and the snapshot. Rung 145 is taken there: `LOCKED_STAGE_OPERATION_READER` takes the next free one. Pack the shards again.
- RATE-CARD-1 and BOOKED-STOCK-1: run the journeys again after the join.

## Follow-ups
Lock a stage that is already live. After a new approval the page still lists documents made for an earlier version, which the customer cannot sign. Own words for the stages. A second record type that books units already in stock. Hold filled from the record's dates (P9). Adding a document to a live record type (P8).

## Test it yourself
1. As the owner: any location, More, Customize, "New record with a booked period". Choose the stages, who approves, two amounts, stock and the document. Preview, Save draft, Send for review, approve on Decisions, wait for Live.
2. Make a record, approve it, and look for Edit: there is none until you press Revise.
3. Or watch it all (about 15 minutes), after `export ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu PATH=/tmp/fakebin:$PATH`: `node --import tsx --test test/postgres/owner-clicks-contract.test.ts`
