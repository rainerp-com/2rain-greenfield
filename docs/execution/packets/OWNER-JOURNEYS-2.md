# OWNER-JOURNEYS-2 — Both from-blank journeys run on the owner's own reviewer and the deployed staff worker

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/arpabove/arp/actions/runs/50594610357
Base `b8c587ad3` (origin/claude/fix-245). Branch `packet/OWNER-JOURNEYS-2`. Test and helper files only: no production code, no migration, no permission or grant added or widened, no Critical file.

## Debts -> the product path that replaces them

| Debt | Now | Product path (or what is missing) |
|---|---|---|
| fixtureSeedsFirstLocation | retired | The Location form (`surface.location_form`) under the install seat's `location_create` (0192). Nothing to build: the owner already could. Helper `createLocation` (`test/helpers/staff-preview-client.ts`). |
| operatorMakesReviewerEligible | retired | The owner's passkey decision "Name design reviewer · appoint" on the identity `/decisions` page (`0192_staff_owner_seat.sql:168-195`). |
| serviceAppliesReviewerDecision | retired | `runDecisionVerifier` in `runStaffWorkerPass` (`apps/api/src/staff-decisions.ts:647,662`), run by `staff services` -> `staff worker` (`apps/api/src/staff-main.ts:30,138`) on its own verifier and publishing logins. |
| serviceActivatesApprovedRelease | retired | `runApprovedActivations` (`staff-decisions.ts:323`) -> `activateApprovedAttempt` (`packages/postgres-provider/src/customization-service.ts:3447`), same worker process. |
| serviceMaterializesApprovedStorage | retired | Storage is prepared inside that go-live, on the materializer login (OWNER-ACTIVATION-1 choice 8). |
| fixtureFabricatesReviewer | retired | An invited person enrols and signs in (neither journey used it; now refused if reached). |
| operatorGrantsPublishedPermission | retired | The seat re-sync on each verified design (OWNER-SEAT-1 claim 1); the journeys now only read that the seat holds each permission. |
| serviceSendsOwnerCommand | stays: gap | Missing: signed-in controls the journeys can use for line records, stock take and issue, invoice generation and the receipt's stock posting, and an issue preview read from the page instead of the gateway (follow-up 1). |
| fixtureHostsStaffDraftWriter | NEW: gap | `staff erp` (`staff-main.ts:339`) gives the ERP no `draftStaffPreview`/`prepareStaffReview`, so Save and Send for review exist only where the test hosts the installer-owned writer. STAFF-DRAFTS-DESIGN-1 designs it. |

**The hosting company's job, staying by design (not gaps):** `operatorInstallsTenantWithCompany` (the hosting company creates the tenant and its company) and `operatorInvitesFirstOwner` (the attended invitation of the very first owner). Both stay in the scoreboard so the exact assertion keeps naming them; `HOSTING_COMPANY_STEPS` lists them apart.

**Follow-ups.** 1. `serviceSendsOwnerCommand` is used in both journeys by `staffStockCommands` (party, bill, bill line, order, order line, open), `staffBillingCommands` (stock take and issue, the expected issue preview in `issueThroughForm`), `staffIssuedInvoice`, `storePostedReceipt` and `publishSupplyForSale`. The generic record form already serves header records (`createMaterial`, `createLocation`); retiring the debt needs every use gone in both journeys. 2. The draft writer (STAFF-DRAFTS-DESIGN-1).

## Claims

1. Both journeys start blank (`blank: true`). The owner enrols and signs in, creates the first location on its form, and invites "Design reviewer", who enrols and signs in in a separate browser context as a different principal. The owner names them by passkey; the spawned `staff services` (`STAFF_SERVICES=worker`) applies it (latest eligibility event `true`).
2. For each of the 4 designs per journey the reviewer confirms in their browser; the test only waits until the worker stored an approval for that proof by that reviewer with a `SWAPPED_VERIFIED` receipt, then checks the served release is the reviewed candidate. No test call to activate, the decision verifier, the storage worker or a decision apply.
3. Scoreboard, exact in both: `operatorInstallsTenantWithCompany`, `operatorInvitesFirstOwner`, `serviceSendsOwnerCommand`, `fixtureHostsStaffDraftWriter`. Seven debts moved to `RETIRED_FROM_BLANK_DEBTS`.
4. A retired shortcut reached in a from-blank journey fails ("a retired from-blank shortcut was used: <name>", `DebtLedger.record`). `planGrant` writes nothing in a journey. Batch 246 (review M1): the in-process worker pass (`review.activations`) records both retired steps it performs, and `review.draft` and `review.draftByAi` record `fixtureHostsStaffDraftWriter`.
5. The reviewer is never the author: the owner, an eligible approver since install, is refused a review of their own first design ("decision requires a separate approver"); each approval asserts approver != author and `assertReviewerApprovals` reads it back.
6. The purchase helper no longer revokes and restores owner seat rows when its probes are off.

## Controls (`test/evidence/OWNER-JOURNEYS-2.expected-red.json`)

`purchase-hidden-owner-command`, `sale-hidden-draft-writer` (an unretired shortcut used without being recorded), `sale-revives-seeded-location` (a retired shortcut reused), `purchase-author-reviews-own-design` (0092 maker and author bar removed). Re-pointed, same names: FROM-BLANK-JOURNEYS-1 `purchase-hidden-reviewer-eligibility` -> the first-owner invitation, `sale-hidden-first-location` -> the tenant install (their old targets are retired).

## Gates (in lane, sandbox PostgreSQL 16 and Chromium, Node 22.23.5)

- `tsc --noEmit` (5120 MB): 0 errors. ESLint and Prettier on the 11 touched test, helper and manifest files: clean.
- PostgreSQL: `from-blank-sale` 1/1 (386 s) and `from-blank-purchase` 1/1 (373 s), run side by side; each passed three more times as the restored runs of the controls below.
- Older tests sharing the edited helpers (operator reviewer path, inflow probes, `planGrant` restore): `staff-receipt-payable` 1/1 (435 s), `staff-deposit-settlement` 1/1 (360 s).
- `regen-shared --check`: current (CLASSIFIED 1359 -> 1360). `expected-red validate`: OK (4164 entries, 371 manifests).
- Expected-red: OWNER-JOURNEYS-2 4/4 and the two re-pointed FROM-BLANK-JOURNEYS-1 entries 2/2 reproduced red and restored green, each red on its stated message.
- Not run: full CI and any hosted runner (none dispatched); the other PostgreSQL files that share the edited helpers; the Node 22.22.2 pin (sandbox has 22.23.5; no digest test touched).

## Test it yourself

1. Install PostgreSQL as the lane brief says, then `PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/from-blank-sale.test.ts`. About 6-7 minutes; it prints `ok 1` and the seconds per phase.
2. Same for `test/postgres/from-blank-purchase.test.ts`.
3. Read `assertDebts([...])` at the end of each file: four steps remain, two of them the hosting company's. Add `'serviceActivatesApprovedRelease'` back to the list and the run fails: nothing in the journey goes live except through the worker process.

## Decisions

- One long-lived `staff services` worker for the whole journey (the deployment's shape), not a `staff activations` process per design: one start, and the test sends it nothing.
- All browsers share 127.0.0.1, so they share the identity service's decision-request allowance (30 in 15 minutes per source). The first run spent it with extra HTTP checks (403 on the third design). The journey's own requests stay under it; the extra checks now read the identity service directly. Limit unchanged.
- The competing second proof the retired service step exercised is not repeated here; it stays in the older journeys that still use `inviteReviewer`.
- The fixture keeps the retired shortcuts for older tests; only a from-blank ledger refuses them.
- Edits outside the topic: `staff-browser-fixture.ts` (draft-writer recording, one point), `staff-fresh-inflow.ts` and `staff-customer-credit.ts` (skip activate when the worker already did), all minimal.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"OWNER-JOURNEYS-2","base":"b8c587ad38a7f4c29eb18e35db430eeaa8298780","head":"9f6687fbd56a78e2ae0ffc12f894e25d75513929","changedPaths":["test/architecture/expected-red-live-target.test.ts","test/evidence/OWNER-JOURNEYS-2.expected-red.json","test/evidence/from-blank-journeys-1.expected-red.json","test/helpers/from-blank-debts.ts","test/helpers/staff-browser-fixture.ts","test/helpers/staff-customer-credit.ts","test/helpers/staff-fresh-inflow.ts","test/helpers/staff-passkey-review.ts","test/helpers/staff-planning-session.ts","test/helpers/staff-preview-client.ts","test/helpers/staff-worker-process.ts","test/postgres/from-blank-purchase.test.ts","test/postgres/from-blank-sale.test.ts"],"symbols":[{"path":"test/helpers/from-blank-debts.ts","name":"FROM_BLANK_DEBTS"},{"path":"test/helpers/from-blank-debts.ts","name":"RETIRED_FROM_BLANK_DEBTS"},{"path":"test/helpers/from-blank-debts.ts","name":"HOSTING_COMPANY_STEPS"},{"path":"test/helpers/from-blank-debts.ts","name":"DebtLedger"},{"path":"test/helpers/from-blank-debts.ts","name":"fixtureHostsStaffDraftWriter"},{"path":"test/helpers/staff-worker-process.ts","name":"startStaffWorkerProcess"},{"path":"test/helpers/staff-passkey-review.ts","name":"inviteNamedReviewer"},{"path":"test/helpers/staff-planning-session.ts","name":"ownerOnlySession"},{"path":"test/helpers/staff-planning-session.ts","name":"planGrant"},{"path":"test/helpers/staff-preview-client.ts","name":"createLocation"}]}
```
