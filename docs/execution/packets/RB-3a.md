# RB-3a · One report authorization for every caller, field permissions for every offered field, reports never write
Status: BUILT (Critical review owed; full CI rides a train)
CI tier: full (pending)
Branch `packet/RB-3a` from `origin/packet/TRAIN-3` `5ea65f0fd`. Design: `docs/design-notes/REPORT-BUILDER.md` (on `packet/REPORT-BUILDER-DESIGN`), design read amendments 7, 8 and 22 and the orchestrator ruling. No migration, no rung, no Critical path in the §4 pathspecs; authorization code (`semantic-query-gateway.ts`, `report-authorization.ts`) and policy bindings (`serving-gateways.ts`) are permission code, so a Critical read is owed. Stops: none.

## Claims
1. `#authorizeReport` is split: `SemanticQueryGateway.authorizeReportBody(view, report, company, exporting, queryPermission)` is the one authorization; the released caller passes its report's own query grant. The dependency list is one pure function, `reportDependencies` (`packages/runtime/src/report-authorization.ts`). No released-report behaviour changes (REPORTS-1 controls re-pointed and reproduced, below).
2. A run, its listing (`previewReport`) and its file need the report permission of EVERY field the body reads: dimensions, filters, measures (approved ones as resolved), stored operands and columns (`reportBodyFields`). A stored body whose operand list omits a filter field still requires it (L2).
3. Grants are live per page: page 2 after a revocation is withheld; a decision answered at another policy epoch than the view's is withheld (L10).
4. A file additionally needs the export grant.
5. Restricted link groups hold for `grouped-report/v3` and every later version (`restrictedLinksSupported`); a v4 group-only hidden link is one Restricted group (its join gets no plan, so `FALSE`), never joined open; a hidden link that also supplies a filter withholds the whole report.
6. Card and AI paths: `invoke` (erp_query, list cards) and `invokeAggregate` (sum/count cards) refuse a report query ID (`NO_SUCH_REGISTERED_QUERY`); report data is reachable only through `authorizeReportBody`.
7. D3 (amendment 8): a report-field permission binding exists for every field any report source offers, not only released operands; already-bound fields keep the identical binding; nothing unoffered (confidential, restricted, not reportable) is bound; staff roles (granted application permissions only) gain nothing; every offered source's list read is itself bound. Offers are memoised by release content hash (`releaseReportOffers`, carries no grant).
8. I0 (amendment 22): every report fact read runs in `withReportReadSnapshot`, a READ ONLY REPEATABLE READ snapshot; a write sent through it fails at the database (25006) where the same write outside it commits. The report's only write stays its export receipt, through the trust path.

## Decisions (one line each)
- The field set is the union of choices, operands and columns, so RB-3b's stored bodies are never trusted to list their own dependencies.
- `queryPermission: null` is the saved caller's entry (RB-3b); RB-3a ships only the released caller.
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
- No mutation removes a SQL fragment, so no bound `$n` is orphaned.

## Gates
Local, final code tip `004c3fe46` (PostgreSQL 16 via the sandbox recipe, Node 22):
- typecheck, eslint, prettier green; `regen-shared --check` current; `check-expected-red` validate OK (1920 entries).
- `test:unit` 1551/1551 (first run 15 red: one mine, the routing gateway lacked `authorizeReportBody`, fixed; 14 were
  the shallow clone missing `9853af4f7` plus isolated compiles under load, green after fetching history, same on base).
- `rental-customize-discovery` alone 52/52 (90 s whole file; every isolated compile inside the unchanged 90 s limit).
- `semantic-gateways` integration 52/52 (closed vocabulary kept); `test-reachability` 20/20 (shard budget).
- PostgreSQL: `report-read-only` 1/1 (1.7 s); `report-company-reader-invoice-report` and `report-analysis` green as
  the reference runs of the three re-pointed REPORTS-1 controls (all three reproduced and restored).
- Expected-red: 8/8 RB-3a entries reproduced and restored at `004c3fe46`.
- `repository-hygiene` "matrix lock and legacy-process waits" red here and on the base (sandbox lock); CI owes it.
- Full CI: not run (rides a train).

## Test it yourself (under ten minutes)
```
node --import tsx --test test/unit/report-authorization.test.ts test/unit/report-field-bindings.test.ts
PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/report-read-only.test.ts
bash scripts/check-expected-red.sh --run rb3a-every-field-permission rb3a-report-read-only
```
Expect 7 + 2 + 1 passing, then two reds reproduced and restored. In the app (local demo): a manager's released report still opens and downloads as before.

## Filed
- A lifecycle `derived_state_field` report permission ID equals the field ID (`reportColumnPermission` replaces `:field.` only); harmless (unique, canonical) but unnamed as a permission.
- `verifyReportAuthority` after the read runs in an ordinary (writable) transaction; it only reads; RB-3b may move it under the snapshot.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"RB-3a","base":"5ea65f0fd7e49eeb23b5e5fc263450df9d069964","head":"004c3fe46e36d7993cd54d8e5b4e9738f733a246","changedPaths":["package.json","packages/canonical-model/src/release-report-offers.ts","packages/postgres-provider/src/module-runtime-interpreter.ts","packages/postgres-provider/src/report-read-snapshot.ts","packages/postgres-provider/src/serving-gateways.ts","packages/runtime/src/report-authorization.ts","packages/runtime/src/semantic-query-gateway.ts","test/architecture/repository-hygiene.test.ts","test/evidence/RB-3a.expected-red.json","test/evidence/REPORTS-1-s1.expected-red.json","test/evidence/REPORTS-1-s2.expected-red.json","test/helpers/reachability-producers.ts","test/postgres/report-read-only.test.ts","test/unit/report-authorization.test.ts","test/unit/report-field-bindings.test.ts"],"symbols":[{"path":"packages/runtime/src/report-authorization.ts","name":"reportDependencies"},{"path":"packages/runtime/src/report-authorization.ts","name":"reportBodyFields"},{"path":"packages/runtime/src/report-authorization.ts","name":"restrictedLinksSupported"},{"path":"packages/canonical-model/src/release-report-offers.ts","name":"releaseReportOffers"},{"path":"packages/postgres-provider/src/report-read-snapshot.ts","name":"withReportReadSnapshot"},{"path":"packages/postgres-provider/src/serving-gateways.ts","name":"releasePolicyBindings"}]}
```
