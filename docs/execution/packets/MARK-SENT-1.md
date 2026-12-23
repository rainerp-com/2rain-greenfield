# MARK-SENT-1 — Anyone who may issue a document can record that it was sent, and nothing issued is forgotten

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51266147224
Tier Critical (migration `0243_open_item_sends`, 0237 on its own branch; BATCH-257 renumbered it). Branch `packet/MARK-SENT-1`, with `origin/packet/BATCH-254` `66bd5ac12` merged (the merge commit's message names another commit by mistake). No workflow dispatched, no dependency, no new permission.

## Start (what exists, what was missing, the slice)
- Exists: one Issue for every document type (`openItem.issue/*`), its permission, a single-use confirmation in SQL (0076), print and PDF. Nothing said whether an issued document ever left the building.
- Built: one append-only fact and its undo; the record page; the type's own list; the assistant.
- Generic: "Mark as sent" is worked out from each type's own Issue when the release is read (`document-send-operations.ts`). Types already live have it at once, and no released byte changes.
- Left out: see Follow-ups.

## Review round 1 (REVISE at 470862066): what changed
- **B1.** Both actions stood as dead buttons on every page of the document. Now only the "Sent" panel offers them (`surface-contract.ts`); a test reads the whole page of a draft, an open, a marked and a voided document, and the list.
- **B2.** "Not sent after all" names its send. The person reads and confirms "Sent by email on 2026-06-03 to X, recorded by Bob"; number, day, way, addressee and name are bound in the grant and compared in SQL behind the document's lock. Otherwise: "This was already changed by somebody else." For the assistant the host adds them, never the model.
- **B3.** A document carried in from an old system says "Taken over from your old system; sending is not recorded here", is not on "Issued, not sent (n)", and can still be marked by hand. One adopted was issued here and does wait. ONE SQL function decides, for this list and for later packets: `open_items_not_waiting`.
- **Small.** Hidden characters are refused, joiners inside names are not. A day before the document's own date, or before the year 2000, is refused in words. "Recorded by a person without a staff name". Without a known company day none is filled in, the page names the UTC day, and "recorded on" says (UTC). Held money is left out by default.
- Found here: the two tables were missing from the tenant-completeness manifest, which would have turned CI red. Added.

## Claims
1. **One key** (document, send number): send 1 exists once, whoever records it; send 2 only after send 1 was taken back. The key stops a second ROW, not a second EMAIL (see Follow-ups).
2. **Undo is a fact**, with a reason, for exactly the send that was confirmed. Both tables refuse update, delete and truncate, and have no table grant.
3. **Who may:** whoever may issue that document in its company; the database asks again behind the document's lock.
4. **Refused in words:** a draft, a voided document, one already marked, a day later than today or before the document, an unknown way, hidden characters (checked on every route before the database). A document voided after sending keeps its fact and says so.
5. **The document does not change:** no field, no revision, nothing posted.
6. **The list:** a "Sent" column and "Issued, not sent (n)", count and rows from one statement, in the list's own company.
7. **The assistant** can prepare both; nothing is recorded until a person says yes, unless the owner let an AI employee's "sends outside" run without asking.

## Decisions
- A supplier's bill and held money do not get it by default: nobody here sends them. A design may state `sending: "marked"` or `"notMarked"` on `declareOpenItem`; reader rung 153 (147 on its own branch). The default is one line, `isSentByUs`.
- "Not sent after all" is allowed on a voided document. The filter opens all records, not the saved view.
- The document's own date is the one its posting rule names. On a type without a posting rule only the year is checked, also where the type has a document date of its own.
- Three functions have EXECUTE for the runtime roles; no table grant, no new permission.

## Gates (Node 22.22.2, PostgreSQL 16 in the sandbox)
- PostgreSQL: `document-sends` 14 of 14, `document-sends-carried` (new) 5 of 5, `owner-clicks-rental` 1 of 1 (467 s beside other runs), `open-items` 18 of 18.
- `board-held-money` fails UNCHANGED between 00:00 and 07:00 UTC: it dates documents by the UTC day, its company is in Edmonton (`openItemPost.forwardDate`). With yesterday's date in a scratch copy it passes. An older test's fault; not changed here.
- Unit and compiler: the 69 files that name a changed file, 1,106 tests, all pass. Architecture: all files; red only where the sandbox differs: matrix tests (no `docker ps` in the stand-in) and two lease tests (run as root).
- Typecheck, production build, eslint and prettier on touched files, `regen-shared --check`: clean. Schema snapshot regenerated on a C.UTF-8 cluster.

## Controls
`test/evidence/MARK-SENT-1.expected-red.json`, all eight run red and restored: `document-marked-twice`, `draft-marked-as-sent`, `another-companys-document-marked`, `taken-back-send-still-counts`, `sending-action-as-ordinary-button`, `unseen-send-taken-back`, `carried-in-counts-as-not-sent`, `sent-before-the-document`.

## Not verified
Full CI, the browser spec suites, a narrow screen, undo and void by clicking in the signed-in staff ERP, a list of many thousands of sent documents (measure 50,000 before READY-TO-SEND).

## Test it yourself
1. Open an issued customer invoice. Under **Sent** it says "Not sent yet", with a link to its print view if the type has one.
2. Fill in the day, how, and to whom. Press *Mark as sent*, check, confirm. The page now says who recorded it and when.
3. Open the list of invoices: the **Sent** column shows it. Press *Issued, not sent (n)* to see only what is still waiting.
4. On the invoice press *Not sent after all*, give a reason; the next page names the send you take back. Confirm. It is back on that list, and the first record stays under "Recorded earlier and taken back".
5. Void an invoice that was marked: the page says it was voided after it was sent.

## Follow-ups
- Customize has no checkbox for `sending`; only the assistant's draft or a written change can state it, and a type already declared cannot switch.
- The CSV export follows the filter but has no "Sent" column. The column cannot be sorted.
- **Email job:** it needs its own attempt table (number reserved under the document's lock before the mail goes, the provider given the same key). It cannot use this writer, which needs a person's fresh confirmation, refuses a moved revision or a voided document, and picks the number itself.
- READY-TO-SEND: sort by document date and say how long each has waited. A standing robot can never record a send here.
- Joined in BATCH-257: "to whom" is shown only to somebody who sees the customer's name. SCHED-3A's list of person columns gets `recorded_by` of both tables.
- Documents issued before this count as not sent until somebody marks them.
- A document issued by something other than this Issue (a parts slip, a signed quote) has no "Mark as sent".

## Shared files edited, small
`composition-root.ts`, `pilot-composition-root.ts`, `surface-runtime.ts`, `component-registry.ts`, `list-declaration.ts`, `list-behavior/`, `module-runtime-interpreter.ts`, `semantic-operation-gateway.ts`, `serving-gateways.ts`, operations-agent `catalog.ts` and `session.ts`. Batch 255 also changed most of these.

```record-claim
{"schemaVersion": "northstar.record-claim/v1", "packet": "MARK-SENT-1", "base": "66bd5ac12b91ff683418b872f9ea4610e9f4d7a7", "head": "10ae1d61658568cac7af4ff973f395d7380a3e71", "changedPaths": ["apps/api/src/composition-root.ts", "apps/api/src/erp-capabilities.ts", "apps/api/src/pilot-composition-root.ts", "apps/web/src/component-registry.ts", "apps/web/src/document-send.ts", "apps/web/src/list-declaration.ts", "apps/web/src/surface-contract.ts", "apps/web/src/surface-runtime.ts", "db/migrations/0243_open_item_sends.sql", "db/schema.snapshot.json", "package.json", "packages/canonical-model/src/capability-inserts.ts", "packages/canonical-model/src/document-posting-engines.ts", "packages/canonical-model/src/document-send.ts", "packages/canonical-model/src/open-item-schema.ts", "packages/canonical-model/src/open-item.ts", "packages/canonical-model/src/reader-rungs.ts", "packages/customization/src/ai-draft-kinds.ts", "packages/customization/src/open-item-role.ts", "packages/operations-agent/src/catalog.ts", "packages/operations-agent/src/session.ts", "packages/postgres-provider/package.json", "packages/postgres-provider/src/composed-application-runtime.ts", "packages/postgres-provider/src/document-send.ts", "packages/postgres-provider/src/module-runtime-interpreter.ts", "packages/postgres-provider/src/serving-gateways.ts", "packages/runtime/src/document-send-operations.ts", "packages/runtime/src/list-behavior/cursor.ts", "packages/runtime/src/list-behavior/index.ts", "packages/runtime/src/refusal-sentences.ts", "packages/runtime/src/semantic-operation-gateway.ts", "test/architecture/expected-red-live-target.test.ts", "test/architecture/repository-hygiene.test.ts", "test/architecture/tenant-completeness.manifest.json", "test/evidence/MARK-SENT-1.expected-red.json", "test/fixtures/g2/language-conformance/decisions/MARK-SENT-1.json", "test/helpers/reachability-producers.ts", "test/postgres/document-sends-carried.test.ts", "test/postgres/document-sends.test.ts", "test/postgres/owner-clicks-rental.test.ts", "test/unit/document-send.test.ts", "test/unit/learn-tour.test.ts"], "symbols": []}
```
