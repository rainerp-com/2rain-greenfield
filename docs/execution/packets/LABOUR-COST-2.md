# LABOUR-COST-2 — pay rates and labour cost on a record with clocked time, given by name only

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
Branch `packet/LABOUR-COST-2` from `origin/packet/BATCH-250A` (`5100b86f2`, holds LABOUR-COST-1). Critical (pay data, permissions, one migration). Migration `0220_labour_rate_lines.sql` (0218 in the lane, renumbered in batch 251). Operation reader rung 142. Shard assigned by integration. Payroll posting out of scope.
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/50964737678

## What exists, what is missing, what this slice builds (≤ 20 lines)
- Exists: clocked time, append-only (`platform.time_entry_revisions`, 0133: person, worker record, `work_day`, `seconds`; no rate, no work type); the record's Profit and loss panel from `ledger_record_pl` (posted margin); LABOUR-COST-1's `byNameOnly` mark (0216/0217; demo full role and published "all" roles never hold it; owner seat and naming roles do).
- Missing: any rate store, a valuation, a gate, the two panel lines, and a way for an owner to declare and enter rates.
- Built (generic: any owner-built cost-object type with Time entries):
  - Customize change kind `declareLabourCost` {entity, worker} (one schema for the form and the drafter, CHANGE-KIND-SCAFFOLD-1). It writes "See <Type> pay rates" (read) and "Add <Type> pay rates", both `byNameOnly: true`; the time capability widened with a third operation, `setRate` ("Add a pay rate"), and its Task on the record page (person, from date, rate per hour, currency).
  - Rate lines in their own append-only table `platform.labour_rate_lines` (block, company, worker record, effective date, rate, currency; update/delete/truncate refused). Writer `platform.labour_rate_apply` follows `time_apply`'s order, checks the add permission, the rate read and the record read in the record's company, writes the four trust rows; the event, change document and receipt never carry the rate.
  - Valuation `north_star_internal.labour_cost_for_record`, per read, never stored: each ended, non-void head entry at the rate in force on its work day (latest effective date on or before it; among lines of one date the one appended last wins); seconds × rate / 3600 summed exactly per currency, rounded once to the currency's own decimals; entries with no rate counted as `missing`, running clocks as `running`. All or nothing: figures only if the viewer (and, for an AI employee, its human) holds the rate read in the record's company and in the company of every entry; otherwise `{"status":"withheld"}`.
  - Panel: "Labour (not posted)" and "Margin after labour" (posted margin − labour, same currency) behind the gate; "Labour cost is not shown to you." otherwise; a missing rate is a sentence with a count and margin after labour is then "Not shown". Posted margin and hours are unchanged for everyone.
  - Pay rates list (fix round 1): a section on the record page, opened by a click, for a holder of the rate read.
- Follow-ups: see "Fix round 1".

## Claims
1. Neither pay-rate permission is in any "all" selection: Customize writes both by name only, and the compiler refuses a `setRate` whose add or read permission is not (rule `rates`). Marking the record type by name leaves them as they are and does not pull the record type's own permissions into the mark (they are excluded from LABOUR-COST-1's family and anchor rules).
2. Each entry is valued at the rate in force on its work day; a later rate never changes it; a correction is a new line; a missing rate is counted, never zero; the amount is never written anywhere, a Task's journal included.
3. A viewer without the rate read, or without it in the company of one entry, receives `withheld` and no number.
4. An owner sets rates by clicking Add a pay rate, signed in; a role with all permissions cannot.
5. Ways out (each server-side): see the table below.
6. The rate list shows only the record's own company's rates, only to a holder of the rate read there, through the same SQL gate as labour.

## Ways out, and how each is closed
| Route | Closed by |
|---|---|
| Record page panel and the get's JSON (API) | the SQL gate above; `labourCost` rides only the cost-object get |
| The Pay rates list | `platform.labour_rates_for_record`: same gate (`labour_rates_readable`), company read from the record; one caller, the record page; NULL (no section) for anyone else |
| The list through search, list or report export, saved views, API, AI tools | not carried: it is no record, query, field or read model; module roles have no EXECUTE on it and no role may SELECT the table (control) |
| Task journals | the reviewed records its opening write keeps (batch 251, J1) and every read-back are stored without `labourCost` (two controls) |
| Lists, list CSV, sort, filter, saved views | not carried: labour is no field and rides no list query |
| Reports and report CSV | not carried: reports read declared fields; rates are in no storage entity a report can bind |
| Calculated fields, totals, formulas | not carried: the only time source is `timeEntries` (seconds); schema refuses any other (control) |
| Document templates | not carried: templates read record fields only |
| Cost-plus and price rules | not carried: price rules read line fields only |
| AI answers (`erp_query`) | `compactRecord` sends id and values only (control); the SQL gate also checks the AI employee's human |
| Errors and logs | writer refusals are fixed codes; the event, change document and receipt carry no rate; the reader never raises |

## Fix round 1 (2026-12-21, review of `ee0f93c99`; migration number 0218 then, 0220 in batch 251)
- F1: `labour_rate_lines` classified in the tenant manifest (315 tables); the whole architecture suite was run (Gates).
- L1: a line has an append `sequence`, taken under the person's lock; no clock orders rates. L2: currency must be in `platform.ledger_currencies` (foreign key and a refusal in words); rounding uses its `minor_unit`. L3: date, rate, currency, person and human-only refusals each say what is accepted, never the typed value.
- Item 4: the Pay rates list (person, from date, rate, currency, added by, state today). No new permission. A person who never had a sign-in is named through the picker under the viewer's own read, else "Name not shown to you".
- L4 every currency with a posted margin keeps its row. L5 running clocks are counted and said. L6 `labourCost` dropped before a Task journal. L7 unused sentences deleted. L9 reason text names the table. L10 receipts digest the input without the rate; a retry's rate is compared with the stored line. L11 only the record type sign-ins link to is offered or accepted. L12 the role guide and reservation source ignore pay-rate reads. L13 no fixed-width number format.
- Follow-ups, with reason: rates by work type (named next packet: needs a work type on the time entry); withdrawing a rate (L8: needs a new operation, today a correction is the only way); 0149's progress fallback counts any read (L12: only withholds, and changing it rewrites another topic's function); one rate set per person across several clocked types; payroll posting.

## Controls (`test/evidence/LABOUR-COST-2.expected-red.json`)
All 16 run red in the lane, each killing exactly the declared tests (four worktrees, one runner each). From round 0: `lc2-one-unreadable-entry` (claim 3), `lc2-rate-change-old-entry` (2), `lc2-missing-rate-zero` (2), `lc2-all-role-rate-read` (1), `lc2-all-role-rate-compile` (1), `lc2-ai-answer` (5), `lc2-formula-reads-rates` (5). Rewritten: `lc2-viewer-without-permission` (3) now breaks the gate itself and reds on a job worth 30.00. New: `lc2-list-without-permission` (6), `lc2-list-other-company` (6), `lc2-correction-clock-back` (2), `lc2-unknown-currency` (2), `lc2-report-reads-rates` (5), `lc2-ai-acts-for-person` (3, 5), `lc2-add-without-read` (4), `lc2-journal-labour` (2).
Trap for others: `test/helpers/expected-red.mjs:538` passes the replacement to `String.replace`, so a `$$` or `$'` in it is rewritten and the mutation becomes broken SQL. Not changed here (shared file); these entries avoid `$`.

## Gates (lane, Node 22.22.2, PostgreSQL 16, fake docker)
Typecheck 0 errors; eslint 0 problems and prettier clean on touched files; `regen-shared --check` current; `expected-red validate` OK (16).
Architecture, the WHOLE suite (37 files): 393/399. The 6 failures fail the same way on `ee0f93c99` here (4 matrix lock and planted-container tests, 2 lease tests; no real docker, root user); that base also failed 6 more, all from F1, now green. Unit: 403/403 across 19 files (the 17 of round 0 plus `learn-guide`, `reservation-source`).
PostgreSQL: `labour-cost` 8/8; `time-clock` 24/24; `time-totals` 14/14; `work-log` 21/21; `ledger-record-profitability` 7/7; `permission-by-name` 1/1.
`db/schema.snapshot.json`: regenerated; only 0220's objects changed (one unrelated overload pair kept in committed order, local collation swaps it).

## Not verified
Full CI. `check:schema` and `check-records.sh` as CI runs them. A real browser run of the form, Task, panel and list (the page is rendered by the server under test, as Ana and as Ben). A currency without 2 decimals on PostgreSQL (the platform lists only CAD, EUR, USD). Reader rung 142 on an older runtime.

## Test it yourself
```
PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/labour-cost.test.ts
node --import tsx --test test/unit/declare-labour-cost-customize.test.ts test/unit/labour-cost-routes.test.ts
PATH=/tmp/fakebin:$PATH node test/helpers/expected-red.mjs run --manifest test/evidence/LABOUR-COST-2.expected-red.json
```
In plain terms: build a "Job" in Customize, add Time entries to it and make it a cost object. Customize now offers "Pay rates and labour cost" on Job; choose who people are (Party). Approve and publish. As the owner, open a job, click "Add a pay rate": a person, 2031-05-01, 60, CAD. Clock in and out for 30 minutes: the job's Profit and loss shows Labour (not posted) 30.00 and Margin after labour. Someone with Admin sees the same posted margin and hours, and the line "Labour cost is not shown to you." Click "Show … pay rates in this company" under Pay rates: your line says In force; Admin has no such section. Type the currency CDN: it is refused in words. Add a rate of 90 from a later date: the earlier entry stays at 30.00. Someone with no rate shows as "1 time entry … has no pay rate" and margin after labour is not shown.

## Decisions (one line each)
1. Widened the time capability (`setRate` on `TimeClockOperationBinding`) instead of a new capability; the clock-in/out SQL refuses `setRate`, the executor routes it to `labour_rate_apply`.
2. Rates are per time block, keyed by the worker record the sign-in links to (the person on the time entry), not by principal.
3. Rates live in a platform table, not an owner-built record type: append-only by construction, never a field, and no list/report/export can bind it.
4. The demo manager (owner stand-in) holds both permissions, as the owner seat does; the journey gives the full-role person them by name with a naming role.
5. LABOUR-COST-1's `declare-permission-by-name.ts` edited minimally: pay-rate permissions are never an anchor nor in a type's family (otherwise a pay-rate read marked the whole type by name).
6. Margin after labour is withheld when any entry lacks a rate, so a partial labour figure never yields a margin.
7. `compactRecord` exported (operations-agent) for the AI route test.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"LABOUR-COST-2","base":"5100b86f2aea4ad8a5000b7d9b23f90ca32b208a","head":"ac23cca0075eea287966a49f42360bf80c426b9f","changedPaths":[".github/workflows/ci.yml","apps/web/src/component-registry.ts","apps/web/src/surface-composition.ts","apps/web/src/time-clock.ts","db/migrations/0218_labour_rate_lines.sql","db/schema.snapshot.json","docs/execution/audits/AI-COVERAGE.md","package.json","packages/canonical-model/src/capability-inserts.ts","packages/canonical-model/src/document-posting-engines.ts","packages/canonical-model/src/reader-rungs.ts","packages/canonical-model/src/time-clock.ts","packages/customization/src/apply/declare-labour-cost.ts","packages/customization/src/apply/declare-permission-by-name.ts","packages/customization/src/apply/shared.ts","packages/customization/src/change-kinds/declare-labour-cost.ts","packages/customization/src/change-kinds/index.ts","packages/customization/src/change-member.ts","packages/customization/src/learn-guide.ts","packages/customization/src/patch.ts","packages/customization/src/reservation-source.ts","packages/customization/src/targets.ts","packages/operations-agent/src/session.ts","packages/postgres-provider/src/ledger-cost-object-read.ts","packages/postgres-provider/src/time-clock.ts","packages/runtime/src/semantic-query-gateway.ts","scripts/run-matrix.sh","test/agent/build-eval-cases.ts","test/architecture/expected-red-live-target.test.ts","test/architecture/repository-hygiene.test.ts","test/architecture/tenant-completeness.manifest.json","test/evidence/LABOUR-COST-2.expected-red.json","test/helpers/labour-cost-fixture.ts","test/helpers/reachability-producers.ts","test/postgres/labour-cost.test.ts","test/unit/ai-builder-parity.test.ts","test/unit/customization-ai-draft-gates.test.ts","test/unit/customization-upgrade.test.ts","test/unit/declare-labour-cost-customize.test.ts","test/unit/labour-cost-routes.test.ts","test/unit/reservation-source.test.ts"],"symbols":[]}
```
