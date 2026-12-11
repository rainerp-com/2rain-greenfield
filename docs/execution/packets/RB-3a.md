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
GATES_PLACEHOLDER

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

RECORD_CLAIM_PLACEHOLDER
