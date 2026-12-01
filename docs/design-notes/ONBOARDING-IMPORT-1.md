# ONBOARDING-IMPORT-1 · Bring existing records and opening positions into a company

Lane L · X37 · misses audit A3 · first-tenant blocker. Baseline `f980c37c2`. Authority, isolation and all three opening-money paths are Critical.
An office worker should be able to trace a figure on the old books to a CSV row, the record it created and, where applicable, the stock movement or journal entry.
Plan §12.2 calls for mapping, dry run, row diagnostics, durable execution, retry, artifacts and reconciliation (`docs/greenfield-north-star-erp-platform-plan.md:3268`).

**Rule 17.** A company-scoped job turns a bounded table of external values into reviewed invocations of any released operation that declares how its records can be imported.
A fabricator imports customers and grades of steel, a rental shop imports suppliers and rental assets, and a distributor imports items and unpaid bills. All three use the same component, mapper and runner.
First-party packages and tenant packages supply the target, fields, relations and operations as definitions. The runner never names a module, record type, field or engine (rules 16–20).
V1 takes CSV, one target declaration and one working company per job. A job commits all its rows or none. One upload can supply several jobs when the target requires a separate posting transaction per document.
Master data needs the active release, company access and declared operation grants. Books, a chart and an account map become prerequisites only for operations that use them.

## What the job takes

- Choose the company and a released import declaration. Bind the target type, create or explicit update operation, allowed input IDs, relation key queries and any declared document actions at compile time. A target needs an executable writer.
- A create allocates a stable record UUID per job row. An update resolves an existing key, pins its record ID and expected revision and applies only the mapped patch. A duplicate create never changes into an update.
- Pin tenant, environment, company, actor, release root and activation fence. Company comes from the authorized workspace. Reject a file column that tries to set system scope, identity, permissions, assigned numbers or computed values.
- Preserve the family's ownership. A shared master uses its tenant-shared write permission and key scope, even when launched from one company. Show “shared across companies” before confirmation. An owned record gets the job's company through the normal system operand. See `docs/decisions/ADR-0015-legal-entity-business-dimension.md:35`.
- Upload immutable bytes to a scoped job artifact and hash the original bytes with SHA-256. Reuse the bounded, scanned upload and digest pattern at `packages/postgres-provider/src/document-attachments.ts:584`. A filename or digest alone grants no read access.
- V1 limits per upload are 1 MiB, 200 data records, 64 columns and 16 KiB per decoded cell. Enforce limits during streaming, including quoted newlines. Apply the target's smaller limits too. Reject an oversized file before any business write.
- Decode strict UTF-8 with an optional leading BOM, comma delimiter, one header, LF or CRLF, double quotes around fields and doubled embedded quotes. Reject malformed quotes, blank or duplicate headers, and wrong column counts with a record and column position.
- Suggest an exact canonical ID match, then an unambiguous released label. Show the choice. The clerk binds every other column explicitly or marks it ignored. Store column ordinal → canonical field, relation or operand ID, including ignored columns. Hash that mapping together with its parser version.
- Keep text literal, including leading zeroes and apostrophes. Parse exact base-ten strings with a dot, without grouping or exponents. Empty means omitted, subject to the writer's required/default rules. In an update it leaves the field alone.
- Money uses the declared currency and its pinned exponent. Convert by decimal digits to whole minor units, check bounds and refuse an unrepresentable amount. CAD 12.34 is 1,234 cents. CAD 12.345 refuses. Keep quantity and unit-value scale as declared. No binary float, FX or rounding on input.
- Civil dates use valid YYYY-MM-DD in the working company's calendar. Keep the day as a day. For an instant or a declared date-time use the writer's typed input and calendar/zone resolution, including its DST refusals and saved date-time object.
- REPORTS-1 emits quoted fields, doubles quotes, protects spreadsheet-like text, and ends rows with CRLF. Its export has a trust receipt and digest. Apply those protections when exporting row findings. On input, apostrophes are data. See `packages/runtime/src/declared-report.ts:137`, `packages/runtime/src/declared-report.ts:200`, `packages/postgres-provider/src/module-runtime-interpreter.ts:587`.

This CSV targets a tenant-declared Customer whose Code is unique within the company and ignores case.

```csv
Customer Code,Trading Name
C-001,"Apex, West"
c-001,Apex Service
C-003,North Works
```

In the example release, map “Customer Code” to `acme.sales:field.customer_code` and “Trading Name” to `acme.sales:field.customer_name`. Row numbers start at 1 after the header.

The dry-run table shows rows 1 and 3 as OK. Its second result reads `2 | Customer Code | acme.sales:field.customer_code | MODULE_UNIQUE_VIOLATION`. The failed job creates zero customers. Changing row 2 to C-002 gives a new file digest.

## One writer, two transaction outcomes

The gateway checks the invocation, current boundary permission and pinned operation, then the target operation's permission, company and required reads before dispatch. Stored-company updates reauthorize against the locked record.
See `packages/runtime/src/semantic-operation-gateway.ts:853`, `packages/runtime/src/semantic-operation-gateway.ts:1090` and `packages/runtime/src/semantic-operation-gateway.ts:1112`.

The press parses the input and runs the trust mutation, assigns numbers, derives values, evaluates rules and write invariants, then performs the actual mutation. Update excludes create-only fields, including a declared document currency.
The interpreter starts each write at `packages/postgres-provider/src/module-runtime-interpreter.ts:826`, assigns numbers at line 928 and runs the write invariants at line 1019.
Validation preserves the rule and its field anchors at line 2003. The writable set is enforced at line 8143 and the unique index maps to its field at line 9062. See also `packages/compiler/src/projections.ts:2916`.

The released input contract lists writable fields and relations. There is no general list-of-operation-inputs contract on this baseline. Open-item Apply has its own bounded list. Keep the public job operand a scalar job/review identity and invoke each ordinary operation with its own input.
See `packages/runtime/src/semantic-operation-gateway.ts:181`, `packages/postgres-provider/src/open-item-capability-executor.ts:80` and the OP-LIST-INPUT dependency at `docs/execution/packets/ACCOUNTING-1.md:50`.

1. **Freeze the inputs.** Persist the artifact hash, mapping, target, options, exact source row range, ordered row/step IDs and stable request keys. Edits fork a job revision and invalidate the old review. Rehash on every execution.
2. **Dry run.** Open one top-level READ COMMITTED transaction per job. Invoke the real gateways with the actor's issued view. Business reads, preparation, mutations, number allocation, accepted trust evidence and outbox writes use one client and see earlier successful rows. Pin the active release and current policy epoch through the write. Live authorization still runs on every child call.
3. Place a savepoint per row after mandatory posting locks. Keep successful rows visible, roll back each refused row, then continue. After the rows, run any shared Issue or Post on a complete document. Force deferred checks with `SET CONSTRAINTS ALL IMMEDIATE` at the same final boundary in both modes. When any input row refuses, mark the document Post blocked. The ledger checks balance at transaction end (`db/migrations/0071_ledger_journal_core.sql:216`).
4. Roll back the entire rehearsal, including successful records, counters and events. Persist only the protected attempt, denial evidence and row diagnostics. Outbox delivery reads committed rows. Admit operations only when every effect can join this transaction or be published through that outbox.
5. For each refusal, preserve the writer's typed code, safe text, operation and field/relation anchors. Validation returns its first rule and field anchors, and uniqueness identifies the field from the rejecting index. Display document-wide errors on the group and its rows. For a missing required value show the canonical field even when there was no source column. If a period or authority refusal has no field, label the operation or whole job. An unrun row is “not evaluated”.
   Preserve the public gateway code and the owning writer's named reason. For example, the open-item executor uses `SEMANTIC_OPERATION_INPUT_INVALID` with a reason such as `openItem.approvalRequired`. Extend the shared typed result where needed. Expose only registered reasons and authorized anchors, never raw SQL text (`packages/postgres-provider/src/open-item-capability-executor.ts:107`, `packages/runtime/src/semantic-operation-gateway.ts:2463`).
6. **Commit the reviewed job atomically.** Require zero refusals and a fresh human decision. Rerun the same procedure, including all checks. Under lock compare the reviewed inputs, resolved IDs/revisions and material result (dates, currencies, quantities, values, accounts and totals). Commit only the reviewed result.
7. A lock, permission, release, calendar, reference or account map can change between the two requests. Return its current refusal or a proposed `import.reviewChanged` for a changed successful result. Show zero saved and require another dry run and decision. Allocated numbers are provisional until commit.
8. A failure on row 57 rolls back rows 1–56 as well. A durable attempt records the row, code and zero committed. The retry checkpoint is the job, starting at row 1. Corrected bytes or mapping need fresh review. For an uncertain COMMIT response, recover the receipt before scheduling another attempt.

Today the trust service opens its own transaction. Placing a loop around the current public gateway would commit the inner calls. Introduce a server-owned transaction context shared by interactive and job execution, including capability preparation, read-back and trust.
See `packages/postgres-provider/src/trust/postgres-trust-service.ts:172` and `packages/postgres-provider/src/request-context.ts:172`. The server owns the final COMMIT or ROLLBACK. A CSV field, API flag or child executor cannot change it. A separate validator would miss database uniqueness, deferred triggers and lock-dependent decisions.

Persist a scoped job revision with exactly one committed receipt, enforced by a unique key. Claim an attempt with a fence in a short scheduling transaction. In the business transaction verify the fence and store the receipt, row→invocation links and final status with the effects.
Concurrent workers reuse stable keys for (job, revision, row, step). A losing final fence rolls back everything. A retried request reauthorizes before reading the stored result. It never allocates a new record, number or entry. Trust already binds a child key to principal and input digest (`packages/postgres-provider/src/trust/postgres-trust-service.ts:199`).
Use one automatic whole-job retry after a deadlock or serialization failure within a proposed 30-second monotonic budget per attempt. A timeout names the last evaluated row and leaves the attempt incomplete. Release all business locks before persisting a failed attempt. On worker loss, a successor checks the committed receipt before reclaiming.
Reuploading is a new job and still faces the target's own natural keys. For carry-ins require a durable unique source key within tenant, environment, company, source system and target type. Store its row digest and resulting IDs. A reused legacy key with different terms needs a correction through its owner.

## Keys, people and the screen

Resolve a link by its bound target and declared unique business key. Use the Semantic Query permission, field visibility and active-row eligibility for the working company, then re-read and lock the chosen identity through the writer. Pin its revision. Scope a parent-unique key with its resolved parent.
Use the unique field's collation and typed equality. The existing resolve reader distinguishes identifier and advisory hits, and currently accepts text columns. Add exact whole-number resolution for a declared integer key. Never choose the first name match. See `packages/canonical-model/src/unique-scope.ts:47` and `packages/postgres-provider/src/module-runtime-interpreter.ts:6770`.
Unknown, archived, unreadable and foreign keys give the same public `MODULE_RELATION_TARGET_NOT_FOUND` on the input relation, echoing only the submitted key. Use the same status and body for a foreign key as for a missing one. A shared target must pass its declared shared read.
Load customers, suppliers, items, units and locations before files that reference them. Within one atomic job a row may refer to an earlier successful row by its declared key. References across jobs require the target job to have committed. A forward reference, cycle or failed parent leaves the referring row unresolved. Sort dependencies before upload or correct the source.

Every job endpoint, artifact and findings query enforces tenant, environment, company and current permissions. Require a declared import permission for this target plus each ordinary create, update, issue or post permission and required reads. Bind the executing principal, channel and approving human. Require current target authority for both the delegated execution and the approval. A revoked grant also withholds stored findings and links.
A dry run that exercises a confirmation-class child asks the human to authorize a rehearsal. Give it a separate, short-lived grant usable only inside the rollback-only execution. Commit requires a second recorded decision over the company, release, file, mapping, row count and reviewed effects.
The trusted host derives exact per-operation child grants from that decision, bound to mode, attempt, operation, input and transaction. Keep issuer privileges separate. Today's open-item executor attests on a separate approval pool before consuming its grant. Fence rehearsal attestations to that attempt so rollback can never leave a spendable commit grant (`packages/postgres-provider/src/open-item-capability-executor.ts:492`).
The AI may prepare and present the job. Its host obtains the person's decision. A workflow hands off to the same human Task and resumes from the receipt. The unattended dispatch keeps its existing refusal. See `packages/operations-agent/src/session.ts:2228` and `packages/postgres-provider/src/workflow-gateway.ts:289`.
Use a parent job receipt and a trust invocation per actual child operation. Each committed CSV row links to its create/update receipt and any shared document Post receipt. A job-only audit could not answer which invoice or stock line changed. Keep row values in the access-controlled artifact, outside general audit messages.

Declare one registered import component in a compiled Task. The same component serves any List action or setup step that names the declaration (`apps/web/src/component-registry.ts:429`).

1. **File** shows the company, target, create/update mode and upload limits.
2. **Map** shows columns, sample values, canonical field choices, reference keys and ignored columns.
3. **Dry run** shows record number, submitted key, field, code and outcome. On a narrow screen each row expands to show its fields. Link a refusal to its mapping.
4. **Confirm import** shows count, disposition and currency-separated totals, including journal legs for money. The receipt links to authorized records and the reconciliation result. Closing the Task never submits it.

## Opening positions belong to their writers

**Open AR and AP.** First land lane P's posting member and X35's first-party conversion.
On `origin/packet/G12-S4-POSTING-MEMBER` at `45f25fe3d`, G12 adds the account map in 0086, payables in 0087 and issue review in 0089. These numbers are branch-local. Main's 0086 is a stored-computation probe. See P's `db/migrations/0086_open_item_taxed_posting.sql:2` and `db/migrations/0089_open_item_issue_review.sql:3`.

The core binds direction, counterparty, currency, dates, states and numbering from released roles. Core Issue freezes the amount, starts applied at zero and allocates a per-company, per-type number at issue. Keep the source invoice or supplier bill number as a separate declared legacy key. Currency is create-only (billing rulings 14–15).
See `packages/canonical-model/src/open-item.ts:22`, `packages/postgres-provider/src/open-item-capability-executor.ts:1040`, `db/migrations/0076_open_items.sql:173` and the supplied-line issue fence at `db/migrations/0082_open_item_supplied_lines.sql:1`.
An ordinary ledger-bound Issue on main and on P refuses a pre-start date. P also rejects manual/opening lines on controlled accounts. A CSV flag cannot override either check. See `db/migrations/0083_ledger_open_item_post.sql:275`, P's `db/migrations/0087_open_item_payable_posting.sql:56` and P's `db/migrations/0087_open_item_payable_posting.sql:145`.

Use X36 S2's governed subledger cutover operation on the declared open-item type for both a clerk and an import. The authorized draft/issue sequence must preserve the normal issue-number and currency rules. It accepts original civil document and due dates, legacy key and the **outstanding** amount at cutover. Its typed source evidence distinguishes historical gross from brought-forward debt.
For the receivable declaration, the clerk can use this separate file after the customers exist:

```csv
Legacy invoice,Customer Code,Document date,Due date,Currency,Original gross,Open amount
INV-71,C-001,2026-10-09,2026-11-08,CAD,150.00,120.00
INV-82,C-003,2026-10-14,2026-11-13,CAD,80.00,80.00
```

INV-71 with 30.00 already paid carries in 120.00. Preserve that distinction on the review and aging. Replaying historical sales, tax, bills or payments would count them a second time.
Require a date strictly before the company's books start, positive remaining amount, eligible counterparty, create-only currency, live opening rule, active chart and resolvable control and opening_balance roles. An absent required declaration blocks admission of the target (`import.targetUnavailable`, proposed). A missing start is `ledger.booksNotStarted`. A missing map row gives `ledger.companyUnavailable`. Unresolved or ambiguous roles give `ledger.unmappedRole` or `ledger.ambiguousRole`.
Route only attested carry-ins through the owner's §8 opening rule dated at books start. The owner verifies the still-open amount and posts the controlled leg with subledger provenance, posted position and disposition in the same transaction. Preserve ordinary Issue's pre-start refusal and manual Post's `ledger.controlRoleRefused`. No setup or held disposition counts as a successful opening.

With books starting 2026-11-01, two October invoices owing 120.00 and 80.00 produce Dr A/R 200.00 and Cr opening_balance 200.00 across two entries. An October bill owing 70.00 gives Dr opening_balance 70.00 and Cr A/P 70.00.
A later receipt for 25.00 already credits A/R on issue. Applying it to the 120.00 invoice leaves invoices of 95.00 and 80.00 and no unapplied credit. Signed aging and the control both show 175.00. Apply transfers the positions and has zero net control effect.
Unapplying restores invoices of 120.00 and 80.00 plus an unapplied credit of 25.00. Signed aging and the control still show 175.00. Void the now-unapplied receipt to restore 200.00. If a clerk instead voids the original 120.00 invoice before any application, unwind its recorded opening position on the void's business day.
ADR-0093 defines the difference and the live opening rule at `docs/decisions/ADR-0093-ledger-and-posting-rules.md:204` and line 286. The proposed first-party bindings are on the X35 notes branch at `d93e125cc`, in `docs/design-notes/X35-FIRST-PARTY-OPEN-ITEMS.md:16`. Tenant types with unrelated IDs must give the same result.

**Opening stock.** Bind a declared adjustment header, its lines and the normal Post operation. Opening only adds positive base-unit quantity to an empty item/location in that company. Require an active company, authorized item, location, unit, known cost and currency, and an open inventory period within the normal date window.
The current empty-stock read is advisory. Repeat it under the canonical stock locks for every opening writer and reject duplicate identities within the document. If a receipt fills the location after review, Commit must see the stock and refuse the opening. Preserve `INVENTORY_POSTING_INPUT_INVALID` and `INVENTORY_PERIOD_CLOSED` (`packages/postgres-provider/src/inventory-posting-capability-executor.ts:673`, `packages/postgres-provider/src/inventory-posting-service.ts:3880`).

Keep quantity on movements and immutable unit cost/currency on a posted source line keyed to the movement. Add a declared cost-source binding to the valuation reader and extend kernel read-back/replay to cover it. Main only joins cost for goods receipts (`packages/postgres-provider/src/inventory-valuation-read-model.ts:154`).
For the same item at two empty locations, 10 EA at CAD 12.30 and 5 EA at CAD 15.30 give 15 EA, known value 199.50 and moving average 13.30 across locations. An issue of 3 EA relieves 39.90. Keep each currency separate and an absent cost unknown. A valued opening with missing cost refuses at its required cost field with `MODULE_REQUIRED_FIELD_MISSING`. The reader reports unknown coverage for older unvalued movements.
This operational value needs no books start, chart or account map. ADR-0067 defines operational valuation independently of GL posting. Reconcile the 199.50 to the stock asset line in the accountant's X36 opening entry. See `docs/decisions/ADR-0017-cost-capture-without-valuation.md:37`, `docs/decisions/ADR-0057-posted-stock-is-a-rebuildable-ledger-sum.md:29` and `docs/decisions/ADR-0067-inventory-value-is-a-derived-moving-average.md:21`.

**Other opening balances.** LEDGER-REPORTS-1 (X36) owns the opening document, its offset, cutover uniqueness, confirmation and close. Its Post uses the ledger's sole entry writer. Its published design at `88093fc0e` specifies the seam at `docs/design-notes/LEDGER-REPORTS-1.md:83` and `docs/design-notes/LEDGER-REPORTS-1.md:91`.

X37 supplies rows to **one X36 draft** through its released header/line operations and calls its reviewed Post once. Reserve it by tenant, environment, company, destination, books-start date and currency. Return the draft ID, confirmed revision, entry ID and per-line links. A copied file cannot reserve a second opening. The writer accepts 2–200 positive lines including any offset. Diagnose a larger opening as one oversized document. Splitting it would violate the cutover reservation.
Require books start, an open accounting date, the chart, active in-company accounts and a resolvable opening_balance mapping. Propagate `ledger.booksNotStarted` for a missing start, `ledger.unmappedRole` for a missing offset, and the writer's `ledger.accountUnavailable`, `ledger.accountInactive`, `ledger.controlRoleRefused` or `ledger.closedBooks` for the affected rows. Block if the released opening operation is unavailable.
Main already has the deferred balance check, books-start control and draft post, but the latter explicitly says `ledger.openingNotYet`. See `db/migrations/0071_ledger_journal_core.sql:218`, `db/migrations/0074_ledger_books_by_hand.sql:428` and `db/migrations/0079_ledger_document_post.sql:205`.

For books starting November 1, stage the October 31 CAD balances. Bank Dr 300.00, stock asset Dr 199.50 and loan Cr 100.00 leave the X36 offset Cr 399.50. One entry has four lines. Omit the 200.00 A/R and 70.00 A/P already carried by items. Their control accounts refuse even if entered under different account codes. If the supplied rows already balance, X36 adds no zero-valued offset.
Mark onboarding complete only when the reconciled totals match. Show differences against the source trial balance by company, date, account and currency, and compare AR/AP to aging and stock asset to the cutover valuation. For an external destination surface ADR §7's clearing acknowledgment (`docs/decisions/ADR-0093-ledger-and-posting-rules.md:275`). Never net currencies.

## Posting order and delivery

A scheduling claim ends before a writer starts. Nobody holds a job row while waiting for a poster that needs it. Final receipt/fence writes come last, and ordinary interactive posters never acquire job locks.
Master rows use file order for evaluation and stable IDs. Retain the ordinary locks and full-transaction retry on a deadlock. Money jobs contain one kind of document action. Never interleave inventory and journal lock orders in a job.

Resolve proposed identities through scoped reads before the transaction. Stock Post takes their union in canonical order immediately after BEGIN and before any savepoint, then takes the posting request key, source rows and period lock. Verify the locked identities against the mapped rows before writing. Run one multi-line adjustment through the kernel with its writer-inventory checks intact.
See `packages/postgres-provider/src/stock-serializer.ts:79` and `packages/postgres-provider/src/inventory-posting-service.ts:1248`, lines 1485 and 7880. Stage source drafts on the same client after initial locks. Observe each Post's writes against its own baseline.

Journal Post consumes the grant and locks release, policy, document header and company authority in the owner's order. The ledger locks closed-through, map, sorted accounts and balances, then the entry counter. See `db/migrations/0079_ledger_document_post.sql:36` and `docs/decisions/ADR-0093-ledger-and-posting-rules.md:217`.
X36 allows one journal call per cutover transaction. The second call already refuses `ledger.oneEntryPerTransaction` (`db/migrations/0083_ledger_open_item_post.sql:15`). The target declares how many rows belong in one job. Masters use a single table job, stock and X36 balances each use one multi-line document, and each open item has its own atomic job. The runner needs no knowledge of the owning engine.

For example, one upload of 80 October invoices produces 80 separately identified jobs over the same bytes and mapping. Show those boundaries before review. Refuse duplicate source keys in the upload on both runs, naming the two source rows. Dry-run **every item before offering Commit**, each through its full draft and cutover path in its own rolled-back transaction. Commit stays unavailable while any row is refused or unevaluated.
Show the ordered item results, per-currency totals and the fact that a failure can leave earlier items posted. A person can confirm that exact set once. Record each child's input and material result digest in the decision. Derived grants cover only those jobs and steps.
Commit the worklist in file order. Re-read live state before each item. A prior item or interactive change can invalidate a reviewed result. Record progress with the child receipt in its business transaction. Stop on the first refusal, expired approval or changed result. If item 57 refuses, report 56 committed with receipts, one refused and 23 waiting. Rehearse and confirm the remaining work. Any corrected bytes or mapping bind a new review, and the 56 durable source-key links prevent duplication.
On a lost response, the file result lists each item receipt and its source row. The single-entry journal guard remains active for every caller (`docs/decisions/ADR-0093-ledger-and-posting-rules.md:232`).

## Build slices

One fresh Codex lane per slice. Land each dependency before mounting the next. Migration numbers and reader floors below mean **top + 1 at landing within the relevant family**, never a reservation. At this baseline migration top is 0086, surface 70, operation 16 and query 9. P already reaches migration 0089 and operation floor 17. Recheck after P and X36 land.
Register rungs through `packages/canonical-model/src/reader-rungs.ts:112`. Presence follows a released declaration. An absent key preserves old behavior and floor. Under rule 21(c) each build lane records its actual new family/rung in the missions FIRST-TENANT-OWED register. The deferred proof boots the preceding binary, serves an old release query, then refuses the new artifact by family and required floor. Same-binary admission, replay and silent-harm proofs stay due in the build.

1. **S1 · Import scalar records.** Add the job, artifact, attempts, fence, row/step receipts, forced RLS and scoped grants in one new migration. Register upload, dry-run, confirmed-commit and scoped result capabilities plus the Task component. Give the new operation, result-query and surface contracts their respective top + 1 floors. Include host-owned transaction finalization and crash recovery.

   **Test it yourself.** Run the three-customer CSV above. See two passes, one Code refusal and zero stored. Change row 2 to C-002, confirm, and reopen the same receipt twice. The customer list grows by exactly three.

2. **S2 · Resolve references and update by key.** Add compiled key/parent bindings, an exact-key query and the operation mapping extension. Query and operation floors top + 1. No migration. Reuse the Task for referenced masters, explicit updates and the agent/workflow human handoff.

   **Test it yourself.** In North, import two rows linking C-001 and X-9. C-001 resolves. X-9 is missing. Create X-9 only in South and repeat in North. The second result is byte-identical. Fix the link to C-001 and commit two North records with zero South writes.

3. **S3 · Open stock with value.** Add a governed cost-source declaration and upgrade the registered adjustment Post and valuation read capabilities. Take operation and query floors top + 1 and a migration top + 1 for immutable cost evidence and scoped read grants. Move the opening check under the kernel's locks.

   **Test it yourself.** Post the 10 EA and 5 EA opening above. Read 15 EA and CAD 199.50, then relieve 3 for 39.90. Close the inventory period and try a new positive opening into an empty location on that date. It refuses and the location stays at zero.

4. **S4 · Carry open invoices and bills.** After P, X35 and X36 S2, bind the cutover operation and dated item positions. Record a single human decision over the ordered, individually atomic jobs. Add single-document job cardinality to the import declaration (operation floor top + 1) and a migration top + 1 for scoped source-key reservations. Keep the subledger's and X36's own rungs. Bind first-party and renamed tenant types identically.

   **Test it yourself.** Import the two AR rows in one file and the AP row in another. See 200.00 due from customers, 70.00 due to suppliers and matching GL controls. Issue and apply a 25.00 receipt, retry, then unapply. A/R stays 175.00 while the unapplied credit moves from zero to 25.00. Void that receipt and read 200.00.

5. **S5 · Supply X36's opening entry and reconcile.** Use X36 S2's opening contract and its trial-balance and dated aging reads (S1/S4). Use the import mapping and the existing line and Post capabilities. This slice needs no migration, rung or new journal writer. Declare one Task result linking the stock, aging and trial-balance reads.

   **Test it yourself.** Confirm the bank, stock and loan rows once. See four journal lines, debits and credits each 499.50, and a 399.50 credit offset. Replay yields the same entry ID. Before posting in a fresh cutover, try including an A/R control line. Dry run reports `ledger.controlRoleRefused` and creates zero entries.

## Silent-harm controls for the build

| Remove one protection | Observation that must turn red |
| --- | --- |
| Drop stored-company scoping on update-by-key | Give a North-only actor a code present only in South. Compare the whole response to the same code absent everywhere and independently reread South. Its sentinel revision and amount must remain unchanged. |
| Accept a rehearsal grant when Commit requires a human decision | Present the valid rehearsal grant to Commit from both the agent and workflow channels, without a commit decision. It must create zero records, entries and accepted child receipts. Only the exact human-approved commit may create them. |
| Skip deferred checks in rehearsal | In a fixture with a deferred-only unbalanced entry, compare dry run to the real writer on unchanged state. Both must return `ledger.unbalanced` and commit zero. A clean preview followed by an actual close must instead report the new `ledger.closedBooks`. |
| Ignore the committed child receipt on resume | Drop the response after the second AR commit, then race two retries. Both must return the original two success receipts and numbers. Read back exactly two items and entries totaling 200.00. A fresh attempt that reports a duplicate also fails the test. |
| Skip the press's declared validation on an imported row | The folded duplicate in the sample must give the same code and field as a manual create. A distinct code failing a declared cross-field rule must give that rule's code/anchors via human, job, agent and permitted workflow paths. |
| Skip the inventory period check for opening | Close the effective day between review and commit with an empty location. A 10 EA opening must give `INVENTORY_PERIOD_CLOSED` with zero new movements, cost facts or accepted Post receipts. |
| Parse money through a binary float | A CAD opening line of 90071992547409.93 must persist exactly 9007199254740993 minor units. Also submit CAD 0.001 and observe `ledger.unrepresentableAmount` on that line (`db/migrations/0079_ledger_document_post.sql:67`). |
| Freeze the opening rule at the issue balance | Void the unapplied, pre-start 120.00 invoice on November 4. Independently sum signed aging and the control. Both must be 80.00. Inspect the dated Dr opening_balance / Cr A/R 120.00 against the original accounts. |

## Questions for the design read

1. What should a clerk redo after one bad row? Keep a bounded master-data job atomic. Change the duplicate to C-002 and rerun the three rows. The first attempt created zero customers.
2. How should a clerk approve 80 open invoices? Show all 80 rehearsed results and accept one decision bound to that ordered list. Use one posting transaction and receipt per item. A changed item stops the remaining work for review.
3. How should an old, partially paid invoice appear? Carry its residual and original due date. Keep its legacy number and historical gross as evidence, and show the new issue number separately.
4. Who supplies the stock asset figure on day one? Keep the opening adjustment authoritative for quantity and operational value. Have the accountant confirm the matching account line through X36 and display any difference by currency.
