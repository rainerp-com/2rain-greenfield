# X14-CUSTOMER-LINKS-S3 — A named contact approves or declines one issued version
Status: INTEGRATED

Tier Critical: `db/migrations/0127_customer_link_decisions.sql`, decision authority, races. No stop taken (the shared move writer's facts are produced inside ADR-0081's amendment; lock order unchanged, no cycle).
Tip: 3cbd7bdde (last executable). Branch `packet/X14-CUSTOMER-LINKS-S3`, main merged at `95b29d9aa`; renumbered to migration 0127 and surface rung 85. No PR.
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/47619241841

## Fix round 1 (review FIX rulings)

- D1: `contact_decide` now writes what the generic transition writer writes: the move with prior state pinned, `north_star_internal.record_transitions` (one occurrence in the record's company) and one trust receipt (invocation, change document at the new revision, domain event, outbox; principal HUMAN = the contact account). Batch and workflow event source follow from the shared seal. A conditionOnRecord workflow on the record type is refused in `customerDecisionRefusal` and `contact_decision_edge` (unit case, PG case, controls `x14-admit-condition-trigger`, `x14-edge-condition-trigger`). The row diff asserts one change document, occurrence and receipt and no stock, ledger, payment or workflow-run rows. ADR-0081 amendment sentence corrected.
- D2: four PG cases store a refused release (approval block; engine-owned and posting-bound; source-less recordTransitioned trigger; conditionOnRecord), each with no decision, move or receipt, then decide once restored. One control per clause group (`x14-edge-*`). `IS DISTINCT FROM` on lifecycle and effect kind.
- D3: admission refuses a decide link whose outcomes land in a state where the header update (the parent guard of every line write) is allowed; lines with no guard count as always editable. PG asserts a late insert, edit and removal are refused after an approval wins (the removed-line race is new). Control `x14-admit-editable-target`. Fixtures add a line table so edits stop at the decision.
- D4: `contact_decision_open` issues one single-use challenge per outcome (SHA-256 of a server secret) bound to session, grant, version, digest and answer, returned by the read route. `contact_decide` consumes it under the record lock. Decline-proof-for-approve, used, expired, foreign-session/grant and unissued proofs are refused. Control 1 now drops the answer binding in the challenge check; "A decline proof leaves Approved unreachable" dies on it.
- D5: `/receipt/<grant>` reads `contact_decision_receipt`; the page shows a stored decision on load and after a refused decide.
- N8: parent-scoped child record types are refused (compiler and writer). N9/N10: second company with the same record identity, deactivated issuer, expired session, replay and fresh decide after a fence advance. N13: one subtest per claim over one fixture; each control declares exactly the subtests its clause protects.

## Fix round 2 (review FIX, one blocking defect)

- D1: `editableStates` adds every state named by a change approval on an active update (only updates carry a change approval) of the record or of its line tables, the header's own update included. `customerDecisionRefusal` refuses such a link; `contact_decision_edge` refuses the same on a stored release. Doc sentence corrected. Unit case (header and line table); PG case stores a line update with an approval in the landing state: no decision, move or receipt, then decides once restored. Controls `x14-admit-change-approval`, `x14-edge-line-change-approval`. No shipped first-party decide link is affected (`app.authored.json` declares no decide link; they come from Customize).
- N2: a refused decide with no stored receipt asks the contact to press Review issued version again, only when this session's own challenge is used or expired (`contact_decision_challenge_spent`, HTTP 409 `{review:true}`); every other refusal stays generic. Schema snapshot +38 -1 lines (CI regenerated; the artifact could not be downloaded through the proxy, so the entry was written by script and confirmed against the CI line count).
- N3: posting binding has its own subtest and control `x14-edge-posting-bound`; engine-owned keeps `x14-edge-engine-owned`.
- N1 known limits: a line table's own moves stay allowed while the header is Approved; a header move out of Approved with review fields; engine operations writing header fields (no working example traced).
- Owed: no test drives the HTTP routes (read with challenges, `/decide`, `/receipt`) or the page script; browser Decide page spec.
- CLASSIFIED recounted by the test: 576.
- Evidence files (PG journey and unit, green): https://github.com/rainerp-com/2rain-greenfield/actions/runs/47600225687
- Controls run (all 16 killed exactly their declared subtests, restored green): https://github.com/rainerp-com/2rain-greenfield/actions/runs/47600273595
- Integration (main merged at X17-DISPATCH-S3 / X6-W2-W5 / CI-BROWSER-SPLIT; migration 0127, surface rung 85, shard 56, CLASSIFIED 589): snapshots IDENTICAL after merge (https://github.com/rainerp-com/2rain-greenfield/actions/runs/47610456165); files green (https://github.com/rainerp-com/2rain-greenfield/actions/runs/47610854376); controls, 19 entries incl. N1/N2, green: https://github.com/rainerp-com/2rain-greenfield/actions/runs/47610861535; full CI at 5f723d6d7 green.
- Full CI at 3cbd7bdde (green): https://github.com/rainerp-com/2rain-greenfield/actions/runs/47600281900

## Controls (test/evidence/X14-CUSTOMER-LINKS-S3.expected-red.json; 16 listed; round 2 adds three)

Runs https://github.com/rainerp-com/2rain-greenfield/actions/runs/47582966649 (10 of 13 at first try), https://github.com/rainerp-com/2rain-greenfield/actions/runs/47590501704 (live-grant, transition-occurrence), https://github.com/rainerp-com/2rain-greenfield/actions/runs/47593603937 (stale-price).
- `x14-decide-choice-binding`, `-reviewed-digest`, `-key-conflict`: one subtest each.
- `x14-decide-stale-price`: CAD 540, changed currency and writer-first races (one terms recheck).
- `x14-decide-live-grant`: revoked, withdrawn authority, reassigned recipient, deactivated issuer, fence advance.
- `x14-decide-replay-authority`: retry after revocation and after a fence advance.
- `x14-decide-transition-occurrence`: the row-diff and second-company subtests.
- `x14-edge-approval-block`, `-engine-owned`, `-posting-bound`, `-line-change-approval`, `-transition-trigger`, `-condition-trigger`; `x14-admit-change-approval`; `x14-admit-condition-trigger`, `x14-admit-editable-target` (unit).

## Gates

- Evidence files https://github.com/rainerp-com/2rain-greenfield/actions/runs/47582959984 (PG journey and unit admission at 5b86cf423; later commits change only the manifest).
- Full CI green: https://github.com/rainerp-com/2rain-greenfield/actions/runs/47593606215 at 66f8fdf72.
- Local: tsc, eslint, preflight and architecture green except the two lock-lease cases in lock-observability (root sandbox, same on main). The PG journey also ran locally (27 subtests, 1042 s on 4 cores). Schema snapshot regenerated locally (fresh-tenant replay snapshot unchanged).

## Decisions

- One trust receipt = invocation, change document, event and outbox; `contact_decisions` stays the contact channel's idempotent receipt (no `semantic_operation_receipts` row).
- Lock order unchanged: request key → issuer → contact account → grant → pointer → policy → lines → company master → header `FOR UPDATE` → challenge row.
- Shard 56 stays this packet's; 55 remains a reserved gap. Re-measure the 940 s estimate from the full run.

## Review focus (silent harm)

- `platform.contact_decide`: is every refusal before the challenge consumption and the move, and is the change document identical in shape to the interpreter's?
- `customerDecisionRefusal`/`editableStates`: can an outcome state still admit a header or line write?
- `contact_decision_edge` vs the compiler: same clauses, including parent-scoped and conditionOnRecord.

## Owed

- A browser spec for the contact Decide page on a runner with headroom.
- N3: the writer test covers only the line-update variant; the header's own update is read only (unit-proven).
- N4: wording fixed above: only updates carry a change approval.
- N5: removing a decide link and then adding an approval for Approved lets staff reprice approved records (deliberate staff change, the same as guard widening).
- N6: a line table two levels down is not in the table set.
- `documentPosting` alone (without `stockBinding`) is not separately proven by `x14-edge-posting-bound`.
- Filed (unchanged): `stage_document_upload` locks header before lines; a PDF generation can deadlock with a line edit (announced, not silent).

## Test it yourself (about ten minutes)

1. In Customize, add a record type with Name and Currency, a line table with Amount (money), a Recipient link to Party, and a lifecycle Awaiting → Approved / Declined plus Reopen. Add a PDF template with the lines table.
2. Under Documents and reports, use **Share a published update**, pick Approve and Decline, then approve and activate.
3. Create a record at CAD 480, generate the PDF and issue the invitation to the enrolled contact.
4. On the phone choose **Review issued version**, then **Approve this version**; a receipt appears. Reload: the receipt is shown again.
5. In the office the record reads Approved and the lines cannot be edited. Reopen, change to 540, generate again; only a new invitation can decide.

The claim covers the last executable commit; later commits are this record only.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"X14-CUSTOMER-LINKS-S3","base":"95b29d9aa3147e74ec884f90ee164dd19fdcfdb7","head":"3cbd7bdde986444b15a39834bfdb08ce1356b377","changedPaths":[".github/workflows/ci.yml","apps/api/src/contact-http.ts","apps/web/src/customize-screen.ts","db/migrations/0127_customer_link_decisions.sql","db/schema.snapshot.json","docs/decisions/ADR-0081-staff-sign-in-and-decision-authority.md","docs/execution/packets/X14-CUSTOMER-LINKS-S3.md","package.json","packages/canonical-model/src/document-template-schema.ts","packages/canonical-model/src/documents.ts","packages/canonical-model/src/reader-rungs.ts","packages/compiler/src/documents.ts","packages/compiler/src/projections.ts","packages/customization/src/ai-draft-kinds.ts","packages/customization/src/customer-link.ts","packages/customization/src/targets.ts","scripts/run-matrix.sh","test/architecture/expected-red-live-target.test.ts","test/architecture/record-state-writers.test.ts","test/architecture/repository-hygiene.test.ts","test/architecture/tenant-completeness.manifest.json","test/architecture/test-lock-observability.test.ts","test/architecture/test-reachability.test.ts","test/evidence/X14-CUSTOMER-LINKS-S3.expected-red.json","test/helpers/reachability-producers.ts","test/postgres/customer-link-decisions.test.ts","test/unit/customer-decision-admission.test.ts"],"symbols":[{"path":"packages/compiler/src/documents.ts","name":"customerDecisionRefusal"},{"path":"packages/customization/src/customer-link.ts","name":"draftCustomerLink"},{"path":"apps/api/src/contact-http.ts","name":"contactHandler"}]}
```
