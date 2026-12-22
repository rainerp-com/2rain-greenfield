# STAFF-PUBLISH-SET-1 — several saved designs, one review, one go-live, by clicking

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Branch `packet/STAFF-PUBLISH-SET-1` from `origin/packet/BATCH-251L` `cacd284d7`. No migration, permission, grant, limit or AI exception. No §4 Critical path edited, but it decides what a release may contain: independent review owed.

## Start (what exists, what is missing, the slice)
- Exists: a `changeSet` of up to 100 members publishes as one release (`patch.ts`, PUBLISH-SET-1); the staff worker reviews one saved change at a time (`#prepareRequest`) and rebuilds it from its choices (`matchesLinkedDocument`, `matchesCustomerCreditRefund`).
- Missing, checked on the base: no signed-in form for a set; a flat set of two designs matches neither matcher (`KIND_NOT_ADMITTED`); a second design could not even be drawn on a first one that is not live, because the Builder offers only live record types.
- Slice: a saved set says which run of its members is which saved design (`designs` on `changeSet`); every reader rebuilds each design with the matcher a single design must pass, on the application the ones before it leave. Any design the signed-in Builder saves can travel, so nothing is specific to an industry.
- Left as follow-ups: listed below.

## What was built
1. **Customize, "Your saved designs"**: the author's own newest saved designs that are not out for review, each with a box and *Build on …*. *Build on* opens the same forms on the application that design leaves; the new design is saved with it.
2. **Review together**: saves the set, shows its designs in order, its detected effects and the reviewer's text word for word, then *Send these N designs as one review*.
3. **Decisions**: the row reads "Source requests, Arrivals: 2 designs in one review"; the review lists every design in order, read from the terms the reviewer signs, above the release diff. One approval, one release.
4. **Admission** (`designSetRefusal`), asked when the set is saved, when it is sent and by the staff worker before it prepares anything: each design is the author's own row, saved in the Builder on the live application, byte for byte the same, the newest of its name, and passes `matchesStaffDesign`.
5. **A design saved again** withdraws the author's undecided review of every set holding the old one, in the transaction that saves it (the existing withdraw function).
6. Author's rights: Customize author is checked by the existing SQL at request and preparation; the reads of what every design links to are asked again on the live gateway before saving and sending. The two-person rule and sole-owner exception are the untouched SQL of 0207/0209.

## Claims a reader can test
| Claim | Where |
|---|---|
| Not admissible alone → not in a set (loose change, staff role) | `designSetProblem`; `staff-design-set` step 3 |
| Somebody else's design → refused on the page and at the service | `designSetRefusal`; step 4 |
| Changed design → review withdrawn, not offered; the worker refuses a forged request | `withdrawStaleSets`, `#prepareRequest`; step 2 |
| Lost read → refused | `designSetReadable`; step 5 |
| Whole or not at all: one fence step, one approval, both types live | `staff-design-set-live` |
| Clicked: request, arrival built on it, one review, both used, 5 received at CAD 4 | `owner-clicks-set` |

## The wait (sandbox, 4 cores, the two journeys side by side, one run each)
The same two designs. One each: ready after 66.7 and 67.9 s, live 11.4 and 6.7 s after that: **152.7 s**, and the second can be drawn only once the first is live. Together: ready after 71.4 s, live about 9 s later: **about 80 s**. *Review together* adds one compile (about 18 s) before sending. One run each, so read it as "about half", not as a precise figure.

## Controls (`STAFF-PUBLISH-SET-1.expected-red.json`)
All seven run red and restored in the sandbox: `design-set-member-not-sendable-alone`, `design-set-half-in-the-release`, `design-set-somebody-elses-design`, `design-set-earlier-version`, `design-set-reads-not-asked-again` (unit); `design-set-changed-design-still-approvable`, `design-set-worker-does-not-ask` (PostgreSQL). Re-pointed `builder-save-reviewed-field`: red and restored.

## Gates
PostgreSQL 16, Chromium, Node 22.22.2, each file run by itself:
- New, on the final code: `owner-clicks-set` 1/1, `staff-design-set` 1/1, `staff-design-set-live` 1/1.
- Regression, 1 run each, all green: `owner-clicks-purchase`, `owner-clicks-second-approver`, `staff-field-preview`, `staff-review-requests`, `staff-review-recovery`, `staff-refund-draft`, `staff-sole-owner-approval`, `staff-signin`, `staff-supplier-confirm-negatives`, `publish-set`. The first ones ran before a type-only move between two web files (`StaffDesignSetResult`).
- `design-set` 9/9 (unit). Unit core: 2946 of 2946 (967, 896, 1083). Integration 466 of 468, 0 failed, 2 skipped. Contract file 87/87.
- Architecture (hygiene, live targets, reachability, boundaries, first-party) 87/91: the four reds need a real docker.
- `tsc` and the build config 0 errors; eslint and prettier clean on touched files; `regen-shared --check` current; `check:boundaries`, `check:app-release` OK; expected-red validate OK (4882 entries). `check:language-coverage` needs a full CI run's evidence and was not run.

## Not verified
Full CI, hosted times, database peak size (the new files use the staff fixture's volume), the sale journey, the pages at a narrow width, a set of more than two designs through PostgreSQL (unit only), a second person approving a set (the SQL is unchanged; the live test uses a separate approver).

## Gaps and follow-ups
- **Decisions has no "refuse"** for any design (`staff_decision_kinds`: customize allows approve only): a set is approved whole, withdrawn by its author, or lapses. The brief's "refuses it whole" needs a migration and an owner decision.
- A staff role stays alone: the SQL checks its delegation and counts its holders only for a role sent alone. An assistant's draft must first be saved in the Builder.
- A refund or a role cannot be built on a saved design; the refund form is hidden there. A saved refund can be ticked.
- Saving again the exact bytes of an older version reuses that row, which then still counts as older; send it alone.
- The worker's refusal of a stale set shares the closed code `STALE`; its sentence now also says "or a design it holds".

## Test it yourself
1. Install PostgreSQL as the lane brief says; set `ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu`.
2. `PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/owner-clicks-set.test.ts` (about 5 minutes) prints the time from *Review together* to both live.
3. By hand: Customize, save a record with lines, press *Build on* it, link a second record to the first, Save draft; back on Customize tick both, *Review together*, send, approve once.

## Decisions
- "Admissible alone" is judged on the state the earlier designs of the set leave; otherwise no design could use another.
- The order is the order of saving, never chosen. At most 8 designs a set.
- The reviewed text stays exactly the release diff: the approval service re-renders and refuses anything else. The list of designs is shown beside it.
- The AI drafter needs nothing new: a set holds saved designs and adds no kind of change; it cannot write `designs`.
- Other lanes' files, small edits: `customization-service.ts`, `staff-field-preview.ts`, `component-registry.ts`, `surface-runtime.ts`, `app-server.ts`, `staff-identity*.ts`. `BUILDER-SAVE-1` control re-pointed, same mutation. Shards 189-191 are provisional.

```record-claim
{"schemaVersion": "northstar.record-claim/v1", "packet": "STAFF-PUBLISH-SET-1", "base": "cacd284d75e0714d6a2b90c84a9d6dff62f288b3", "head": "1c00434317a5c72e49be3a329e672215365f9be3", "changedPaths": [".github/workflows/ci.yml", "apps/api/src/pilot-composition-root.ts", "apps/api/src/staff-identity-http.ts", "apps/api/src/staff-identity.ts", "apps/web/src/app-server.ts", "apps/web/src/component-registry.ts", "apps/web/src/customize-screen.ts", "apps/web/src/staff-design-set-screen.ts", "apps/web/src/surface-runtime.ts", "docs/execution/packets/STAFF-PUBLISH-SET-1.md", "package.json", "packages/customization/src/design-set.ts", "packages/customization/src/index.ts", "packages/customization/src/patch.ts", "packages/postgres-provider/src/change-title.ts", "packages/postgres-provider/src/customization-service.ts", "packages/postgres-provider/src/staff-design-set.ts", "packages/postgres-provider/src/staff-field-preview.ts", "packages/postgres-provider/src/staff-refund-draft.ts", "scripts/run-matrix.sh", "test/architecture/repository-hygiene.test.ts", "test/evidence/BUILDER-SAVE-1.expected-red.json", "test/evidence/STAFF-PUBLISH-SET-1.expected-red.json", "test/helpers/owner-clicks-designs.ts", "test/helpers/reachability-producers.ts", "test/helpers/staff-design-set.ts", "test/postgres/owner-clicks-set.test.ts", "test/postgres/staff-design-set-live.test.ts", "test/postgres/staff-design-set.test.ts", "test/unit/design-set.test.ts"], "symbols": [{"path": "packages/customization/src/design-set.ts", "name": "designSetProblem"}, {"path": "packages/customization/src/design-set.ts", "name": "matchesStaffDesign"}, {"path": "packages/customization/src/design-set.ts", "name": "composeDesignSet"}, {"path": "packages/postgres-provider/src/staff-design-set.ts", "name": "designSetRefusal"}, {"path": "packages/postgres-provider/src/staff-design-set.ts", "name": "withdrawStaleSets"}, {"path": "packages/postgres-provider/src/staff-design-set.ts", "name": "staffDesignSet"}]}
```
