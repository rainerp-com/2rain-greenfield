# STAFF-DRAFTS-1 — signed-in drafting on the ERP's runtime login, reviews prepared by the staff worker

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/arpabove/arp/actions/runs/50626026152
Branch `packet/STAFF-DRAFTS-1` from `origin/packet/STAFF-DRAFTS-DESIGN-1` at `9afe94553`. Vertical A (P1+P2) of `docs/execution/designs/STAFF-DRAFTS-DESIGN-1.md`, option B with review R1-R6 (design §6 says what was built). Migration 0204 (provisional), shard `postgres-140` (provisional). Stops: none.

## Before / missing / built / left
- Before: `staff erp` composed no draft screen (`pilot-composition-root.ts:163-200`); only the test fixture drafted, on an installer-derived writer; submit ran in-process and inserted the preparation on runtime (`customization-service.ts:3205-3252` at base); runtime could insert any preparation with a NULL patch id (R1).
- Missing: a drafting service without installer logins, a submit that does not need them, and one inserter of reviews that `erp` cannot reach.
- Built (generic, every owner-built record): `openStaffDraftingService` (runtime URL + release files only; `StaffDraftingConnection` has no admin, materializer or module pool; any installer step refuses `CUSTOMIZE_DRAFTING_ONLY`). `staff erp` composes the field, refund and role screens with it (`STAFF_ERP_DRAFTING=off` leaves them out). Send for review calls `platform.staff_request_customize_review` (session-bound); the worker's pass ends with `prepareRequestedReviews`, which hands the preparation and receipt rows to `platform.staff_insert_review_preparation` (verifier only). Status, withdraw and the role holder count are session-bound functions. NOTIFY on `northstar_staff_review_requests`, empty payload, poll kept, at most one early pass per 3 s.
- Left (vertical B): working set, rebase on stale, owner withdraw, generic Customize screen, R8 SQL allow-list over change sets, per-request status on the three screens.

## Claims
1. `erp` drafts, previews and requests on `north_star_runtime` alone; in pilot runtime cannot insert a preparation or receipt, call a worker function or read the request table (R1, R4).
2. Only the worker makes a review visible, and in that transaction SQL re-checks claim age (15 min), account active, session family not revoked (idle expiry does not cancel), `customize_author` now, sole own patch, live base, rows naming base/candidate/generation, role delegation (R3).
3. The worker re-admits the stored patch (R2, form in design §6) and admits the candidate itself; one the runtime login admitted first is refused (R6).
4. One request never ends a pass: own try/catch, three attempts, refusals as closed codes; orphan storage is retired next pass; the release lock is waited for at most 10 s (erp) / 30 s (worker) (R5).
5. A worker-inserted review is refused to its author and offered to another approver (0092 unchanged).

## Traced (review "not traced")
- Approval re-renders the diff: yes, `release-approval-service.ts:259-290` refuses a mismatch; a forged text was still read first.
- Orphan storage: nothing retired one before; now `staff_review_generations_to_release` + `#retireGeneration` (PREPARED -> EXPIRED). An orphan not owned by a request still blocks storage reviews until it expires (23 h).
- Activation re-checks approval/preparation/receipt/admission/storage joins and lineage, not semantic verification: hence R6.

## Controls (test/evidence/STAFF-DRAFTS-1.expected-red.json, 7 new)
`runtime-cannot-insert-preparation` (red shows the reviewer reading "Fixes a typo in the invoice footer."), `review-request-author`, `review-request-grant-lost`, `review-request-session-revoked`, `withdrawn-review-offered`, `worker-trusts-runtime-admission`, `drafted-by-another`. Re-pointed, not weakened (the in-process submit they guarded is gone): 13 entries of BUILDER-AI-REVIEW-1, BUILDER-DOCUMENT-1, BUILDER-LINE-REFERENCE-1, BUILDER-PENDING-1, BUILDER-REVIEW-1, BUILDER-SUPPLIER-CONFIRM-1, ROLE-PUBLISH-SIGNED-1 (two claims reworded to the R5 recovery); 5 terms controls moved from 0195 to 0204 (same text).

## Gates
typecheck clean (NODE_OPTIONS=--max-old-space-size=5120); eslint and prettier clean on touched files; `regen-shared --check` current; expected-red validate OK (4167 entries, 371 manifests). Unit/architecture: staff-services, record-state-writers, pilot-identity-boundary 15/15; tenant-completeness 8/8 (request table classified); expected-red-live-target 13/13. PostgreSQL (sandbox, Node 22.23.5; PG 16): `staff-review-requests` 1/1 (440 s, new); `staff-field-preview` 5/5 (cut test rewritten to R5 recovery); `staff-published-assignment` 3/3; `staff-guided-refund-review` 2/2; `staff-supplier-confirm-negatives` 1/1 (step 2 now expects the P2 refusal); `staff-refund-publication` 1/1; `application-grants` 4/4 (two pilot removals added). Schema: the raw sandbox snapshot passes `check:schema`; the committed one keeps the two `attest_booking_approval` overloads in committed order (sandbox collation sorts them apart, as BANK-RECONCILIATION-1 found): regenerate on CI. Controls run with `test/helpers/expected-red.mjs run` (fake-docker PATH), each MUTATION_RED and restored green: 7/7 new, 13/13 re-pointed, 5/5 moved. Declared message changed where a second layer now fires first: `builder-review-author` (the worker's author check), `storage-change-prepared-without-storage` (the 0195 terms hide the field); `supplier-confirm-other-author` points at the draft-time author check.

## Measured (ruling 4)
`erp` RSS with modules loaded 348 MB, with the release parsed for drafting 551 MB: +203 MB (budget 500). Compiles run in a forked child; one compile at a time, queue 4, then `CUSTOMIZE_DRAFT_BUSY`.

## Test it yourself
1. Install PostgreSQL as in the brief, then `PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/staff-review-requests.test.ts` (about 10 min): drafts, requests, worker passes, refusals, withdraw, the R1 forgery refused, a cut recovered, a field approved and made live.
2. `... test/postgres/staff-refund-publication.test.ts`: a refund drafted on the Customize screen, sent for review, approved by another person, live.
3. In a pilot deployment: sign in as an author, open a record's Customize, preview and save a field, Send for review. "Sent for review" appears; within seconds (or 30 s) it is on another person's Decisions. The message also says you cannot approve your own change and that, if nobody else can yet, the owner names a reviewer first.

## Decisions (one line each)
- Withdrawn requests leave Decisions through one predicate in a copy of the 0195 terms (0204); vertical B builds on 0204.
- Change sets are re-admitted by the replay matchers, not by `#admitChange` (their members carry server IDs).
- Role delegation at preparation is SQL only (the TS pre-check was dropped so the control is single-point).
- The "no reviewer yet" sentence is static on the sent message; the per-request `reviewer_available` read exists for B's screen.
- AI-employee drafting: any non-session context reaches the pilot-refused patch insert (tested); no model key in `erp`.
- In-process `prepareStaffReview` deleted; the fixture's `review.prepare` is request + the worker's pass.

## Not verified
Full CI (no workflow dispatched, per brief); Node 22.22.2 (the sandbox ran 22.23.5; no digest test was touched); the ~30 other browser suites that use the drafting fixture (only those named in Gates ran); the `staff services` supervisor end to end with real processes; non-superuser installer ownership of the FORCE-RLS preparation tables from the definer function (tests run as superuser, as every existing definer test does).

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"STAFF-DRAFTS-1","base":"9afe94553063e48e6ae9a3c7782b3434c1723117","head":"6fb4a462834634bb9a319cdbc85571c0b5ff184e","changedPaths":["apps/api/src/pilot-composition-root.ts","apps/api/src/staff-decisions.ts","apps/api/src/staff-drafting.ts","apps/api/src/staff-main.ts","apps/api/src/staff-publisher.ts","apps/web/src/message-catalog.ts","db/migrations/0200_staff_review_requests.sql","db/schema.snapshot.json","docs/execution/designs/STAFF-DRAFTS-DESIGN-1.md","packages/postgres-provider/src/composed-application-runtime.ts","packages/postgres-provider/src/customization-service.ts","packages/postgres-provider/src/request-context.ts","packages/postgres-provider/src/staff-field-preview.ts","packages/postgres-provider/src/staff-refund-draft.ts","packages/postgres-provider/src/staff-role-draft.ts","test/architecture/expected-red-live-target.test.ts","test/architecture/tenant-completeness.manifest.json","test/evidence/BUILDER-AI-REVIEW-1.expected-red.json","test/evidence/BUILDER-DOCUMENT-1.expected-red.json","test/evidence/BUILDER-LINE-REFERENCE-1.expected-red.json","test/evidence/BUILDER-PENDING-1.expected-red.json","test/evidence/BUILDER-REVIEW-1.expected-red.json","test/evidence/BUILDER-SUPPLIER-CONFIRM-1.expected-red.json","test/evidence/ROLE-PUBLISH-SIGNED-1.expected-red.json","test/evidence/STAFF-DRAFTS-1.expected-red.json","test/helpers/staff-browser-fixture.ts","test/postgres/application-grants-by-mode.tsv","test/postgres/staff-field-preview.test.ts","test/postgres/staff-review-requests.test.ts","test/postgres/staff-supplier-confirm-negatives.test.ts"],"symbols":[{"path":"apps/api/src/staff-drafting.ts","name":"openStaffDraftingService"},{"path":"apps/api/src/staff-drafting.ts","name":"oneAtATime"},{"path":"packages/postgres-provider/src/customization-service.ts","name":"StaffDraftingConnection"},{"path":"packages/postgres-provider/src/customization-service.ts","name":"STAFF_REVIEW_REFUSAL_CODES"},{"path":"packages/postgres-provider/src/customization-service.ts","name":"StaffReviewSubmit"},{"path":"packages/postgres-provider/src/composed-application-runtime.ts","name":"scopeIdentitiesFor"},{"path":"packages/postgres-provider/src/composed-application-runtime.ts","name":"clientRowWriter"},{"path":"packages/postgres-provider/src/request-context.ts","name":"callStaffReviewFunction"}]}
```
