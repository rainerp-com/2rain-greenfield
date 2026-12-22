# BOOKED-STAGES-1 — one booked record with stock, stages, amounts and a document to sign, by clicking

Status: STOP (nothing that exists can lock a record while it is Approved; an approved 1,450 can still be edited to 1,000)
CI tier: pending
Merging SIGNED-MOVE-1 renamed its migration to 0227 in two of its controls (`SIGN-SLOT-CUSTOMIZE-S2`, `-S3`); those two were not run here.
Lane 2026-12-22, `packet/BOOKED-STAGES-1` from `packet/BATCH-252`, merged again at 0cf8313d3, with CONTRACT-DRAFT-1 93d886456 and SIGNED-MOVE-1 5749ead77 merged. Design: RENTAL-JOURNEY-1, P2. No migration, permission kind, role, grant or change kind of its own (0227 is SIGNED-MOVE-1's, provisional). Test shards 196 and 197 are provisional.

## STOP: the lock while Approved (ruling of 2026-12-22 18:20Z)
- The hole is real. Compiled, this design lets a record be edited in Quote and Approved when it has a document to sign, and in every stage when it has none. After an edit the approval is not asked for again; only the signature must be on the new version.
- No existing change member writes "cannot be edited while Approved". Looked at: `guardMove` signed (locks from the state its own move reaches, so Contracted); a customer decision link and a line table (both lock to the first stage, but add a customer link or a table nobody asked for); `addValidation` (cannot read the stage on an edit); `limitBookingStates` (bookings only); `requireApproval` with `changes` while Approved (compiles, but it allows the edit after a decision, and adds a right "Approve changes").
- Missing: one optional setting on a stage of `declareLifecycle`, "records cannot be edited here". The stored rule (`anyPredicate` over stages), the compiler, the runtime check, the page and the approver's sentence (`editLimitChanges`) exist; `settleSignedTerms` must join both reasons. By reading: no migration, no new right.
- Also missing: a move that voids a signature. Revise raises the revision, so an approval given before no longer counts, an open request can no longer be signed and a signed document no longer lets Contract through; but the signature is not marked void. A person voids it.
- The preview now says the truth: edits while Approved do not ask for the approval again.

## Start (what exists, what was missing, the slice)
- Existed: the form "New record with a booked period" (`booked-record-draft.ts`), and apart from it "Bookings that move stock" (`stocked-booking-draft.ts`). An owner got one or the other.
- Existed as change members without a signed-in form for a booked record: stages, an approval on a move, the limit on where a booking may be held.
- Missing: one design with all of it, and a rebuild that finds its parts by what they are, not by place.
- Slice: four optional boxes on that one form. Any owner-built record can use them; nothing in the code names an industry.

## Claims
1. A design without the new boxes is byte for byte the one RENTAL-FORMS-1 drafted (digest pinned in the unit test). A form drawn before the boxes existed still posts.
2. **Stages**: Quote, Approved, Contracted, Closed, Cancelled. Approve needs another person's approval. The unit is held, confirmed or moved only while Contracted, and the record cannot be closed or cancelled while a booking is live.
3. **Stock**: the booked type gets its item and two place links, and Hand over and Return move one unit. The members come from the helper that "Bookings that move stock" uses, now shared.
4. **Amounts**: up to three named money fields in the record's own currency.
5. **Document to sign**: CONTRACT-DRAFT-1's members and form; Contract waits for the signature. The consent revision is the server's; if it cannot be read, nothing is drafted and the page says so.
6. The staff worker admits such a design only when its choices rebuild all of it.
7. The assistant drafts the same bytes for stock, stages, limit and amounts (unit); CONTRACT-DRAFT-1 measures the contract's four parts.

## Controls (`test/evidence/BOOKED-STAGES-1.expected-red.json`; 4/4 red and restored in the sandbox)
`bs1-quote-not-booked`, `bs1-booking-given-back`, `bs1-whole-change-compared`, `bs1-no-stages-unasked`.
RENTAL-FORMS-1's manifest changed because its lines moved or my tests also catch the mutation: `rf1-built-in-type-booked`, `rf1-unbuilt-booked-record-admitted` (new text, same mutation), `rf1-existing-invoice-change-admitted` (two more kills). These three and `rf1-unbuilt-change-admitted` were run: red, restored.

## Gates (Node 22.22.2, sandbox PostgreSQL 16)
- Typecheck, eslint and prettier on touched files, `regen-shared --check`, `expected-red validate` (4973 entries): clean.
- PostgreSQL, 0 failed: `booked-stages` 1 test with 4 steps (new), `owner-clicks-booked-stages` 1/1 (new, 187 s, with the document to sign), `owner-clicks-rental` 1/1, `owner-clicks-unit-stock` 1/1, `unit-stock-publish` 1/1.
- Unit and architecture, 11 files, 126 tests: 124 passed. One failure was SIGNED-MOVE-1's two stale controls; its fix is merged and the file is now 13/13. The other is the matrix-lock case, which needs a real `docker ps`; it fails the same way on CONTRACT-DRAFT-1's branch.
- After the PostgreSQL runs only tests, evidence, the CI list and records changed. The PostgreSQL tests of CONTRACT-DRAFT-1 and SIGNED-MOVE-1 were not rerun here.

## Not verified
- Full CI. A signature moving a record made by THIS form from Approved to Contracted: SIGNED-MOVE-1 and CONTRACT-DRAFT-1 test the guard on their own records; the clicked proof is P6. Here the contract design is clicked, approved and live, and its record is a Quote.
- Whether an owner may print and send the document: DOC-GRANTS-1 (P1).

## Owner may change
- No ruling O1 to O3 is used here. The stage names and moves are fixed by the design.
- With a document to sign the fields lock at Contracted, not after Quote as this record said before. Without one they never lock. See STOP.
- Approve always needs somebody other than the person who asks, so an owner with no colleague cannot get past Quote if they ask themselves.

## Decisions
- The three ways to cancel have their own names (Cancel quote, Cancel approved, Cancel contract): one lifecycle cannot hold two actions of one name.
- Stock is offered only with a new booked type, because required links are made with the type; a type that already moves stock is refused in words.
- Outside my files, kept small: `staff-drafting.ts` and `pilot-composition-root.ts` pass the existing consent-revision read to the form.

## Follow-ups
Own words for the stages. A second record type that books units already in stock. A named approver on this form. Hold filled from the record's dates (P9). Lock the fields after approval without a document.

## Test it yourself
1. Signed in as the owner: any location, More, Customize, "New record with a booked period". Name the record and what is booked; choose the stages, stock, two amounts and the document; write the consent words. Preview, Save draft, Send for review, approve on Decisions, wait for Live.
2. Make one of the new records: it is a Quote, no Hold is offered, and Approve asks for an approval.
3. Or watch it (3 minutes each), after `export ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu PATH=/tmp/fakebin:$PATH`:
   `node --import tsx --test test/postgres/owner-clicks-booked-stages.test.ts` (the clicks), `node --import tsx --test test/postgres/booked-stages.test.ts` (the whole life of one record).
