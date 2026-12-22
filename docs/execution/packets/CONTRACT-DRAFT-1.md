# CONTRACT-DRAFT-1 — a document the customer signs, drafted with the record type it belongs to

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending
Lane 2026-12-22, `packet/CONTRACT-DRAFT-1`, with `packet/BATCH-253` 3fe4ec9f6, `claude/older-controls-254` a970f63e3 and `packet/SIGNED-MOVE-1` 9a8c86da4 (accepted) merged. Design: RENTAL-JOURNEY-1, P3. No permission, role, grant or change kind of its own.
Migration: `0232_receipt_names_chosen_fields` (reserved: 0238; the loader refuses a gap, so it follows SIGNED-MOVE-1's 0231 here). The integrator renames it; one control names it (`contract-receipt-names-record`). It replaces `signature_sign_body` whole; a later migration that restates it must keep the `signature_title_disclosed` check.

**BOOKED-STAGES-1 carries this code and must merge this tip.** `ContractChoice` has two new required members, so its old tests do not compile without it. `claude/wip-BOOKED-STAGES-1-contract` holds the merge of round 1 only; it needs this tip too, and its `test/unit/booked-record-draft.test.ts:598` pins the sentence "can be edited only in the first stage", which is now "Once ... is done, ... can no longer be edited" (nothing was pushed there in this round).

## What it does
- `packages/customization/src/contract-draft.ts` drafts four ordinary members (template, signature slot, sign link, guard) with the record type, in one change set. `apps/web/src/staff-contract-fields.ts` is the form fragment. Any record type with stages and a customer link can use them.

## Claims
1. The same choices give the same bytes; `contractChoice` reads them back.
2. The customer is shown only the fields the owner chose, on the PDF, through the link and in the signed receipt. The document's number is one of the printed fields, or there is none. The receipt names the record by its title only when the link shows that field, by its ID otherwise. What it names besides is told to the author and the approver: the company, the kind of record, the customer as staff wrote them, the name typed, and who voided a signature and why.
3. What the customer signs as is the owner's words; the form has no default. The author's sentences and the approver's text name them.
4. An amount in the record's own currency is refused unless the currency is printed too. One in a fixed currency prints as `Security deposit (USD): 300`. A time kept without a zone is refused.
5. The guard on the named action is always part of the design.
6. A document that a customer link shows may print a date-time (`date-time-field.ts`). This holds for every customer link (update, decide, sign), not only signing; only signing is tested. Each field still needs its own disclose permission; DOC-GRANTS-1 gives it to the owner seat at go-live, for exactly these fields.
7. The assistant drafts the four parts with the same bytes, apart from the template's two IDs, which it makes at random.

## Review round 1 (REVISE), each red first
- B1: true. The first text field was shown unasked. Fixed as claim 2. "No number" needed `identityFieldId: null` in the template schema; the compiler admits it on a contract only, and the PDF then has no top line and no number in its file name.
- B2: true. Fixed as claim 3. `render.ts` now names "signs as" for every signature slot, which closes the older gap.
- Author's sentences: they now say the document leaves the company through an outside link, for up to 8 hours, with the company's name, and that a person sends it.
- N1 fixed (claim 4). N3: a test pins the approver's text over a whole change set. N5: two names that share an ID get a true sentence. N6: a title or text the PDF cannot print is refused at the draft. N4 and N9: claims 6 and 7 corrected.
- Consent words on the gate that runs: `matchesContract` has no runtime caller; the gate is BOOKED-STAGES-1's `matchesBookedRecord`. It reads the words from the change itself, so well-formed other words are another valid design, not a forgery. What protects them is the approver's bound text (control in `SIGN-SLOT-CUSTOMIZE-S1`, "The signer accepts"). The gate does refuse a consent under another ID or words the form cannot write: control `bs1-any-consent`, on the wip branch.

## Review round 2 (REVISE)
- B1: true, red first on PostgreSQL: the receipt a customer downloads held the record's Name although nobody chose it. Fixed as claim 2 by the migration. It holds for every sign link, older ones too. Receipts already stored are not touched, and voiding one still copies its own words.
- Receipt told: the same sentence in the author's text and in the approver's text of every new signature slot (N1).
- A printed field name the PDF font cannot show is refused when the design is saved, in every template form and the assistant, table columns included (N2).
- "Can be edited only in the first stage" is gone. The author now reads that editing ends once the waiting action is done, unless a later action leads back; the approver reads SIGNED-MOVE-1's own sentence with the stages.
- N4: control `contract-number-only-optional-there` added. N3 and N5 are listed below.
- Join note: DOC-GRANTS-1 carries the "Access change" lines for customer links. No second version is written here. The "Staff can" lines in `render.ts` are older than this packet and are left alone; DOC-GRANTS-1 rewords them, so take its side there and keep the receipt sentence.

## Decisions
- The number must be one of the printed fields, so the printed list is all the customer reads. It is then printed twice, as before.
- N5: an older program cannot read a release with a contract without a number, and refuses it whole. No reader rung was taken; mind it before a rollback.
- A type with several record pages gets its title on the receipt only if every one of those titles is shown to the customer.
- The approver's text changed for every template and signature slot (two phrases). A review requested before this code and not yet approved may have to be asked again.
- Letter paper, page numbers and the 8-hour link are fixed. `action` is a choice; BOOKED-STAGES-1 always passes its own.

## Not built (listed)
- N7: an empty optional amount stops the PDF with a general error, and a choice field may print its option ID. Older template behaviour.
- N8: on an installed company nobody holds the view, download and disclose permissions until DOC-GRANTS-1 (P1). The PostgreSQL test gives them by SQL.
- N3: a chosen number that is empty or longer than 100 characters stops the PDF with a general error.
- The approver's line "Prints on LETTER using ... CAD" names the template's format currency, also when amounts use the record's own.
- The assistant cannot add "(USD)" to a printed name. The customer's name cannot be printed. Printed text is at most 500 characters. Amounts are not compared with published prices (P7).

## Controls
`test/evidence/CONTRACT-DRAFT-1.expected-red.json` (10), all red and restored here: contract-any-consent-words (helper only), contract-without-guard (now with real messages), contract-bare-amount, contract-zoneless-time, contract-unchosen-field-shown, contract-signs-as-assumed, contract-signs-as-untold, contract-signs-as-unapproved, contract-leaves-untold, contract-fixed-amount-bare.
SIGNED-MOVE-1's two re-pointed controls (`sign-slot-issuer-authority`, `sign-slot-wrong-signer`) now name 0227; validated, not run.

## Gates
Node 22.22.2, sandbox PostgreSQL 16, 2026-12-22, after the fixes:
- typecheck, eslint and prettier on touched files, `regen-shared --check`, `expected-red validate`: clean.
- Unit: `contract-draft` 16 of 16; 23 neighbour files 585 of 585.
- PostgreSQL: `contract-draft` 3 of 3 (no number, name not on the PDF, `Security deposit (USD): 300`, signs, Agree works), `signed-move` 9 of 9, `document-templates` 10 of 10 after `pnpm build` (one part of it needs the built app).
- `repository-hygiene`, `expected-red-live-target`, `document-pdf`, `reader-rung-registry`: 35 of 36. The red one ("matrix lock and legacy-process waits") needs a real Docker; the first round saw it red on BATCH-252 alone too.
- On the wip branch: typecheck clean; `booked-record-draft` 22 of 22; PostgreSQL `booked-stages` 5 of 5 and `owner-clicks-booked-stages` 1 of 1 (the owner clicks the number and "signs as"); controls `bs1-any-consent` and `bs1-whole-change-compared` red and restored.
- Not run: full CI, the schema snapshot after 0223 became 0227. The passkey answer is supplied, not performed.

## Test it yourself
1. `node --import tsx --test test/unit/contract-draft.test.ts` (half a minute): the refusals, the sentences, the approver's text, the form.
2. `PATH=/tmp/fakebin:$PATH ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu node --import tsx --test test/postgres/contract-draft.test.ts` (about 4 minutes): the customer reads only the chosen fields and signs; Agree works only then.
3. By clicking, once BOOKED-STAGES-1 is joined: Customize, "New record with a booked period", "Document to sign". Leave the number or "signs as" unchosen and read the sentence. Sending the PDF waits for DOC-GRANTS-1.
