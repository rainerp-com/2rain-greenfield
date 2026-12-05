# X14-CUSTOMER-LINKS-S3 — A named contact approves or declines one issued version

Status BUILT. Tier Critical: `db/migrations/0124_customer_link_decisions.sql`, decision authority, races. No stop taken.
Tip: 06924a33c (last executable). Branch `packet/X14-CUSTOMER-LINKS-S3` from `47c9cb53e`. No PR (orchestrator integrates).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/47507355755

## Claims

1. ADR-0081 has a dated amendment (2026-12-05, owner ruling) admitting the Decide purpose. Proposing field values is not admitted.
2. A `decide` customer link names one approve and one decline operation. The compiler and the contact writer admit only an ordinary transition of the link's record type with the same prior state. Refused: an approval block, review fields, a guard rule, an engine-owned or posting/stock/booking edge, and any workflow trigger on the move, including one with no source state.
3. The decision binds the issued currency, exact amounts and the complete line set. At commit it reruns the generated-source check with revision verification, under the header lock.
4. One decision per record, link and reviewed version. It commits with its move and one `decide` audit event, or not at all. No stock, ledger, payment, workflow or other rows are added (full-schema row diff).
5. A retry with the same key returns the stored receipt only after a live check of the contact's invitation and the release fence (A8). A different answer on a used key returns nothing.
6. Company ceiling (A4): session, grant, stored recipient and record company are resolved together in each call. Withdrawn issue authority, revocation, a reassigned recipient and a guard refusal produce no decision.
7. The contact page reviews the PDF and hashes the bytes it received. Approve or Decline is bound to that hash and a retry key. Visual Customize and the two-stage drafter declare the same link.

## Decisions

- Lock order: request key → issuer → contact account → grant → pointer → policy → existing lines (identity order, archived included) → company master → header `FOR UPDATE`. This follows the interpreter's line-writer order (line → company master → header); no cycle in the races.
- The writer records a contact decision, not a `record_transitions` occurrence. The census entry is in `test/architecture/record-state-writers.test.ts`; no occurrence consumer can wait, because a matching trigger is refused at admission.
- An approved record refuses line edits by its own lifecycle precondition. A later CAD 540 revision therefore takes Reopen, a new PDF and a fresh invitation.
- Surface reader rung 83 (`CUSTOMER_DECISION_SURFACE_READER`) is required only by releases with a decide link; view-only releases keep rung 81 and identical bytes. Provisional migration 0124 / rung 83 (renumber at merge).
- PostgreSQL shard 56 as chartered. The gap rule in `test-reachability.test.ts` and the hygiene loop admit only the reserved 53–55; delete them when those lanes land.
- An X30 approval block on a designated move is refused, so a customer decision never satisfies or bypasses one.

## Controls (test/evidence/X14-CUSTOMER-LINKS-S3.expected-red.json; run 47504153431, all six killed)

- `x14-decide-choice-binding` → "A decline proof leaves Approved unreachable".
- `x14-decide-stale-price` → "a CAD 540 revision leaves no CAD 480 move or receipt".
- `x14-decide-reviewed-digest` → "a proof over another PDF decides nothing".
- `x14-decide-live-grant` → "a revoked invitation decides nothing".
- `x14-decide-replay-authority` → "a retry after revocation returns no receipt".
- `x14-decide-key-conflict` → "a different answer on a used key returns no receipt".

## Gates

- Evidence files run https://github.com/rainerp-com/2rain-greenfield/actions/runs/47504146197: the PostgreSQL journey (12.5 min) and the unit admission test passed.
- Controls https://github.com/rainerp-com/2rain-greenfield/actions/runs/47504153431. Full CI: https://github.com/rainerp-com/2rain-greenfield/actions/runs/47507355755 (green at 06924a33c; the first full run 47505292459 found the stale snapshot and three census counts, fixed in 06924a33c).
- Local: tsc, eslint and preflight green except lock-observability, which fails the same way on unchanged main in this root sandbox. The release checks are unchanged; app.authored/app.compiled need no regeneration.

## What stays narrow

Two outcomes on one generated PDF; no comment or counter-offer. Edges with guards, approvals or triggers are refused, not supported. There is no browser spec for the contact Decide page yet. The staff Record shows the `decide` event in the existing activity rail.

## Review focus (silent harm)

- Can any path move a record from a proof bound to another version, outcome, contact or company? Read `platform.contact_decide` beside `contact_live_grant` (0116).
- Can a line insert, edit or archive commit between the terms check and the move? Check the lock order against `module-runtime-interpreter.ts` (line → company master → header).
- Is the `decide` edge recheck at the writer (`contact_decision_edge`) as strict as `customerDecisionRefusal` in the compiler?
- The existing PDF issuer (`stage_document_upload`) locks header then lines. It may deadlock with a line edit (announced, not silent); filed below.

## Owed

- A browser spec for the contact Decide page on a runner with headroom; manual check below.
- The shard 56 estimate is 940 s (CI measured about 750 s for the file). Re-measure from the full run.
- Pilot: real contact RP, keys and scanner remain operator setup (S1).

## Test it yourself (about ten minutes)

1. In Customize, add a record type with Name and Currency, a line table with Amount (money), a Recipient link to Party, and a lifecycle: Awaiting → Approved / Declined, plus Reopen. Add a PDF template with the lines table.
2. Under Documents and reports, use **Share a published update**. Pick both moves (Approve, Decline) and review the link, then approve and activate it.
3. Create a record at CAD 480 with the recipient, generate the PDF and issue the invitation to the enrolled contact (S1 steps).
4. On the phone, sign in with the contact passkey. Choose **Review issued version**, then **Approve this version**. A receipt number appears.
5. In the office, the record reads Approved and Customer access shows the decision. Choose Reopen, change the amount to 540 and generate again. The old link cannot decide; a new invitation can.

## Filed

- `stage_document_upload` locks the header before the lines, opposite to line writers. A PDF generation can deadlock with a concurrent line edit (PostgreSQL aborts one). Not silent.

The claim covers the last executable commit; later commits are this record only. check-records (build mode, report only) reports that head lacks a `Packet:` trailer; the integrator's merge commit can carry it.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"X14-CUSTOMER-LINKS-S3","base":"47c9cb53ef82738ee25214b18da93388255ef507","head":"06924a33c0921b10480466fd3d4bcaa4be18f9e6","changedPaths":[".github/workflows/ci.yml","apps/api/src/contact-http.ts","apps/web/src/customize-screen.ts","db/migrations/0124_customer_link_decisions.sql","db/schema.snapshot.json","docs/decisions/ADR-0081-staff-sign-in-and-decision-authority.md","docs/execution/packets/X14-CUSTOMER-LINKS-S3.md","package.json","packages/canonical-model/src/document-template-schema.ts","packages/canonical-model/src/documents.ts","packages/canonical-model/src/reader-rungs.ts","packages/compiler/src/documents.ts","packages/compiler/src/projections.ts","packages/customization/src/ai-draft-kinds.ts","packages/customization/src/customer-link.ts","packages/customization/src/targets.ts","scripts/run-matrix.sh","test/architecture/expected-red-live-target.test.ts","test/architecture/record-state-writers.test.ts","test/architecture/repository-hygiene.test.ts","test/architecture/tenant-completeness.manifest.json","test/architecture/test-lock-observability.test.ts","test/architecture/test-reachability.test.ts","test/evidence/X14-CUSTOMER-LINKS-S3.expected-red.json","test/helpers/reachability-producers.ts","test/postgres/customer-link-decisions.test.ts","test/unit/customer-decision-admission.test.ts"],"symbols":[{"path":"packages/compiler/src/documents.ts","name":"customerDecisionRefusal"},{"path":"packages/customization/src/customer-link.ts","name":"draftCustomerLink"},{"path":"apps/api/src/contact-http.ts","name":"contactHandler"}]}
```
