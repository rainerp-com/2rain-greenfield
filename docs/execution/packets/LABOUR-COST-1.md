# LABOUR-COST-1 — COST-OBJECT-SOURCES-2 merge; permissions given by name only (built); labour cost behind a pay-rate permission (stopped)

Status: STOP (part 2, labour cost: the brief leaves three product forks open — who "the person" of a rate is, how a time entry gets a work type, and where rates are kept and maintained; parts 0 and 1 built, gates green in lane, full CI rides the orchestrator batch)
Branch `packet/LABOUR-COST-1` from `origin/claude/batch-246b` (`816ec676e`) merged with `origin/packet/COST-OBJECT-SOURCES-2` (`5dd624d2c`, which contains the accepted `f20ab1875`). Critical: two migrations (provisional numbers): `0203_record_parts_put_back.sql` (COST-OBJECT-SOURCES-2's 0201, renumbered) and the new `0204_permission_by_name_only.sql`. Reader rung 139 (operation family, provisional). New PostgreSQL shard 153 (provisional). Plus one plain-language detail in `inventory-posting-service.ts` (refusal map).

## What exists, what is missing, what this slice builds (≤ 20 lines)
- Exists: explicit-only grants for operations only (`staff_selected_grants`, latest body 0197:244-286: engine-grant rows `explicit_only` plus Overbook). Its mirrors are `explicitOnlyPermissions` (capability-engine-grants.ts), `staffRoleGrants` (learn-guide.ts), the local demo's full role (composed-application-runtime.ts) and line-totals' header-read check, which assumed "all" holds every read.
- Missing: any way to keep a read permission out of "all" (COST-OBJECT-SOURCES-2 stopped here).
- Built: `byNameOnly: true` on a permissionDefinition (additive v6, absent means unchanged). One SQL source (`north_star_internal.permission_by_name_only`, read per release from its verified definition) and one TypeScript source (`canonical-model/src/permission-by-name.ts`) that every mirror reads. Customize and the drafter mark a viewing permission of something the owner built through one scaffolded kind, `declarePermissionByName`.
- Not built: part 2 (see the stop below). Follow-ups are listed at the end.

## Part 2 stop, exactly
Nothing of part 2 was written (no rate table, rate permission, valuation or panel line). Three questions change what the product does:
1. Who "the person" of a rate is: the staff account that clocked the time (`time_entry_revisions.principal_id`) or the linked worker record (`worker_entity_id/worker_record_id`, 0133:24). The answer decides who can be given a rate before they sign in, and what happens when the link changes.
2. Work type: time entries carry no work type (0133). "A rate for a work type" needs Clock in to ask for one. That is the time block's form, so it is visible in the product.
3. Where rates are kept: the compiler refuses a permission that guards nothing (`COMPILER_PERMISSION_EVALUATOR_UNBOUND`, conformance.ts:2160). A dedicated rate store therefore needs a new registered read model and write capability that release verification admits (Critical; the release-activation lane owns it). The other choice is an owner-built "rate" record type, whose ordinary create, update and archive permissions go beyond the one read and one write permission this brief authorises. Pick one.
With these answered, part 1 is in place: the rate permissions take `byNameOnly`, and the all-or-nothing gate uses `north_star_internal.ledger_may` (0157:8), which already acts with the asker's grants for AI employees.

## Claims
1. Part 0, C1: `ledger_record_pl` is last defined in 0203 (above the batch's 0202). The seven panel controls point at 0203. The four `stock_books_write` controls point at 0202. Regenerated snapshot: `ledger_record_pl` already matched.
2. Part 0, C2: adding the cost link refuses a member that also asks for a hold, take step, approval exception, return panel or settle/put-back moves. The drafter's `adds` guard refuses the first three; the drafter cannot send the last two. Nothing is ignored silently. There is one unit case per field, and one per L2 field (item, quantity, unit, per-slip limit, location).
3. Part 0, C3: `stock-issue-cost-object` is on the new shard 153, wired in `ci.yml`, `run-matrix.sh`, `package.json` (shard, aggregate, root `test`), producers and lock observability.
4. Part 0, M1: the take whose record cannot carry its cost reaches the web page as `OPERATION_COST_RECORD_UNAVAILABLE`, with its own sentence. The cause is a provider detail `reason: costRecordUnavailable`, and the message names no record.
5. A by-name permission is never in an "all" selection, the shipped Admin included, in SQL and in each mirror. A role naming it holds it, and so does the owner seat (it names every active permission, 0192:132). An unmarked release resolves byte for byte as before.
6. The mark survives normalization and the sandbox compile. A release with the mark requires reader rung 139, so a runtime that would let "all" give the permission cannot activate it.
7. The review card names the roles that lose access when a permission is marked, and the roles that regain it (as an access change) when the mark is removed. The form and the drafter make the same member from one schema.

## Controls (`test/evidence/LABOUR-COST-1.expected-red.json`, all run red in lane)
`lc0-link-edit-refuses-hold` (claim 2) 1 killed; `lcb1-sql-all-excludes-by-name` (5) 1; `lcb1-mirror-guide` (5) 1; `lcb1-mirror-demo` (5) 1; `lcb1-mirror-line-totals` (5) 1; `lcb1-mark-kept-in-compile` (6) 3; `lcb1-reader-floor` (6) 1; `lcb1-card-names-losers` (7) 1; `lcb1-card-names-regainers` (7) 1.
Re-pointed to 0204 (the same mutation of `staff_selected_grants`), each red: `stock-setup-explicit-only` 1, `x42-s2-field-approval` 1, `allocation-overbook-explicit-only` 1.
C4 on the merged tree (`38111e298`, each green before its mutation): `cos2-put-back-not-counted` 1, `cos2-edit-only-link` 1, `cos1-panel-once` 2, `cos1-panel-not-included` 2, `cos1-issue-keeps-record` 6, `cos1-return-same-record` 1, `jp1-report-ties` 2, `jp1-company` 1, `jp2-record-complete` 1, `jp2-record-ties` 1, `jp2-own-record` 1. `staff-books-direction` 1 (its suite `staff-stock-planning` green first), `document-books-return-review` 1, `document-books-release` 1, `books-entitlement-amount` 5. All 15 red.

## Gates (lane, Node 22.23.5: the repo pin 22.22.2 is not installed here; sandbox PostgreSQL 16, fake docker)
Typecheck 0 errors (`NODE_OPTIONS=--max-old-space-size=5120`). eslint and prettier are clean on every touched file. `regen-shared --check` is current. `check:language-coverage` passes with decision `LABOUR-COST-1.json`. `check:app-release` passes.
Unit and architecture: 639/642 across 28 files (Customize, drafter gates, upgrade, parity, role guide, line-totals G16, rungs, cost-object follow-ups 8/8, surface-runtime-contract, live-target, hygiene, reachability). The 3 failures are `test-lock-observability`'s lease tests. They fail on the batch base too: the sandbox runs as root, and the matrix wait runs under fake docker.
PostgreSQL: `stock-issue-cost-object` 10/10 (191 s), `ledger-record-profitability` 7/7, `builder-line-billing` 4/4, `staff-stock-planning` 2/2, `permission-by-name` 1/1 (new, shard 3), `engine-grants-explicit` 6/6.
Schema: `db/schema.snapshot.json` takes only the new function, its privilege and `staff_selected_grants`' body from a local regeneration. The local collation reorders two unrelated overloads, so they stay in committed order. The fresh-tenant replay snapshot was regenerated and came out unchanged.

## Not verified
Full CI. `check:schema` (local collation). `check-records.sh` stops on a commit the shallow clone does not have. A signed-in browser run of the "Who sees it" form, the review card and the M1 page sentence (M1 is covered by the mapping unit test only). Activation refused below rung 139 on a real older runtime (shown at the floor computation).

## Test it yourself
```
PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/permission-by-name.test.ts
node --import tsx --test test/unit/declare-permission-by-name-customize.test.ts
PATH=/tmp/fakebin:$PATH node test/helpers/expected-red.mjs run --manifest test/evidence/LABOUR-COST-1.expected-red.json
```
In plain terms: build a record type in Customize (say "Pay note"). Open Customize, choose "Who sees it" on "Pay note read", pick "Only people given it by name" and review. The card says Admin loses it and that a role naming it keeps it. After approval and activation, an Admin holder no longer sees Pay notes, the owner still does, and a role you build that names "Pay note read" does. Remove the mark the same way, and the card says Admin gets it back.

## Decisions (one line each)
1. The mark is an additive v6 attribute with a reader rung and a coverage decision (the ADR-0072/0074 pattern), not a new language version.
2. A new scaffolded kind rather than a widened one: no existing kind sets a permission's own attribute (`narrowPermission` is per role and per operation).
3. Only viewing (`read`) permissions of things the owner built can be marked, which keeps first-party authority and operation permissions out of scope.
4. M1 uses a provider detail rather than a new provider code, so every other consumer of `INVENTORY_STOCK_ACCOUNTING_REFUSED` is unchanged.
5. The C2 edit refuses the extra asks rather than accepting asks equal to the recorded ones, because the recorded hold is derived. The refusal is loud and drops nothing.
6. `permission-by-name` runs on the light shard postgres-3 (about 15 s); `stock-issue-cost-object` moved to its own shard 153 (300 s).
7. `localDemoFullRoleWithheld` was extracted so the demo mirror can be tested without PostgreSQL.

## Follow-ups (one line each)
- LABOUR-COST-2: part 2 as briefed, once the three questions above are answered. Part 1 supplies the by-name rate permissions.
- A browser run of the "Who sees it" form and of the M1 sentence on the Take route.
