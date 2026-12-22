# RENTAL-JOURNEY-1: quote to payment, clicked by an owner from a blank company

Design only, 2026-12-21. Read by `git show` / `git grep`; nothing was installed or run, so every "works" below cites somebody's test.
Short names: **251L** = `packet/BATCH-251L`, **RF** = `packet/RENTAL-FORMS-1`, **US** = `packet/UNIT-STOCK-2`, **OR** = `packet/OWNER-REPAIR-1`, **DH** = `packet/DEPOSIT-HOLD-1`. A file:line without a branch is on 251L.
"Rental" is only the example. The product change is generic: *a record with stages, a signed document, a booking and a price*.

## 1. What exists today

| Step | Block and branch | Clicked on the signed-in staff pages? | Still missing |
|---|---|---|---|
| Unit that is also stock | "Bookings that move stock", US `stocked-booking-draft.ts` | Yes, `owner-clicks-unit-stock` | Its booking record has no customer, currency, period or stages |
| Quote | "New record with a booked period", RF `booked-record-draft.ts:185` | Yes, `owner-clicks-rental` | It has **no stages at all**; its unit is not stock. Two designs for one record: today an owner gets one or the other |
| Price | "Price rule for ...", price form on the record, RF | Yes | The price cannot be printed on a document (P7) |
| Approval by a colleague | `requireApproval` (main); "Ask for approval" button, OR | Yes in OR, but there the owner approves and the colleague asks | A box for it on this record type (P2) |
| Contract PDF | Template engine and "Generate PDF" (`component-registry.ts:6282`) | **No.** The template form is only on the demo Customize screen | P1, P3 |
| E-signature | Slot, consent, invitation, passkey signing, sealed receipt: migrations 0130 and 0138, `contact-identity.ts`, `contact-http.ts`. Slot form: `customize-screen.ts:2237` | **No.** The form is on the demo screen only. The customer's Sign page has never been driven by a browser: X14-SIGN-4A1 lists it under "Owed" and its database test supplies the passkey result | P1, P3, P5 |
| Contract only after signing | Nothing. `completion` allows only `none` (`schemas.ts:3619`), `guardMove` allows only `linkedIn` (`guard-move.ts:31`), and the compiler refuses any rule that names a signature slot (`documents.ts:649`) | No | P4 |
| Booking at contract, never at quote | `limitBookingStates`, enforced in SQL (0141, `release` 0196) | **No** staff form | P2 |
| Deposit held | "Hold it for a ...", DH | Staff forms are tested; no clicked owner journey (DH follow-up) | Only the click proof |
| Hand over, return, stock moves | US; RF without stock | Yes, both | The merge of the two designs (P2) |
| Bill the time plus a fee | Two price rules, Generate charges, RF | Yes, CAD 45 + 25 = 70 | Nothing |
| Deposit released or applied, payment | DH release and void; receipt and apply (RF); refund (main) | Payment yes, DH part no | Only the click proof |

**Three findings the records do not state.**
1. **On an installed company nobody, the owner included, appears to hold the permissions for documents or signing.** The database checks `northstar.documents:permission.*`, `northstar.contacts:permission.issue/enroll` and one `customer_disclose_*` per printed field (0048:85, 0116:123, 0130:245). The owner seat gets only the permissions the design itself declares (0192, `staff_owner_seat_sync`), and these platform ones are not among them. No migration or program on any of the nine branches grants them; only test fixtures do. The role form refuses them as unknown too (`staff-role-selection.ts`, `selection.unknown`). `docs/operations/staff-signin.md` tells the operator to "scope those role grants" but gives no way to do it.
2. **Template, slot, sign link, approval, guard and booking limit should add no storage on their own.** (By reading; only the approval was measured, by APPROVAL-FORM-1.) Staff review refuses such a change unless it is a staff role (`customization-service.ts:4607`; SQL `staff_release_terms`, 0217). Inside a change set that also creates a record type they pass that check.
3. **Every go-live ends every open signing invitation** (SIGN-SLOT-CUSTOMIZE claim 7). All designs must be live before the signature is requested.

## 2. Options

**A. One design makes the record, its stages and its contract, in one change set.** Up to 100 members are allowed (`patch.ts:883`); this needs about 20.
- Cost: `draftBookedRecord` grows optional parts, and the worker's rebuild check must read them back.
- Could break: saved RF drafts, unless a design without the new boxes stays byte-equal.
- Goes wrong when: the owner already has the record type and wants to add signing later. Not covered; see P8.

**B. A separate "Contract to sign" design on a live record type.**
- Cost: the gate in finding 2 must admit a change set without storage. The SQL sees only the word `changeSet`, so it would have to inspect every member.
- Could break: the one check that limits what reaches an approver without prepared storage. APPROVAL-ADMIT-1 is ruling on that same gate now.
- Goes wrong when: the member list is too loose and a change that should have storage slips through as one that has none.

**C. Let the customer's signature itself move the record to Contracted** (`completion: move`, planned as X14 part 4b).
- Cost: a second program that moves a record's state, inside the signing transaction.
- Could break: guards and approvals, because a customer decision moves the record in SQL and runs no guard (`guard-move.ts`, note A10).
- Goes wrong when: the unit was taken between quote and signature. The contract exists and nobody at the company looked.

## 3. Decision

**Option A, plus a guard: a person presses Contract, and the press is refused until a valid signature exists.**
- A avoids touching the Critical review gate, needs one approval instead of several, and leaves no moment where an order can be contracted unsigned because the second design is not live yet.
- A guard rather than C keeps one program that moves states, and it reuses the existing move-guard (X3). It widens `guardMove`; it adds no change kind.
- Stages: `Quote -> Approved -> Contracted -> Closed`, plus `Cancelled` and `Approved -> Quote` ("Revise"). *Approve* needs an approval. *Contract* needs the signature. Hold, Confirm and Change hours work only in `Contracted`, with `release: true`, so an order with a live booking cannot be closed or cancelled.
- The record's own terms can be edited only in `Quote`. Otherwise a signed order could be changed afterwards.
- One Customer link names both the payer and the signer. There is no separate contact type in the shipped app (`entity.party` only), so the link is marked `recipientScope: 'tenantShared'`, as the signing fixtures do.
- A signature counts once it is stored and not voided. It does not wait for the seal, which another process adds; a missing seal is already shown on the page.
- No paper upload is offered as a way past the guard.
- The consent words have no default. The owner types them.

**OWNER (not decided here)**
- **O1, permissions.** Who may generate a contract, invite a customer to sign, void a signature, and show the printed fields to the customer?
  (a) the owner seat gets them automatically, nobody else; (b) as (a), and the role form also lists them so the owner can give them to a colleague; (c) the hosting company grants them by hand.
  *Recommended: (a) now, (b) as a later slice.* The owner seat was already ruled to hold everything the design declares. (c) needs a tool that does not exist.
- **O2, a deposit kept for damage.** Whether kept money is income, and whether tax applies, is a tax and ledger question. *Recommended: this journey only applies the deposit to an invoice or gives it back; keeping it outside an invoice stays impossible.*
- **O3, signing key.** The program that seals receipts (`receipt-sealer.ts`) is not in the `staff services` list. Who holds its root key, the business or the hosting company? *Recommended: the hosting company runs it as its own account, and the business gets the root key ID in writing.*

## 4. BUILD BRIEF

**Base.** The parts sit on branches that do not contain each other. First the orchestrator joins 251L, STORAGE-ON-1, GO-LIVE-WAIT-1, OR, RF, US and DH into one base, called **J** here. A trial merge (`git merge-tree`) of six of the pairs shows mostly list files (`package.json`, `ci.yml`, producers, `run-matrix.sh`). Product files that conflict by content: `customization/src/index.ts`, `serving-gateways.ts` and `semantic-operation-gateway.ts` (RF with US), and `change-title.ts` (RF with 251L). US and 251L both use migration 0222: renumber one.
P1, P4 and P5 do not need J and can start from 251L today.

### Smallest useful slice: P1 to P5, then the journey P6

**P1 · DOC-GRANTS-1** (small; Critical: permissions; waits for O1)
- One migration replaces `north_star_internal.staff_owner_seat_sync` (0192). It adds, **to role_key `staff-owner` only**: `documents` view, download, upload and void-signature on `resource.attachments`; `document_attach_<type>` for each active record type; and, only when the live design has a customer link, `contacts` issue and enroll plus `customer_disclose_*` for exactly the fields those links disclose and the company name. Take the list from `releasePolicyBindings` (`serving-gateways.ts:1054`) and pin the two together with a PostgreSQL test, as 0192 does for engine grants.
- Table grants, EXECUTE grants, other roles: none. Keep it add-only: a revoked row stays revoked.
- Red controls: drop the `staff-owner` filter -> "a colleague with a role gets no document permission" goes red. Disclose every field instead of the listed ones -> "a field no link prints stays undisclosed" goes red.

**P2 · BOOKED-STAGES-1** (medium; needs J)
- Files: `packages/customization/src/booked-record-draft.ts` (`BookedRecordChoice`, `draftBookedRecord`, `matchesBookedRecord`, `bookedRecordSentences`); `packages/postgres-provider/src/staff-design-draft.ts`; `apps/web/src/staff-design-screen.ts`; `bookedRecordForm` in `component-registry.ts`; `test/unit/booked-record-draft.test.ts`.
- New optional choices: `stock` (the item, home and out links and the `draftSlotStock` members US already drafts; share its helper, do not copy it), `stages` (`declareLifecycle`, `requireApproval` on Approve, `limitBookingStates` with `release`), `amounts` (up to three named money fields, such as agreed price, fee, deposit), `contract` (calls P3).
- `matchesBookedRecord` finds its parts by position today (last member is the slot, at most two types). Rewrite it to find them by kind, still rebuild the whole change and compare all of it.
- Migration, permission, grant: none. The Approve right is the one `requireApproval` always creates.
- Red controls: leave out `limitBookingStates` -> "Hold on a Quote is refused" goes red. Compare only the member kinds -> "a changed stage list is not admitted" goes red. Emit an empty `stages` part -> "a design without boxes is byte-equal to RF" goes red.

**P3 · CONTRACT-DRAFT-1** (medium; can be written beside P2)
- New file `packages/customization/src/contract-draft.ts`, two pure functions. Their shape is fixed here so P2 can call them:
  `contractMembers(definition, entityId, choice, consentRevision): SingleCustomizationPatch[]` and `contractChoice(members): ContractChoice | null`.
- Choice: document title, printed text, which fields to print, consent title and words, slot name. Members, in order: `addDocumentTemplateRevision` (kind `contract`), then slot and sign link from the existing `draftSignatureSlot`, then `guardMove` with `signed` (P4) on Contract. Use fixed IDs derived from the type and names: `templatePatchFromForm` imports `randomUUID`, and a random ID cannot be rebuilt.
- P2 passes the *applied* definition and the revision from `nextConsentRevision` (`customization-service.ts:2037`); if that is unreadable, draft nothing and say so.
- New file `apps/web/src/staff-contract-fields.ts` holds the form fragment, so P2 only inserts it.
- First task: one compiler test that a record type, template, slot, link and guard compile in **one** change set. If that is refused, stop and report; option A rests on it.
- The assistant already drafts the template, the slot and `guardMove`. Add parity rows, no exception.
- Red controls: drop the consent-words comparison -> "other consent words are not admitted" goes red. Leave the guard out -> "a contract design always guards Contract" goes red.

**P4 · SIGNED-MOVE-1** (medium to large; Critical: migration and release reading; can start now)
- `guard-move.ts`: a second requirement, `{ kind: 'signed', field }`. `formula-validation-bindings.ts:1042-1180`: accept a signature slot as evidence for a move guard only. `formula-validation-projection.ts`: carry its kind. `documents.ts:649` `slotReferenced`: allow that one use and refuse every other as today. `module-runtime-interpreter.ts:7848`: call the new function for that kind. `render.ts`: the reviewer's sentence. Expect a new reader rung, so an older program refuses the release instead of skipping the guard.
- Migration: a new function `north_star_internal.transition_guard_signature(entity, scope, record, field) returns boolean`. TRUE only when the obligation of this tenant, company, record and slot is `complete`, its signed outcome is at the current pointer and not voided, and the PDF was made from the record's **current revision**. It locks the obligation row, so a void cannot slip in beside the move; the move already holds the record row, which is the order signing uses. EXECUTE to `north_star_module_runtime` only, revoked from PUBLIC. It returns yes or no, never a name.
- Edit lock: generalise `lockDecidedRecord` (`apply/document.ts:410`) so that adding a signature slot also limits the record's edits to its first state. Existing chains with a slot change; pre-tenant that is a re-baseline (ADR-0066).
- Words: "Contract waits for the customer's signature on this version." The Signatures section says "record changed since" after *any* move, so after Contract it would mislead: say it only when the terms changed (`surface-runtime.ts`, `renderSignaturesSection`).
- Red controls: ignore `voids` -> "a voided signature does not count" goes red. Skip the revision check -> "signed, then revised" goes red. Drop the company condition -> "another company's signature" goes red. Drop the edit lock -> "terms change after Contract" goes red.

**P5 · SIGN-HOSTED-PROOF-1** (medium; tests only; can start now)
- Files: `test/helpers/staff-deployed-processes.ts` (its mode type allows only `erp` and `identity`), a new `test/helpers/customer-signer.ts`, `test/helpers/staff-browser-fixture.ts` (options only), a new `test/postgres/contract-sign-browser.test.ts`.
- Start `contact`, `scanner` and the sealer as a deployment does, with a stand-in for the virus scanner socket. Then drive the customer in a separate browser with their own virtual passkey: enroll, open the invitation, read, type the name, sign. Afterwards check the downloaded receipt with `scripts/verify-signature-receipt.mjs`.
- Until P1 lands the fixture gives the permissions itself and records that as a named debt.
- Red controls: skip the ceremony check in the identity service -> "signing with no passkey answer is refused" goes red. Send the signing request beside the browser -> the one-for-one request log goes red.

**P6 · RENTAL-JOURNEY-1, the clicked proof** (last; needs P1 to P5)
- Files: `test/postgres/owner-clicks-contract.test.ts` and `test/helpers/owner-clicks-contract.ts`, both new. No product code. Three people: owner, colleague (own address, as in OR), customer.
1. Clicked designs, all live **before** anything is signed: supply and priced receipt; the booked record with stock, stages, amounts and contract; daily rule and fee rule; customer receipt; deposit hold; refund; the colleague's role with "Approve" on the order.
2. Books, chart, then stock accounts last, because each go-live switches them off (STOCK-BOOKS-CARRY-1). Receive one unit into stock.
3. Quote for two days, starting far enough ahead to leave time to sign. Amounts 45.00, 25.00, 300.00. Publish both prices **while still in Quote**: the price form saves on the order itself, so later it would meet the edit lock and make the PDF out of date.
4. Press Hold on the quote: not offered. The owner asks for approval, the colleague approves, the owner presses Approve.
5. Press Contract: refused, no signature. Generate PDF, enroll the customer, request the signature; the customer signs in their own browser. Press Contract: done.
6. Receipt of 300.00 issued and held for the order; the order says 300.00 is held. Hold the unit, Confirm. Close is refused while it is booked.
7. When the start time comes: Hand over, stock shows the unit at its out place. Return: it is back, and the stock value has not changed.
8. Generate charges: 45.00 + 25.00 = 70.00; a second press adds nothing. Issue the invoice.
9. Release and void the hold. Apply 50.00 of it to the invoice, refund 250.00, take a second receipt of 20.00 and apply it. The invoice is settled, the held account is zero, the order closes.
10. Pages first, database second: trial balance, one signed outcome on the version that was printed, one booking, stock movements that net to zero.
- Red controls: remove the guard member from the design -> step 5 goes red. Remove the booking limit -> step 4. Leave the hold open -> step 9.

**Who can work at once**

| Lane | From | Files shared with another lane |
|---|---|---|
| P1 | 251L | none (its migration number) |
| P4 | 251L | none (its migration number, the reader rung) |
| P5 | 251L | none (test helpers) |
| P3 | J | none: new files only; calls P4's `signed` by the shape above |
| P2 | J | calls P3's two functions; the only lane in `booked-record-draft.ts` and `component-registry.ts` |
| P6 | after all | new test files only |

Every lane also touches the shared list files (`package.json`, producers, controls list, and the schema snapshot for P1 and P4). `scripts/regen-shared.mjs` settles those at the join.

### Later slices, each its own packet
- **P7 · PRICE-ON-DOCUMENT-1** (first of these). The contract prints amounts the owner *typed*, while billing uses the *published* price, and nothing compares them. Add a template block that prints the published prices of the record's rules (`document-template-schema.ts`, `document-template-sources.ts`, `document-pdf.ts`, `rate-prices.ts`). Until then the form must say so.
- **P8 · SIGN-LATER-1.** Add a contract to a record type that is already live (option B), after APPROVAL-ADMIT-1 has ruled.
- **P9 · HOLD-FROM-RECORD-1.** Hold asks for start and end again and accepts other dates than the contract. Fill them from the record and refuse times outside it; give `booking.startInPast` a sentence (`booking-slot.ts:1300-1320`, `plain-refusals.ts`).
- **P10 · ROLE-DOCUMENTS-1.** O1 (b): list these permissions in the role form, given by name only.
- Not repeated here: finding records in lists (SHARED-LISTS-1), carrying stock accounts over (STOCK-BOOKS-CARRY-1), one-step release and void (DH follow-up), a late hand-over time (RF gap).

## 5. Not settled by reading
1. Whether a record type, its template, slot, link and guard compile together in one change set (P3's first task).
2. Finding 1 rests on searches of the nine branches. P1 should first show it red: an installed owner opens an order and is refused documents.
3. Whether the colleague can finish the approval from "Record approvals" although lists that show customers answer "Access denied" (OR gap 1). If not, P6 waits for SHARED-LISTS-1.
4. Whether Generate PDF works on the staff ERP with the real scanner process; no staff test found does it.
5. How the PDF's stored source names the record revision when a template also prints lines; P4 must read `document_source_allowed` (0060) before writing the check.
6. The length of P6. RF took 418 s and OR 567 s with fewer designs; this one also waits for a real start time.
