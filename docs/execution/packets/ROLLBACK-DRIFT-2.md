# ROLLBACK-DRIFT-2 — after taking a change back, every company can go on

Status: BUILT (code final at 48c0e17d9; two unit tests red, named under Gates; the join of 283 cures them and the one point of the short read)
**Where this stands (28 December):** finished; nothing is changed here any more. Difference to read: a9e264fe6..48c0e17d9.
CI tier: pull request
Base `packet/BATCH-281` 97765582f, a1bc7d4e4 merged. Critical: the storage checker (`module-storage-materializer.ts`), what an old value means. No migration, role, right, grant, page or block.
**Which blocks make this, and can a company build it itself?** None: it is the platform under Customize and its review text. Every test uses record types the code never names (Zorble, Quandle, the module fixture).

## Blocks that exist near this one
Customize, "Take back", the review text, Decisions, the staff worker's notice. None is added or widened.

## Slices
1. **a1bc7d4e4 brought in.** Its materializer merges by itself; every hunk is there and right beside STORAGE-DEADLOCK-1 and MAKE-STOCK-1. Lists and records: BATCH-281's side, then `regen-shared`. It brings no migration of its own; 0223 is on the base already. Shards 189 and 190 were taken: `pack-postgres-shards` moved two tags.
2. **Date and time field (D1).** Reproduced red for both companies. The check of its nine columns is known from every past plan (`everyPastPlan`). A link needed nothing; it is tested now.
3. **A choice or a stage taken back (N4).** Reproduced red. A past plan of a live list explains the choices it added; a widening keeps them, never narrows. A list that lost several choices and then its field is explained too. A choice no stored plan names, or a rule without a live choice, is still refused. The checker was enough.
   *A record that still holds it:* the page says "Unknown choice (...)" or "Unknown status" (that was there). The value stays, other fields can be saved, another choice can be picked, the one taken back cannot be saved again (`MODULE_ENUM_VALUE_INVALID`). In a stage taken back it can be edited but makes no move until the stage is added again; then it goes on.
4. **Old values.** The money case holds after other changes went live: a field, a line field, a whole record type. The rest, below.
5. **A busy table (N2)** was not cured here: it still counted as a failure and five passes gave the change up. It is waiting now (`CUSTOMIZE_ACTIVATION_DATABASE_BUSY`), never counted; the owner reads "Waiting for the database, tried again by itself" after the usual five passes. The approval's own end date still ends it.

6. **Lines (code review, points 1 and 2).** A type's first lines had the ID `<type>_lines` whatever their name. `addLineTable` has a stored `key` now, as `addRecordType` has: when `<type>_lines` was there under another name in this company, or stands on the database in another shape, the new lines get an ID of their own name (`labour`, else `labour_2`). It is chosen once, at the draft; replay and upgrade read it. The same lines return as they were typed. Without a key a change keeps its bytes and its ID.
   *Another part of the same change names those lines:* refused in words, "Make the change in two steps". A change saved before the other lines were live is refused at approval: "Make this change again".
   *Who made the ID from the type* asks the design now (`mainLinesOf`; the counted lines' own parent link in `item-flow.ts`): receipts, charges, progress, stock settlement, "order for this record".

## What an old value means when something returns
- Refused already: another currency, unit or plain number; a link to another record type (stored rule, "another label"); a date-time with another zone rule; a stored calculation on a type with records.
- A fresh identity already: another column type (text, number, date, date-time).
- **Silent, cured:** a name that shares its ID with another one ("A+" and "A-"; names without Latin letters), for a field, a choice, a stage, a record type and lines. Refused in a sentence at draft, approval and review (`returnedNameProblem`); lines get their own ID instead (6). A word of ours that we reworded is no other name.
- The same meaning returns, and the review says so in one sentence, naming it. Found once at the draft and stored beside the change as `returning`; no parser takes it from a caller. The very same change drafted again is the first stored one, byte for byte; it brings back all it adds because it was live itself.

## Decisions
- `returning` is stored beside the change, not in the design: a field in the design would need a new language version (STOP list).
- Every ambiguous database end of a storage step waits, not only a lock: the worker treats the same codes so everywhere else.
- `once-live-never-explains-a-live-rule` aims at another line, its claim kept: the old one can no longer change an outcome. Three was-live tests' cases are restated on a choice field, because what they used stops nobody now.

## Meeting points with WRITTEN-AT-APPLY-1
`customization-service.ts`: the draft (payload digest and the search for an earlier draft), `reviewChange`, the staff review (its digest check includes `returning`), `approve`, `#returnedAmounts`/`#returned`/`#returningOf`. `parseCustomizationPatch` leaves `returning` out, so its `stored-release-proof.ts` and `change-kinds.json` need nothing; a digest there must be taken of the stored bytes.

## Controls (`ROLLBACK-DRIFT-2.expected-red.json`)
leftover-choice-nobody-declared-refused, once-live-choices-only-of-a-live-list, returned-name-of-another-choice (kills the record type case too), returned-lines-of-another-name, returned-lines-asked-at-approval. SHARED-RECORD-TYPE-1 h1-line-table-position points at the new text. The seven of ROLLBACK-DRIFT-1 and the was-live ones of STORAGE-RETIRE-1 and -2 again. Each red for its declared reason and restored here.

## Gates of the cure of the code review (48c0e17d9; sandbox as below)
- **RED BECAUSE OF THIS CODE, not cured here (order of the last note). Both only lack an answer for the new `key` of `addLineTable`:**
  - `test/unit/staff-review-kinds.test.ts`, "every field of every kind that may ever open has an answer": add `key` to `addLineTable` in `test/helpers/staff-kind-fields.json`, as `addField` and `addRecordType` have it.
  - `test/unit/company-rule.test.ts`, "no word, form or choice changes for customer B": the assistant's schema has the key. In `test/fixtures/company-rule-pins.json`, `customerBWords`: schema `a1fde1d295ff3a37e7b9ff40cdafaaa0e09b139889e2106497f294f78a594fd4`, words `e19b9772ee1383588b68d5509a67a490a27aa7d36b0cf61b4b73c6ff4c66252e`. With both edits the two files were 30 of 30 here (not pushed).
- PostgreSQL, new: customize-lines-taken-back 1, -lines-other-fields 1, -lines-upgrade 1. Touched: returned-amounts 1 (with the text field on a built-in type).
- PostgreSQL, read by the change: field-id-choice-shared 3, label-key-catalog-type 1, staff-label-key-review 1, module-storage-after-roll-back 15, -revise-after-refusal 8, customize-amount-taken-back 1, -choice 1, -stage 1, customize-after-roll-back 1, staff-receipt-payable 1, staff-stored-charge 2, customization-label-upgrade 1; on 48c0e17d9 itself: part-for-record-pages 9. starter-install 1 and from-blank-purchase 1 failed once (page timeout, page crash) while the machine ran out of memory, and passed when run again.
- Unit 7340 of 7342 in seven parts (parts 1 and 2, and part 3 in part, before the last code commit, which touches only `ordered-for-read.ts`; `language-conformance-ledger` was killed for memory once, alone 24 of 24), walkthroughs 514, compile-perf 5, compiler 241 (1 skipped), integration 484 (2 skipped), architecture 485 of 491 (the six named below).
- Controls run red and restored: the two new ones, returned-name-of-another-choice, h1-line-table-position, batch-265-hours-come-back-as-money, ext-old-currency-returns, eleven of FIELD-ID-CHOICE-1. Its three that also need PostgreSQL were not run.
- Types, lint, prettier, `regen-shared --check`, `pack-postgres-shards --check`, `expected-red validate` (8407). Not run: `check:schema`, the browser click-throughs of apps/web.

## Gates of slices 1 to 5 (sandbox, PostgreSQL 16 en_US.UTF-8, Node 22.22.2, 4 cores)
- PostgreSQL, tests passed. New: customize-choice-taken-back 1, -stage-taken-back 1, -amount-taken-back 1, -busy-table 1. Touched: module-storage-after-roll-back 15, -revise-after-refusal 8, returned-amounts 1. Brought in: -go-live-lock-wait 3, customize-after-roll-back 1; -past-go-lives-cost 1 (on the slice 1 merge only).
- Read by the change: module-storage-failed-leftovers 5, -in-flight-guard 16, -undecided-review 7, -retired-generation 5, -lock-order 4, -retired-cost-first-party 1, field-id-choice-shared 3, label-key-catalog-type 1, staff-label-key-review 1, staff-storage-refusal 2, staff-settle-failed-go-live 1, starter-install 1, billing-binding-rollback 11, customization-live-approval-and-owner 3, -live-draft-and-purchase-order 2.
- Unit 7362 in seven parts, walkthroughs, compile-perf 5, compiler 241 (1 skipped), integration 484 (2 skipped). Walkthroughs 512 of 514: `logistics-discovery` met a 90 s limit while other suites ran; alone it is 90 of 90.
- tsc, eslint and prettier on touched files, `regen-shared --check`, `pack-postgres-shards --check`, `expected-red validate` (8405).
- **For the orchestrator, red only here:** `release-activation` 13 of 15 (`docker pause`). `module-storage-transition` 23 of 25 (at slice 3) and `check:schema`: this machine sorts equal entries another way, content compared and the same. Architecture 485 of 491; these need a real Docker or a user who is not root: "matrix pre-lock guard sweeps a planted stale PostgreSQL container", "... does not touch a concurrent lane container", "matrix refuses to start when a recent planted container remains after lock acquisition", "matrix lock and legacy-process waits fail busy at their bounded deadline", "the matrix refuses to run when it cannot record its lease", "the wrapper refuses when it cannot record its own lease".
- Not run: the browser click-throughs, agent and performance suites, staff-upgrade-settles; the owner's notice of slice 5 is tested by its words and by the service, not on the page.

## Test it yourself
`PATH=/tmp/fakebin:$PATH ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu node --import tsx --test <file>`:
- `test/postgres/module-storage-after-roll-back.test.ts` (2 min): every rule on two companies.
- `test/postgres/customize-lines-taken-back`, `-lines-other-fields`, `-lines-upgrade` (6 to 10 min each): lines after lines, two companies.
- `test/postgres/customize-choice-taken-back`, `-stage-taken-back`, `-amount-taken-back`, `-busy-table` (4 to 7 min each): through Customize, two companies.
By hand (without staff sign-in): add a choice, make it live, use it on a record, take the change back, add a text field: it goes live. Add lines "Parts", type one, take them back, add lines "Labour": they are empty; take them back, add "Parts" again: the line is there.

## Filed
- **Short read of 48c0e17d9, for the join:** lines whose own name ends in "lines" ("Order lines") are read as another type's in `item-flow.ts` `lineHostOf`; ask the parent link first. Loud.
- From the review, not ordered here: rights of a returning field are the new change's; `size_2` against "Size 2"; the cost of reading past designs.
- Catalog-priced lines (`pricedLines`) have no key: under another name they are refused, "Give the record type another name".
- **Two companies cannot add different choices to a list of the same name on a record type of the same name** (`ENUM_DOMAIN_NARROWING_REJECTED`), also without taking anything back: a choice live in one company refuses the other's next one. Older than this lane; loud; it stops only that change. Next in line.
- A change saved but never live, whose field another change then brought and took back, is found again without the sentence.
- Two link names without Latin letters share an ID; same target, so only the name differs.
- With a choice taken back, each storage check reads all past plans (1.3 s for 100, ROLLBACK-DRIFT-1).
- A signed-in owner cannot take a change back at all (ROLLBACK-DRIFT-1, "Found, not fixed").

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"ROLLBACK-DRIFT-2","base":"97765582f408c68ce4d78d578324bcfddc6890a2","head":"48c0e17d9c42ad8b2f26765e1c795c12406c6770","changedPaths":[".github/workflows/ci.yml","apps/api/src/staff-decisions.ts","apps/web/src/surface-runtime.ts","docs/decisions/ADR-0011-compiled-module-storage-transitions.md","docs/execution/packets/ROLLBACK-DRIFT-1.md","docs/execution/packets/ROLLBACK-DRIFT-2.md","package.json","packages/canonical-model/src/item-flow.ts","packages/canonical-model/src/main-lines.ts","packages/canonical-model/src/ordered-for.ts","packages/canonical-model/src/record-members.ts","packages/customization/src/apply/line-table.ts","packages/customization/src/apply/link.ts","packages/customization/src/apply/shared.ts","packages/customization/src/editable-charge.ts","packages/customization/src/index.ts","packages/customization/src/label-key.ts","packages/customization/src/linked-document-draft.ts","packages/customization/src/patch.ts","packages/customization/src/record-type-reuse.ts","packages/customization/src/returning.ts","packages/postgres-provider/src/customization-service.ts","packages/postgres-provider/src/label-key-choice.ts","packages/postgres-provider/src/module-storage-materializer.ts","packages/postgres-provider/src/ordered-for-read.ts","packages/postgres-provider/src/staff-charge-sources.ts","packages/postgres-provider/src/staff-field-preview.ts","packages/postgres-provider/src/staff-starter.ts","scripts/run-matrix.sh","test/evidence/BATCH-250C.expected-red.json","test/evidence/ROLLBACK-DRIFT-1.expected-red.json","test/evidence/ROLLBACK-DRIFT-2.expected-red.json","test/evidence/SHARED-RECORD-TYPE-1.expected-red.json","test/evidence/STORAGE-ON-1.expected-red.json","test/evidence/STORAGE-RETIRE-1.expected-red.json","test/evidence/STORAGE-RETIRE-2.expected-red.json","test/helpers/module-storage-retire-harness.ts","test/helpers/taken-back-world.ts","test/postgres/customize-after-roll-back.test.ts","test/postgres/customize-amount-taken-back.test.ts","test/postgres/customize-busy-table.test.ts","test/postgres/customize-choice-taken-back.test.ts","test/postgres/customize-lines-other-fields.test.ts","test/postgres/customize-lines-taken-back.test.ts","test/postgres/customize-lines-upgrade.test.ts","test/postgres/customize-stage-taken-back.test.ts","test/postgres/lot-expiry-paper.test.ts","test/postgres/module-storage-after-roll-back.test.ts","test/postgres/module-storage-go-live-lock-wait.test.ts","test/postgres/module-storage-past-go-lives-cost.test.ts","test/postgres/module-storage-revise-after-refusal.test.ts","test/postgres/returned-amounts.test.ts","test/postgres/returned-unit-recorded.test.ts","test/postgres/step-posting.test.ts","test/unit/customization.test.ts","test/unit/document-match-customize.test.ts","test/unit/label-key.test.ts","test/unit/staff-activation-failure-text.test.ts"],"symbols":[]}
```
