# ROLLBACK-DRIFT-2 — after taking a change back, every company can go on

Status: IN PROGRESS (cure of the code review)
**Where this stands (27 December):** the lines' stored key, the names of record types and lines, their tests and controls are pushed. Open: the last gates, then CODE FINAL.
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

## Gates (sandbox, PostgreSQL 16 en_US.UTF-8, Node 22.22.2, 4 cores; final code)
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
- From the review, not ordered here: rights of a returning field are the new change's; `size_2` against "Size 2"; the cost of reading past designs.
- Catalog-priced lines (`pricedLines`) have no key: under another name they are refused, "Give the record type another name".
- **Two companies cannot add different choices to a list of the same name on a record type of the same name** (`ENUM_DOMAIN_NARROWING_REJECTED`), also without taking anything back: a choice live in one company refuses the other's next one. Older than this lane; loud; it stops only that change. Next in line.
- A change saved but never live, whose field another change then brought and took back, is found again without the sentence.
- Two link names without Latin letters share an ID; same target, so only the name differs.
- With a choice taken back, each storage check reads all past plans (1.3 s for 100, ROLLBACK-DRIFT-1).
- A signed-in owner cannot take a change back at all (ROLLBACK-DRIFT-1, "Found, not fixed").

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"ROLLBACK-DRIFT-2","base":"97765582f408c68ce4d78d578324bcfddc6890a2","head":"8483ffcf625812ffe9f7f03d791847cff31f2689","changedPaths":[".github/workflows/ci.yml","apps/api/src/staff-decisions.ts","docs/decisions/ADR-0011-compiled-module-storage-transitions.md","docs/execution/packets/ROLLBACK-DRIFT-1.md","docs/execution/packets/ROLLBACK-DRIFT-2.md","package.json","packages/customization/src/index.ts","packages/customization/src/label-key.ts","packages/customization/src/patch.ts","packages/customization/src/returning.ts","packages/postgres-provider/src/customization-service.ts","packages/postgres-provider/src/module-storage-materializer.ts","packages/postgres-provider/src/staff-field-preview.ts","packages/postgres-provider/src/staff-starter.ts","scripts/run-matrix.sh","test/evidence/BATCH-250C.expected-red.json","test/evidence/ROLLBACK-DRIFT-1.expected-red.json","test/evidence/ROLLBACK-DRIFT-2.expected-red.json","test/evidence/STORAGE-ON-1.expected-red.json","test/evidence/STORAGE-RETIRE-1.expected-red.json","test/evidence/STORAGE-RETIRE-2.expected-red.json","test/helpers/module-storage-retire-harness.ts","test/helpers/taken-back-world.ts","test/postgres/customize-after-roll-back.test.ts","test/postgres/customize-amount-taken-back.test.ts","test/postgres/customize-busy-table.test.ts","test/postgres/customize-choice-taken-back.test.ts","test/postgres/customize-stage-taken-back.test.ts","test/postgres/module-storage-after-roll-back.test.ts","test/postgres/module-storage-go-live-lock-wait.test.ts","test/postgres/module-storage-past-go-lives-cost.test.ts","test/postgres/module-storage-revise-after-refusal.test.ts","test/postgres/returned-amounts.test.ts","test/postgres/returned-unit-recorded.test.ts","test/unit/label-key.test.ts","test/unit/staff-activation-failure-text.test.ts"],"symbols":[]}
```
