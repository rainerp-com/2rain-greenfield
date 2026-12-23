# CUSTOMIZE-OPEN-1 — the Customize page opens fast, first time after a go-live included

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51266147224
Branch `packet/CUSTOMIZE-OPEN-1` from `packet/BATCH-254` `27350d567`; merged again at `66bd5ac12`, which already holds the urgent fix. No migration, permission, grant, limit or dependency changed; no Critical path; no AI exception.

## Start (what exists, what is missing, the slice)
- Exists: the parse of a release's definition is remembered per exact bytes, the last eight (`normalize.ts`); the drafting service keeps compiled steps by the digest of their inputs (`sandbox-step-cache.ts`).
- Cause 1: `pairedBuilderEntity` worked out what every kind of change could be pointed at (`customizationTargets`) to read one record type's label. Every form on the page asks it: 4 times per opening on main, 5 since batch 254 (the approval form). One call takes 0.6 s with 1 owner-built type, 1.7 s with 5, 3.0 s with 10, and grows with every change kind.
- Cause 2: the refund, price rule and "Add to" forms each normalized the whole definition again, at every opening and preview; a stock preview worked out every type's stock choices to keep one.
- Cause 3: "Save draft" compiles the live release's own changes again before it compiles the new one.
- Slice: read the record types alone; keep what is worked out from one exact definition; do cause 3 while the form is filled in.

## (a) Did batch 254 make the first opening slower? Yes, by 29-59%
Definition work of one plain opening, replayed without database or browser, fresh process, seconds, first / second opening:
| owner-built types | main `b582b012b` | batch 254 `27350d567` | urgent fix `779fc4567` | final |
|---|---|---|---|---|
| 1 | 4.0 / 2.8 | 5.5 / 2.9 | 2.0 / 0.7 | 0.9 / 0.05 |
| 5 | 8.7 / 7.7 | 13.8 / 11.0 | 2.0 / 1.1 | 1.3 / 0.06 |
| 10 | 13.3 / 12.0 | 17.1 / 15.0 | 2.5 / 1.4 | 1.5 / 0.07 |
One run each while other tests ran, so single cells are rough; the count of calls (4 to 5) is exact. Batch 254, the urgent fix and the final code offer the same choices (one digest per company).
The CI failure was reproduced: with two journeys sharing 4 cores, batch 254 passed the 20 s limit on the first "Customize" after the fifth go-live; the urgent fix finished the same journey beside it (slowest opening 5.9 s).

## Clicked by the owner, alone on a quiet machine (three designs, seconds)
| step | batch 254 | final |
|---|---|---|
| Customize, blank company | 2.3, 1.9 | 0.6, 0.3 |
| Customize, first after go-live 1 / 2 | 3.6 / 4.0 | 0.4 / 0.4 |
| Customize, second after go-live 1 / 2 | 3.7 / 4.1 | 0.4 / 0.5 |
| Preview, third design | 1.9, 1.6 | 1.2, 0.8 |
| Save draft, second / third design | 8.8 / 9.9 | 5.6 / 6.5 |
Save draft inside the service, third design: 8.2 s before (2.7 live changes again, 4.0 the new change, 1.5 the rest), 5.6 s after (4.1 and 1.5). **What remains is the isolated compile of the new change: its own packet.** The blank and first-design saves are unchanged (nothing to compile again).

## What changed
1. `customizableRecordTypes` (`targets.ts`): the record types alone; `customizationTargets` uses the same function (its whole result has the same digest before and after, three companies).
2. `release-authored.ts`: a parsed release's authored projection, frozen, and the pure results worked out from it. Kept with the parsed definition itself, which is one object per exact bytes: no name, time, person, right or record in the key, and it goes when the parse goes (eight releases). A definition still being changed is never kept.
3. `lineStockTargets(source, only)`: one type's stock choices.
4. `draft-head-start.ts`, `readyToDraft`: once per live release in the ERP process, after an author's plain opening, outside the request, only while no draft is worked on. It writes nothing; a save repeats every check and finds the steps only by equal inputs.
Memory: 10 releases with 10 owner-built types: 239 MB of heap with the parses alone (as before), 257 MB with everything kept.

## Gates (sandbox PostgreSQL 16, Node 22.22.2)
- PostgreSQL, on `481444e86`: `owner-clicks-distribution` 1/1 (clicked, six designs), `starter-install` pass, `staff-refund-draft` 2/2, `staff-approval-draft` 1/1, `staff-supplier-confirm-negatives` 1/1, `customize-release-switch` pass. On `779fc4567`: `staff-approval-draft`, `staff-supplier-confirm-negatives` 1/1 each. After the last merge: `staff-approval-draft` 1/1.
- Unit core 3160/3160 (1046, 974, 1140; `language-conformance-ledger` was killed for memory beside four suites and passed alone, 24/24); `compile-perf-combined` 5/5; `customize-open` 10/10 and `draft-head-start` 3/3 (new). With every projection forced frozen, 296/296 drafting tests pass, so no drafting code writes to the shared one.
- Architecture 387/394: six reds are the matrix and lease tests that need a real docker or a non-root user, and fail the same on `27350d567`; `preflight` ran out of its time beside the unit suites and passed alone, 11/11.
- `tsc` and the production build 0 errors; eslint and prettier clean on touched files; boundaries pass; `regen-shared --check` current; `git diff --check` prints nothing. `check-records.sh` reports older packets only (report mode).

## Controls (`CUSTOMIZE-OPEN-1.expected-red.json`, all red and restored in the sandbox)
`builder-refuses-closed-type`, `go-live-seen-at-once`, `rollback-seen-at-once`, `second-company-own-offers`.

## Not verified
- Sameness is proved on the offers the page is rendered from (JSON, three companies), not on the rendered HTML; the clicked journeys read the page.
- Hosted-runner times and full CI. Clicked times with ten owner-built types (the journeys reach six); ten is measured by the replay only.

## Follow-ups
- The isolated compile of a new change (4 s; 1.3 s of it is the per-member sections). The rest of a save, 1.5 s, is reading and parsing releases.
- The AI drafter and the terminal still read `customizationTargets` whole: 3 s with ten types, once per request.
- "Enter other units" (`apply/item-flow.ts`) also reads it whole on preview.

## Test it yourself
1. `node --import tsx scripts/dev/customize-open-timing.ts` (10 seconds): prints each part of an opening for 1, 5 and 10 types.
2. By hand: make a record type live, open a location, press Customize: the page is there at once. Fill in a form for a few seconds, Save draft: about 6 s instead of 9.

## Decisions
- No preparing of the page on an ordinary page: the first opening after a go-live already takes 0.4 s, and it would cost every author's record page.
- The head start costs about 3 s of one core after a go-live, also when the author then saves nothing. **After a restart of the ERP the first opening compiles every live change again** (8 s for five here). BATCH-257: with more than 32 live changes (what the step store holds) it is skipped, and one that failed is not tried again for that release and is logged once.
- Edits in other lanes' files, minimal: `staff-approval-draft.ts`, `staff-design-draft.ts`, `staff-refund-draft.ts`, `record-additions.ts`, `booked-record-draft.ts` (one call each).

```record-claim
{"schemaVersion": "northstar.record-claim/v1", "packet": "CUSTOMIZE-OPEN-1", "base": "66bd5ac12b91ff683418b872f9ea4610e9f4d7a7", "head": "d055a3b376c0db4bda6b9249d76c0f971ec2f8c2", "changedPaths": ["apps/api/src/draft-head-start.ts", "apps/api/src/pilot-composition-root.ts", "apps/api/src/staff-drafting.ts", "package.json", "packages/canonical-model/src/index.ts", "packages/canonical-model/src/normalize.ts", "packages/customization/src/booked-record-draft.ts", "packages/customization/src/document-generation-draft.ts", "packages/customization/src/index.ts", "packages/customization/src/line-stock-draft.ts", "packages/customization/src/line-stock.ts", "packages/customization/src/linked-document-draft.ts", "packages/customization/src/record-additions.ts", "packages/customization/src/release-authored.ts", "packages/postgres-provider/src/customization-service.ts", "packages/postgres-provider/src/staff-approval-draft.ts", "packages/postgres-provider/src/staff-design-draft.ts", "packages/postgres-provider/src/staff-field-preview.ts", "packages/postgres-provider/src/staff-refund-draft.ts", "scripts/dev/customize-open-timing.ts", "test/architecture/repository-hygiene.test.ts", "test/evidence/CUSTOMIZE-OPEN-1.expected-red.json", "test/helpers/reachability-producers.ts", "test/unit/customize-open.test.ts", "test/unit/draft-head-start.test.ts"], "symbols": [{"path": "packages/customization/src/targets.ts", "name": "customizableRecordTypes"}, {"path": "packages/customization/src/release-authored.ts", "name": "releaseAuthored"}, {"path": "packages/customization/src/release-authored.ts", "name": "oncePerRelease"}, {"path": "apps/api/src/draft-head-start.ts", "name": "draftHeadStart"}]}
```
