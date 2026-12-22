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
`test/evidence/CONTRACT-DRAFT-1.expected-red.json` (15), all run red and restored in this round.
- New: contract-receipt-names-record (PostgreSQL), contract-receipt-unapproved, contract-receipt-untold, contract-unprintable-label, contract-number-only-optional-there.
- Older: contract-any-consent-words (helper only), contract-without-guard, contract-bare-amount, contract-zoneless-time, contract-unchosen-field-shown, contract-signs-as-assumed, contract-signs-as-untold, contract-signs-as-unapproved, contract-leaves-untold, contract-fixed-amount-bare.
- SIGNED-MOVE-1's own controls name its 0231 and were not run here.

## Gates
Node 22.22.2, sandbox PostgreSQL 16, 2026-12-22, on the joined tree (later commits hold the record, one ledger file, a shard number, one registry line and a test list; what they touch was run again). No workflow dispatched.
- PostgreSQL, passed/failed: contract-draft 4/0 (the unmutated run of its control), signed-move 10/0, contract-signatures 27/0, signature-slot-consent-floor 12/0, signature-slot-rollback 1/0, document-templates 10/0, customer-link-views 1/0, contract-sign-browser 1/0 (a customer signs in Chromium and the downloaded receipt verifies).
- Unit, all 285 files in parallel parts: no failure left. 15 first failures in 3 files, and 4 in `dev-environment`, came from the lane's own shell (time-zone data path not set, the database stand-in on the path) or the shard below; those four files pass 53/0 with the right settings.
- Architecture, 404 tests: 6 fail, the sandbox-only ones SIGNED-MOVE-1 also lists (3 container guard, 1 lock deadline, 2 lease). 4 more were real and are fixed, their files green: the form's controls were not registered as part of the component registry (one line in `surface-runtime-seam.ts`, as `files-fields.ts` has), and the join listed one unit test twice.
- `expected-red validate`: 5108 entries. Typecheck, eslint, prettier, `regen-shared --check`: clean.
- Found on the way and fixed: round 1's contract without a number is a new shape in the document language, and the coverage ledger had no decision for it (`decisions/CONTRACT-DRAFT-1.json`). The database test did not fit CI shard 9; it is in 203 at 240 s (provisional).
- Snapshots on a C.UTF-8 cluster: `db/schema.snapshot.json` has the one new and one changed function; the replay snapshot does not change.
- Not verified: full CI; a real passkey in `contract-draft` (supplied); the peak database size.

## Test it yourself
1. `node --import tsx --test test/unit/contract-draft.test.ts` (half a minute): the refusals, the sentences, the approver's text, the form.
2. `PATH=/tmp/fakebin:$PATH ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu node --import tsx --test test/postgres/contract-draft.test.ts` (about 4 minutes): the customer reads only the chosen fields and signs; Agree works only then.
3. By clicking, once BOOKED-STAGES-1 is joined: Customize, "New record with a booked period", "Document to sign". Leave the number or "signs as" unchosen and read the sentence. Sending the PDF waits for DOC-GRANTS-1.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"CONTRACT-DRAFT-1","base":"3fe4ec9f67bd691e4c1b9cc4082b1868d4e404ed","head":"e30a8b9340804490db400a32f6a7b3a39e50734a","changedPaths":[".github/workflows/ci.yml","apps/web/src/customize-screen.ts","apps/web/src/staff-contract-fields.ts","db/migrations/0231_signed_move_guard.sql","db/migrations/0232_receipt_names_chosen_fields.sql","db/schema.snapshot.json","docs/execution/packets/CONTRACT-DRAFT-1.md","docs/execution/packets/SIGNED-MOVE-1.md","package.json","packages/canonical-model/src/date-time-field.ts","packages/canonical-model/src/document-posting-engines.ts","packages/canonical-model/src/document-template-schema.ts","packages/canonical-model/src/documents.ts","packages/canonical-model/src/formula-validation-bindings.ts","packages/canonical-model/src/formula-validation-projection.ts","packages/canonical-model/src/reader-rungs.ts","packages/compiler/src/document-templates.ts","packages/compiler/src/documents.ts","packages/customization/src/ai-draft-kinds.ts","packages/customization/src/ai-draft.ts","packages/customization/src/apply/document.ts","packages/customization/src/apply/lifecycle.ts","packages/customization/src/authoring-rules.ts","packages/customization/src/change-member.ts","packages/customization/src/contract-draft.ts","packages/customization/src/document-template-draft.ts","packages/customization/src/guard-move.ts","packages/customization/src/index.ts","packages/customization/src/patch.ts","packages/customization/src/render.ts","packages/customization/src/signature-slot-draft.ts","packages/customization/src/signed-terms.ts","packages/customization/src/upgrade-replay.ts","packages/dev-tooling/src/surface-runtime-seam.ts","packages/postgres-provider/src/document-attachments.ts","packages/postgres-provider/src/document-template-sources.ts","packages/postgres-provider/src/module-runtime-interpreter.ts","scripts/run-matrix.sh","test/architecture/expected-red-live-target.test.ts","test/architecture/repository-hygiene.test.ts","test/architecture/surface-grammar-conformance.test.ts","test/evidence/CONTRACT-DRAFT-1.expected-red.json","test/evidence/G15-PRICE-DATES.expected-red.json","test/evidence/LINKED-STEP-S2.expected-red.json","test/evidence/ONBOARDING-IMPORT-1-s1.expected-red.json","test/evidence/REPORTS-1-s1.expected-red.json","test/evidence/SIGN-SLOT-CUSTOMIZE-S2.expected-red.json","test/evidence/SIGN-SLOT-CUSTOMIZE-S3.expected-red.json","test/evidence/SIGNED-MOVE-1.expected-red.json","test/evidence/STORAGE-DEADLOCK-1.expected-red.json","test/evidence/UI-CUSTOM-1-s1.expected-red.json","test/evidence/UI-GAPS-1.expected-red.json","test/fixtures/g2/language-conformance/decisions/CONTRACT-DRAFT-1.json","test/helpers/reachability-producers.ts","test/helpers/signed-record.ts","test/postgres/contract-draft.test.ts","test/postgres/customer-price-form.test.ts","test/postgres/document-templates.test.ts","test/postgres/price-lists.test.ts","test/postgres/rate-price-form.test.ts","test/postgres/record-import.test.ts","test/postgres/signed-move.test.ts","test/postgres/tasks-refused.test.ts","test/unit/ai-builder-parity.test.ts","test/unit/contract-draft.test.ts","test/unit/signature-slot-form.test.ts","test/unit/signed-move.test.ts"],"symbols":[]}
```
