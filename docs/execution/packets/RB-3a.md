# RB-3a · One report authorization for every caller, field permissions for every offered field, reports never write

Status: AMENDED (fix round done; full CI rides a train)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/48907526544
Branch `packet/RB-3a` from `origin/packet/TRAIN-3` `5ea65f0fd`; main `c42d0f10` merged in at the fix round. Design: `docs/design-notes/REPORT-BUILDER.md` (on `packet/REPORT-BUILDER-DESIGN`), design read amendments 7, 8 and 22 and the orchestrator ruling. No migration, no rung, no Critical path in the §4 pathspecs; authorization code (`semantic-query-gateway.ts`, `report-authorization.ts`) and policy bindings (`serving-gateways.ts`) are permission code, so a Critical read is owed. Stops: none.

## Claims
1. `#authorizeReport` is split: `SemanticQueryGateway.authorizeReportBody(view, report, company, exporting, queryPermission)` is the one authorization; the released caller passes its report's own query grant. Fix round: the grant is a REQUIRED `string` (omitting it or `null` is a type error; at run time a missing, null or empty grant throws `ReportGrantMissingError`, so the released run is withheld). The dependency list is one pure function, `reportDependencies` (`packages/runtime/src/report-authorization.ts`). No released-report behaviour changes (REPORTS-1 controls re-pointed and reproduced, below).
2. A run, its listing (`previewReport`) and its file need the report permission of EVERY field the body reads: dimensions, filters, measures (approved ones as resolved), stored operands and columns (`reportBodyFields`). A stored body whose operand list omits a filter field still requires it (L2).
3. Grants are live per page: page 2 after a revocation is withheld; a decision answered at another policy epoch than the view's is withheld (L10).
4. A file additionally needs the export grant.
5. Restricted link groups hold for `grouped-report/v3` and every later version (`restrictedLinksSupported`); a v4 group-only hidden link is one Restricted group (its join gets no plan, so `FALSE`), never joined open; a hidden link that also supplies a filter withholds the whole report.
6. Card and AI paths: `invoke` (erp_query, list cards) and `invokeAggregate` (sum/count cards) refuse a report query ID (`NO_SUCH_REGISTERED_QUERY`); report data is reachable only through `authorizeReportBody`, except the aging report (open-item read model) served by `invokeGrouped`, which is authorized by `authorizeOpenItemDetail` (its own list and field checks).
7. D3 (amendment 8): a report-field permission binding exists for every field any report source offers, not only released operands; already-bound fields keep the identical binding; nothing unoffered (confidential, restricted, not reportable) is bound; staff roles (granted application permissions only) gain nothing; every offered source's list read is itself bound. Offers are memoised by release content hash (`releaseReportOffers`, carries no grant).
8. I0 (amendment 22): every report fact read -- the grouped report (`executeGrouped`) and, from the fix round, the aging report (`executeOpenItemDetail`, before: the same READ ONLY trusted read through plain `withReadSnapshot`) -- runs in `withReportReadSnapshot`, a READ ONLY REPEATABLE READ snapshot; a write sent through it fails at the database (25006) where the same write outside it commits. The report's only write stays its export receipt, through the trust path.

## Decisions (one line each)
- TRAIN-8 (integrator, confirm ruling): the already-bound field's role set is compared with a stored before-list (control `rb3a-bound-field-roles-stored`); a staff report read is sealed READ ONLY, database test + control `rb3a-staff-report-read-only`. Merge condition (2): RB-1 rides TRAIN-9 (parallel); whichever of TRAIN-8/TRAIN-9 lands second adds RB-1's v4 `columns` axis field and its via to report-authorization's permission list, with a test.
- The field set is the union of choices, operands and columns, so RB-3b's stored bodies are never trusted to list their own dependencies.
- No null entry (fix round, ruling 1): RB-3b's saved caller passes its own grant; RB-3a ships only the released caller.
- D3 default grant (a new field granted to every role that reads its list) is owed by RB-3b; today a newly bound field goes only to list readers (local-demo roles) and no staff role (fail closed); the role-set test pins both.
- Offer build throws `ReportOfferBuildError` (release hash + surface), not memoised; release verification does not build offers (Critical path untouched).
- MERGE CONDITION (ruling 2): whichever of RB-1 and RB-3a lands second routes RB-1's v4 `columns` axis field and its via through `reportBodyFields` and `otherPaths`, keeps one "link groups" predicate, and adds a v4-axis case to `report-authorization.test.ts`.
- Report field permission IDs keep `reportColumnPermission` (also used by SQL in 0124): a lifecycle `derived_state_field` maps to its own ID; unchanged (filed).
- Card and AI claims are plain tests (no new code decides them; G-REPORT and report-backed cards are RB-7 and RB-9).
- New PostgreSQL file in shard postgres-1 (330 s + 10 s estimate; 1.7 s locally).

## Controls (`test/evidence/RB-3a.expected-red.json`, all reproduced locally)
- `rb3a-every-field-permission` (drop field permissions) -> claim 2: L1, L2, L10 red.
- `rb3a-filter-field-from-choices` (drop `body.filters` from the field set) -> claim 2 (short stored body).
- `rb3a-live-epoch` (drop the epoch comparison) -> claim 3.
- `rb3a-export-grant` (drop the export grant) -> claim 4.
- `rb3a-restricted-v3-or-later` (`>= 3` -> `=== 3`) -> claim 5 (v4 group-only).
- `rb3a-link-supplying-filter-required` (no other paths) -> claim 5 (hidden link with a filter).
- `rb3a-offered-field-bindings` (offered fields dropped) -> claim 7.
- `rb3a-report-read-only` (`BEGIN ... READ ONLY` -> without) -> claim 8.
- Re-pointed at `report-authorization.ts`, same mutation: `REPORTS-1-s1#reports-hidden-operand`, `REPORTS-1-s2#reports-s2-link-grant`, `#reports-s2-measure-grant` (results under Gates).
- Fix round: `rb3a-released-own-grant-passed` (released caller passes `null`) + `rb3a-own-grant-required` + `rb3a-own-grant-refused-by-name` -> claim 1; `rb3a-list-grant`, `rb3a-hidden-link-epoch`, `rb3a-link-dimension-field`, `rb3a-measure-via-required` -> claims 2, 3, 5 (review finding 4); `rb3a-aging-read-only`, `rb3a-grouped-read-only` -> claim 8; `rb3a-d3-list-readers` -> claim 7 (role sets); `rb3a-offer-refused-by-name` -> finding 6.
- No mutation removes a SQL fragment, so no bound `$n` is orphaned.

## Gates
Fix round, code tip `881988c0d` (main `c42d0f10` merged in, no conflict; PostgreSQL 16 via the sandbox recipe, Node 22):
- typecheck, eslint, prettier green; `regen-shared` nothing to regenerate; `check-expected-red` validate OK (1931 entries).
- `test:unit` 1558/1559: the one red, `record-import-task` "import controls each identify one live production target",
  was EXPECTED_RED_TREE_NOT_FROZEN from this record's uncommitted edit; 5/5 alone on the clean tree.
- `rental-customize-discovery` alone 52/52 (94 s file wall; every isolated compile inside the unchanged 90 s limit).
- `semantic-gateways` integration 52/52. Unit: `report-authorization` 13/13, `report-field-bindings` 4/4.
- PostgreSQL: `report-read-only` 2/2, `open-item-accounts` 10/10 (aging now in `withReportReadSnapshot`),
  `report-company-reader-invoice-report` 1/1 (after fetching history), `report-analysis` 1/1, `report-v2-provider` 1/1, `report-reader-bounds` 1/1.
- Schema snapshots: regenerated locally, fresh-tenant identical; `db/schema.snapshot.json` differed only by the order of the two
  `attest_booking_approval` overloads (local collation; same content, no migration here), so the committed file stands.
- Expected-red at `881988c0d`: 19/19 RB-3a entries reproduced and restored (8 original + 11 fix round); the three re-pointed
  REPORTS-1 controls reproduced and restored.
- Full CI: not run (rides a train).

## Test it yourself (under ten minutes)
```
node --import tsx --test test/unit/report-authorization.test.ts test/unit/report-field-bindings.test.ts
PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/report-read-only.test.ts
bash scripts/check-expected-red.sh --run rb3a-every-field-permission rb3a-report-read-only
```
Expect 13 + 4 + 2 passing, then two reds reproduced and restored. In the app (local demo): a manager's released report still opens and downloads as before.

## Filed
- A lifecycle `derived_state_field` report permission ID equals the field ID (`reportColumnPermission` replaces `:field.` only); harmless (unique, canonical) but unnamed as a permission.
- `verifyReportAuthority` after the read runs in an ordinary (writable) transaction; it only reads; RB-3b may move it under the snapshot.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"RB-3a","base":"c42d0f1066606b04ce34ea9d272ac9e7e3dae086","head":"95dc66fa3d5573a62fe749737a5d6e6a6a7e5a77","changedPaths":["package.json","packages/canonical-model/src/release-report-offers.ts","packages/postgres-provider/src/composed-application-runtime.ts","packages/postgres-provider/src/module-runtime-interpreter.ts","packages/postgres-provider/src/report-read-snapshot.ts","packages/postgres-provider/src/serving-gateways.ts","packages/runtime/src/report-authorization.ts","packages/runtime/src/semantic-query-gateway.ts","test/architecture/repository-hygiene.test.ts","test/evidence/RB-3a.expected-red.json","test/evidence/REPORTS-1-s1.expected-red.json","test/evidence/REPORTS-1-s2.expected-red.json","test/helpers/reachability-producers.ts","test/postgres/report-read-only.test.ts","test/unit/report-authorization.test.ts","test/unit/report-field-bindings.test.ts"],"symbols":[{"path":"packages/runtime/src/report-authorization.ts","name":"reportDependencies"},{"path":"packages/runtime/src/report-authorization.ts","name":"reportBodyFields"},{"path":"packages/runtime/src/report-authorization.ts","name":"restrictedLinksSupported"},{"path":"packages/canonical-model/src/release-report-offers.ts","name":"releaseReportOffers"},{"path":"packages/postgres-provider/src/report-read-snapshot.ts","name":"withReportReadSnapshot"},{"path":"packages/postgres-provider/src/serving-gateways.ts","name":"releasePolicyBindings"},{"path":"packages/runtime/src/report-authorization.ts","name":"ReportGrantMissingError"},{"path":"packages/canonical-model/src/release-report-offers.ts","name":"ReportOfferBuildError"},{"path":"packages/postgres-provider/src/composed-application-runtime.ts","name":"localDemoRoleBindings"}]}
```
