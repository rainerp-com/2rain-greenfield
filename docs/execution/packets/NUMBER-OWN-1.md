# NUMBER-OWN-1 — Records an owner builds number themselves: J-0101, J-0102, each once

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51752988199
Branch `packet/NUMBER-OWN-1` from `origin/main` 28e63b0b0. Critical: identity of a record, two people at once, two companies. No migration, permission, grant, account or tax.

## Start (exists / missing / slice / follow-ups)
- **Exists:** `numbering` on a field (DOCUMENT-NUMBERS): the server gives the next number at create, under one lock per series, above the highest there is, archived records too.
- **Missing:** an owner could not ask for it; it counted all companies together; records already there stayed without.
- **Slice:** the Customize kind `declareNumbering` ("Number by itself"), a series per company, the number as the record's name, and a press "Give numbers" for the records from before.
- **Left out on purpose: a number at a named stage.** Moves also happen inside SQL: a customer's answer on a link (0127, 0203, 0264) and posting moves (0079, 0095, 0102, 0154). Those would skip the number.
- **Trades:** repair and fabrication (jobs), rental (agreements), service (visits), property (inspections). No trade's word is in the code.

## Claims
1. No two records of one series get one number, with twelve people at once, also where neither a unique key nor the company's row helps. White space around a typed number and small letters count: `A-0101 ` from a file blocks A-0101. The stored text is not changed.
2. Two companies never share a series, unless the field is unique over all of them; the press then still lists and numbers one company's records only.
3. A number is given once: the same press twice makes one record, an archived record's number is not given again, and a number that is there is never written over.
4. Every way a record is made numbers it once (list below).
5. "Give numbers": one yes, then only records without one, oldest first, a history line for each. What a stage locks is left out and counted: only the type's own Edit says so, by what its owner declared, and nothing here reads a meaning into a stage (Rule J); a fault keeps what was given. The last page says how many got a number in all, how many have none and why. A release that goes live meanwhile stops it and asks for a new yes. The right to edit is asked before anything is counted.
6. A first number at or below one that is there is refused with the next free one; with several companies without telling the number.
7. An older server refuses a release with such numbers instead of counting all companies as one.
8. An app without it keeps its bytes: the shipped app and two more designs have the same release digests as untouched main.

## The rulings D1 to D7, and where they are proved
- **D1** the press: `own-numbering`, `-guards`, `-ways`, `-clicks`; controls `no1-oldest-first`, `no1-left-out-in-silence`, `no1-right-to-press`, `no1-number-written-over`, `no1-fault-in-silence`; of round 4 `no1-press-does-one-part` (R1), `no1-sum-forgotten` (R2), `no1-number-not-shown` (R3), `no1-new-release-new-yes` (T1). **D2** an older record can get a higher number than a newer one: the approver and the page say so (`declare-numbering-customize`).
- **D3** every create ends in one writer, `assignDocumentNumbers`. On PostgreSQL: form (a template fills the same form), assistant, a button on another record, a move that presses it, a move that opens a record, a copy (a button from a type to itself), a repeated request (`-ways`); a file import before and after (`-edges`); an automation with nobody present (`-automation`). Not for these types, tested as refused: a customer's link takes no move that makes a record (`customer-decision-admission`); prepared drafts are invoices, numbered at issue (`declare-prepared-bills-customize`). Slips and lines are refused in words.
- **D4** the approver reads "bring old records in first"; the import page says its column is not taken. **D5** claim 6; controls `no1-start-below-highest`, `no1-other-company-told`.
- **D6, B1** next part; `own-numbering-large` (12,000 rows and 10,001 of another tenant first, then live); control `no1-many-records`.
- **D7** `own-numbering-typed`; control `no1-older-release-at-go-live`.

## What it changes in storage
A new field adds a column, its folded text and a unique key per company. A typed field that becomes the name adds its folded text and an index; otherwise nothing. The search key of the type is never built again: the number stands beside it, also after the numbering is taken off, and a search reads its own text. No limit on rows applies.

## Times (this sandbox)
| Company A, numbered + without; company B | 25,000 + 5,000; 20,000 | 50,000 + 5,000; 200,000 | 200,000 + 50,000; 20,000 |
|---|---|---|---|
| draft / yes / live | 9.9 / 91 / 1.4 s | 8.9 / 81 / 1.2 s | 5.6 / 48 / 0.8 s |
| a create before, and after | 110, 147 ms | 131, 147 ms | 67, 123 ms |
| what the list asks | 146 ms | 153 ms | 138 ms |
| one press | 4.2 s, 75 records | 3.8 s, 50 records | 4.8 s, 75 records |
| 20 people at once, all done | 3.1 s | 3.1 s | 2.8 s |

- **One part** (the reading and 25 records) with 150,000 numbered and 50,000 without: 1.5 s, under the 2 s the review set, so the reading stays as it is. It grows with the records WITHOUT a number. **The whole run, run on 25 December** (`WHOLE=1 MINE=150000 BLANK=50000 THEIRS=0`, each old record with its history line; one test file beside it most of the time): 49,989 numbers after the 26 of the two readings, 517 presses of one page that goes on by itself, 2,237 s (37 minutes); the middle press 4.3 s, the longest 5.3 s; one part 1.6 s, of it 0.8 s reading. No fault, nobody left out, and 200,030 records had 200,030 different numbers. Reading which old records come next takes 0.8 s with 200,000 numbered and 50,000 without, and 0.6 s with 1,000 numbered and 50,000 without.
- Plan: a sequential scan (parallel above some size), filter tenant, environment, company. Company B's rows are passed over by the filter and never leave the database: the price of no index.
- **A press is not 200 in 5 s.** The highest number is read once for 25 records, but each record is a whole governed save (rights, receipt, history, event), about 55 ms here. So a press ends within about 5 s and **its page goes on by itself after the one yes**, until none is left, a fault stops it or the person leaves. 12,000 old records take about eleven minutes here. Others who save a new record of the type wait 1.5 s at most. Faster would need a writer for many records at once: a named next step, not done.

## Controls (`test/evidence/NUMBER-OWN-1.expected-red.json`): 21, all red and restored here
Beside those above: claim 1 `no1-two-at-once`, `no1-white-space-counts`; 2 `no1-companies-apart`, `no1-press-stays-in-its-company`; 3 `no1-archived-number-again`; 7 `no1-older-server-refused`; the name `no1-customers-called-by-name`; own types only `declare-numbering-first-party-refused`. Three of SALES-PARITY follow the moved allocator, same mutations: `numbering-scan-reads-every-digit-count`, `numbering-exhaustion-refuses-by-name`, `numbering-scan-folds-like-the-business-key` (its expected sentence is the one main says today).

## Gates (Node 22.22.2, PostgreSQL 16)
- Own PostgreSQL files, subtests passed / failed, on round 4: `own-numbering` 8/0, `-guards` 6/0, `-ways` 9/0, `-clicks` 5/0 (Chromium), `-edges` 5/0, `-typed` 4/0, `-automation` 1/0, `-large` 3/0.
- Neighbours on PostgreSQL, tests passed, none failed: document-numbering 15, kept-records 6, unique-scope 1, docgen-raise 27, list-search-key 5, list-search-tenants 1, merge-records 15, record-import 1.
- Unit, compiler, agent, integration and architecture suites whole. Red there and then green alone or repaired: four compile-time files and the ledger file (busy machine), the staff field list and the page goldens (both know this packet now; the goldens differ by the four script lines only). part-pairs 849/0.
- **Red only in this sandbox:** `dependency-boundaries` 3 (no Docker), `repository-hygiene` 1 and `test-lock-observability` 2 (no Docker, runs as root). Typecheck, eslint, prettier, boundaries, app-release, `regen-shared --check`, `check-expected-red` (6,831 entries): clean. Language coverage passes its obligations and then needs CI's run ID.

## Company B (`company-rule-pins.json`)
Both texts were printed and compared. New are only the list `numberingOffers`, the drafter kind `declareNumbering` with its schema, and its name in the change set. The kind stands in `part-pairs-parts.ts`. In the real sign-in it is closed until its own review (`staff-review-kinds.ts`).

## Not verified
Full CI and browser specs. Staff sign-in with separate database logins. A real import page of an owner's type: no kind of change writes one on main, so the test adds it; AI-IMPORT-S1 must show the same note where it joins.

## Limits and decisions
- No table keeps the last number (a migration). Numbering taken off, the highest number typed over, numbering added again: that number can come again. The approver reads this. Two old records typed alike stay alike. "Give numbers" raises each record's revision by one.
- A record left out goes back alone, so its refusal is not in the log of refused actions, as with a file import (T4). A deadlock inside one save ends the press as a fault (T2); the log of a fault does not name the record (T3).
- What a person sees: a list of visits is not found by the old name of a job that has no number yet, only by the number (N6). The start stands above the highest of ALL companies. `J0150` and `J 0150` do not count, and the approver reads how many there are.
- The search-key rule (S3) holds for any field that had its own folded text and was outside the key: it stays outside and is still found. A change of that rare kind, drafted before this release and approved after it, must be drafted again.
- Numbering taken off puts the field on every import page of the type (S6). Page scripts gained four lines (`surface-client.ts`).
- Reader rung 210; main is at 218, so for a server of today the strict check of the numbering keys refuses. The integrator may renumber. Main has RUN-FASTER-1 since: pack the shards again at the join. `link-set-later` lists one more door that signs a person's yes: at the press, for the type's own Edit with nothing in it.

## Test it yourself
1. In a test company, Customize, add a record type Jobs with a Title, publish, and make two jobs.
2. "Number by itself", Jobs: letters J, first number 0101, old records get one, called by the number. Read the text, approve, publish.
3. Make a job: the form does not ask for a number, and its page is called J-0101.
4. On the list press "Give numbers to the 2 records without one": J-0102 to J-0103.
5. Take the numbering off: the numbers stay.

```record-claim
{"schemaVersion": "northstar.record-claim/v1", "packet": "NUMBER-OWN-1", "base": "28e63b0b0d555bd7920ac75118ccfedba4f8bd1a", "head": "eebd28c29e1307e0591415e4069bfbdba6a22994", "changedPaths": [".github/workflows/ci.yml", "apps/api/src/composition-root.ts", "apps/api/src/pilot-composition-root.ts", "apps/web/src/app-server.ts", "apps/web/src/booking-task.ts", "apps/web/src/component-registry.ts", "apps/web/src/give-numbers.ts", "apps/web/src/surface-client.ts", "apps/web/src/surface-composition.ts", "apps/web/src/surface-runtime.ts", "docs/execution/audits/AI-COVERAGE.md", "package.json", "packages/canonical-model/src/called-by-number.ts", "packages/canonical-model/src/document-posting-engines.ts", "packages/canonical-model/src/field-numbering.ts", "packages/canonical-model/src/reader-rungs.ts", "packages/canonical-model/src/schemas.ts", "packages/compiler/src/projections.ts", "packages/compiler/src/storage.ts", "packages/customization/src/apply.ts", "packages/customization/src/apply/approval.ts", "packages/customization/src/apply/declare-numbering.ts", "packages/customization/src/apply/editor.ts", "packages/customization/src/apply/shared.ts", "packages/customization/src/change-kinds/declare-numbering.ts", "packages/customization/src/change-kinds/descriptor.ts", "packages/customization/src/change-kinds/index.ts", "packages/customization/src/change-member.ts", "packages/customization/src/own-numbering.ts", "packages/customization/src/patch.ts", "packages/customization/src/render.ts", "packages/customization/src/targets.ts", "packages/postgres-provider/src/active-numbering.ts", "packages/postgres-provider/src/composed-application-runtime.ts", "packages/postgres-provider/src/customization-service.ts", "packages/postgres-provider/src/give-numbers.ts", "packages/postgres-provider/src/module-runtime-interpreter.ts", "packages/postgres-provider/src/record-labels.ts", "packages/postgres-provider/src/serving-gateways.ts", "packages/postgres-provider/src/staff-review-kinds.ts", "packages/runtime/src/semantic-operation-gateway.ts", "scripts/new-change-kind.mjs", "scripts/run-matrix.sh", "test/agent/build-eval-cases.ts", "test/agent/build-eval.ts", "test/architecture/repository-hygiene.test.ts", "test/evidence/NUMBER-OWN-1.expected-red.json", "test/evidence/SALES-PARITY.expected-red.json", "test/fixtures/company-rule-pins.json", "test/fixtures/g2/language-conformance/coverage-decisions.json", "test/fixtures/section-blocks-s1/golden-renders.json", "test/helpers/block-pairs.ts", "test/helpers/many-rows.ts", "test/helpers/own-numbering-fixture.ts", "test/helpers/part-pairs-parts.ts", "test/helpers/part-pairs.json", "test/helpers/reachability-producers.ts", "test/helpers/staff-kind-fields.json", "test/performance/own-number-next.ts", "test/postgres/kept-records.test.ts", "test/postgres/own-numbering-automation.test.ts", "test/postgres/own-numbering-clicks.test.ts", "test/postgres/own-numbering-edges.test.ts", "test/postgres/own-numbering-guards.test.ts", "test/postgres/own-numbering-large.test.ts", "test/postgres/own-numbering-typed.test.ts", "test/postgres/own-numbering-ways.test.ts", "test/postgres/own-numbering.test.ts", "test/unit/ai-builder-parity.test.ts", "test/unit/change-kind-descriptors.test.ts", "test/unit/customer-decision-admission.test.ts", "test/unit/customization-ai-draft-gates.test.ts", "test/unit/customization-upgrade.test.ts", "test/unit/declare-numbering-customize.test.ts", "test/unit/declare-prepared-bills-customize.test.ts", "test/unit/g16-linked-reads-s2.test.ts", "test/unit/learn-tour.test.ts", "test/unit/line-host.test.ts", "test/unit/link-set-later.test.ts", "test/unit/record-import-task.test.ts"], "symbols": [{"path": "packages/customization/src/apply/declare-numbering.ts", "name": "applyNumbering"}, {"path": "packages/postgres-provider/src/give-numbers.ts", "name": "createRecordNumberingGateway"}, {"path": "packages/canonical-model/src/called-by-number.ts", "name": "calledByNumber"}]}
```
