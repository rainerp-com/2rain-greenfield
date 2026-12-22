# MARK-SENT-1 — Anyone who may issue a document can record that it was sent, and nothing issued is forgotten

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Tier Critical (migration `0237_open_item_sends`, provisional: 0237 to 0239 belong to batch 255, but this branch's stream must be contiguous, so integration renumbers it). Branch `packet/MARK-SENT-1` from `origin/packet/BATCH-254` `abe1ec436`. No workflow dispatched, no dependency, no new permission.

## Start (what exists, what was missing, the slice)
- Exists: one Issue for every document type (`openItem.issue/*`), its permission, a single-use confirmation in SQL (0076), print and PDF. Nothing said whether an issued document ever left the building.
- Built: one append-only fact and its undo; the record page; the type's own list; the assistant.
- Generic: "Mark as sent" is worked out from each type's own Issue when the release is read (`document-send-operations.ts`). Types already live have it at once, and no released byte changes.
- Left out: see Follow-ups.

## Claims
1. **One key.** `platform.open_item_sends` is keyed (document, send number). Send 1 exists once, whoever records it. A later email send writes the same row through the same key. Send 2 can exist only after send 1 was taken back.
2. **Undo is a fact**, with a reason, in `open_item_send_withdrawals`. Both tables refuse update, delete and truncate, and have no table grant.
3. **Who may:** whoever may issue that document in that document's company. The derived operation carries the Issue's permission and role limits; the database asks for the same right again behind the document's lock.
4. **Refused in words:** a draft, a voided document, one already marked, a day later than today in the company, an unknown way, hidden characters. A document voided after sending keeps its fact and says so.
5. **The document itself does not change:** no field, no revision, nothing posted.
6. **The list:** a "Sent" column beside the status, and "Issued, not sent (n)". The count and the rows come from one statement, in the list's own company. An executor that ignored the filter is refused.
7. **The assistant** can prepare it. Nothing is recorded until a person says yes.

## Decisions
- A supplier's bill does not get it by default: it is the supplier's paper, and "Not sent yet" on it would be false. **This is narrower than the brief's "any type with an issue step".** A design may switch it on (`sending: "marked"`) or leave it out (`"notMarked"`) on `declareOpenItem`; reader rung 147, provisional. The default is one line, `isSentByUs`.
- Customer receipts and credit notes do get it. A design may leave it out.
- "Not sent after all" is allowed on a voided document, because a wrong fact may still be put right.
- The filter opens all records, not the current saved view, so its number is always the whole company's.
- Three functions got EXECUTE for the runtime roles; no table grant.

## Gates (Node 22.22.2, PostgreSQL 16 in the sandbox)
- `test/postgres/document-sends.test.ts` (new): 11 of 11. Two people at once, undo and again, draft and void, another company, no right, the database's own check, the assistant, and one clicked journey in Chromium.
- `test/postgres/owner-clicks-rental.test.ts` (touched): passes. The owner, signed in to the staff ERP, finds the issued invoice on "Issued, not sent (1)", marks it by clicking, and the list then says 0.
- Not touched, run as neighbours: `open-items` 18, `billing-many-bindings` 12, `open-item-accounts` 10, `open-item-issue-confirmation` 4, `open-item-role-kept` 1, `record-invoiced` 1, all green.
- Unit, compiler and architecture: all 256 files that name a file changed here, plus the new `document-send.test.ts` (4 of 4). Still red: four `matrix ...` tests in `dependency-boundaries` and `repository-hygiene`, because the sandbox stand-in for Docker has no `docker ps`. Two compile-time budgets failed under load and passed alone.
- Typecheck, production build, eslint and prettier on touched files, `regen-shared --check`, manifest `validate`: clean. `db/schema.snapshot.json` regenerated on a C.UTF-8 cluster: additions only.

## Controls
`test/evidence/MARK-SENT-1.expected-red.json`, each run red and restored green in the sandbox: `document-marked-twice`, `draft-marked-as-sent`, `another-companys-document-marked`, `taken-back-send-still-counts`.

## Not verified
- Full CI, the browser spec suites, and PostgreSQL files other than those named above.
- Undo and void by clicking in the signed-in staff ERP; those two were clicked on the local demo.
- The link to the print view: its unit test only; no document in the PostgreSQL tests has one.
- A narrow screen. A list of many thousands of sent documents.

## Test it yourself
1. Open an issued customer invoice. Under **Sent** it says "Not sent yet", with a link to its print view if the type has one.
2. Fill in the day, how, and to whom. Press *Mark as sent*, check, confirm. The page now says who recorded it and when.
3. Open the list of invoices: the **Sent** column shows it. Press *Issued, not sent (n)* to see only what is still waiting.
4. On the invoice press *Not sent after all*, give a reason, confirm. It is back on that list, and the first record stays under "Recorded earlier and taken back".
5. Void an invoice that was marked: the page says it was voided after it was sent.

## Follow-ups
- Customize has no checkbox for `sending`; only the assistant's draft or a written change can state it. A type already declared cannot change it yet.
- The CSV export follows the filter but has no "Sent" column. The column cannot be sorted.
- Documents issued before this, or carried in at cut-over, count as not sent until somebody marks them.
- A document issued by something other than this Issue (a parts slip, a signed quote) has no "Mark as sent".

## Shared files edited, small
`composition-root.ts`, `pilot-composition-root.ts`, `surface-runtime.ts`, `component-registry.ts`, `list-declaration.ts`, `list-behavior/`, `module-runtime-interpreter.ts`, `semantic-operation-gateway.ts`, `serving-gateways.ts`, operations-agent `catalog.ts` and `session.ts`. Batch 255 also changed most of these.

```record-claim
{"schemaVersion": "northstar.record-claim/v1", "packet": "MARK-SENT-1", "base": "abe1ec43605280ae7723bfbb5fcbcfc3185bc27c", "head": "38e5a6d7838cd660ca73084b8892516d7734cff2", "changedPaths": ["apps/api/src/composition-root.ts", "apps/api/src/erp-capabilities.ts", "apps/api/src/pilot-composition-root.ts", "apps/web/src/component-registry.ts", "apps/web/src/document-send.ts", "apps/web/src/list-declaration.ts", "apps/web/src/surface-runtime.ts", "db/migrations/0237_open_item_sends.sql", "db/schema.snapshot.json", "package.json", "packages/canonical-model/src/capability-inserts.ts", "packages/canonical-model/src/document-posting-engines.ts", "packages/canonical-model/src/document-send.ts", "packages/canonical-model/src/open-item-schema.ts", "packages/canonical-model/src/open-item.ts", "packages/canonical-model/src/reader-rungs.ts", "packages/customization/src/ai-draft-kinds.ts", "packages/customization/src/open-item-role.ts", "packages/operations-agent/src/catalog.ts", "packages/operations-agent/src/session.ts", "packages/postgres-provider/package.json", "packages/postgres-provider/src/composed-application-runtime.ts", "packages/postgres-provider/src/document-send.ts", "packages/postgres-provider/src/module-runtime-interpreter.ts", "packages/postgres-provider/src/serving-gateways.ts", "packages/runtime/src/document-send-operations.ts", "packages/runtime/src/list-behavior/cursor.ts", "packages/runtime/src/list-behavior/index.ts", "packages/runtime/src/refusal-sentences.ts", "packages/runtime/src/semantic-operation-gateway.ts", "test/architecture/expected-red-live-target.test.ts", "test/architecture/repository-hygiene.test.ts", "test/evidence/MARK-SENT-1.expected-red.json", "test/fixtures/g2/language-conformance/decisions/MARK-SENT-1.json", "test/helpers/reachability-producers.ts", "test/postgres/document-sends.test.ts", "test/postgres/owner-clicks-rental.test.ts", "test/unit/document-send.test.ts", "test/unit/learn-tour.test.ts"], "symbols": []}
```
