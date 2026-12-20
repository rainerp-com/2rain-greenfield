# STORAGE-RETIRE-2 — a change that was refused can be revised and go live

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
Branch `packet/STORAGE-RETIRE-2` from `packet/STORAGE-RETIRE-1` at `dbb09d3b3`. Tier: Critical (materializer, ADR-0011, migration). Migration 0204 (provisional number), one new EXECUTE grant (below). Stops taken: none.

## Start: what exists, what is missing, the slice

- Exists: retired generations (refused, never live) are accounted from their own plans (`loadRetiredStorage`, `buildInertCatalog`). Reproduced red on PostgreSQL before any code (`90b33118b`): (1) option "On hold" refused, then "Paused": `ENUM_DOMAIN_NARROWING_REJECTED`; (2) a record type re-proposed with more fields: `CATALOG_DRIFT` (missing columns, search key of the old shape); (3) same label, another type: `INERT_STORAGE_CONFLICT`.
- Built: (1) union widening, accepted exactly; (2) convergence of a never-live, empty table; refusal sentences; L6 activation history; L2; M2 cache and touched-table accounting; M3 ADR text and a docgen hole closed; L5.
- Left, listed: (3) needs an ID on `addField` (owner question below); (4) failed attempts are named, not accounted.

## Claims

1. Choice options. A widening writes the union of the live check and the target. An extra live option is kept only when no accounted root admits it and a retired plan names it; otherwise it is still `ENUM_DOMAIN_NARROWING_REJECTED`, and that existing control stays green. The check accepts a wider enum check only as the exact rendering of expected ∪ (options only retired plans name). Nothing a live release admits is dropped. Writers: the interpreter refuses an undeclared option (`validateFieldValue`, `module-runtime-interpreter.ts` ~17056). Forms, API, import (per CSV row through `gateway.invoke`), workflows, AI tools, linked moves and raised records all go through it. Engine and definer SQL writers set only bound option values. Enum copies are refused at compile time.
2. Record types. A table this target creates that a refused change staged converges only when no accounted root claims it, every retired plan for it has the same table class, no column changed type, and `pg_relation_size` is 0 (row-level security cannot hide that). Convergence adds the missing columns (required ones NOT NULL), aligns requiredness, rebuilds the search key and makes leftover columns optional. Nothing is dropped or retyped. The check accepts a leftover column only as its plan's shape, or that shape with NOT NULL dropped when no accounted root claims it. Otherwise the refusal names the reason.
3. Same label, another type: still refused (`INERT_STORAGE_CONFLICT`, "give the new field or record type another label"). A fresh physical name needs the field ID to change; the column name is `physicalNameFor('column', fieldId)`, which `document-posting-admission.ts` and `order-stock-lines.ts` pin. Design and question below.
4. Failed attempts: a generation in `IN_ATTEMPT`/`RECONCILING` whose target is not accounted is named in the surplus drift with the way out (retry that change's go-live, or re-baseline before the first tenant). It is not accounted, because the materializer cannot read the attempt outcome that would prove it was never live.
5. Refusals: prepare appends a plain next step to `CATALOG_DRIFT`, `ENUM_DOMAIN_NARROWING_REJECTED`, `MIGRATION_LOCK_TIMEOUT` and `SEARCH_KEY_REBUILD_CEILING_EXCEEDED`. The code and the original text are kept, because two controls match them.
6. M2, measured on the real first-party application (`composedApplicationDefinition`, 40 record types), sandbox PostgreSQL 16. Lock-held `prepare` / live check, in ms. Before (STORAGE-RETIRE-1 code): 461/381 with 0, 1111/1186 with 10, 8663/8395 with 100. After: 462/304, 695/494, 1911/2274. The cost per abandoned change fell from ~80 ms to ~14 ms. It is not constant. Two causes: (a) each retired plan was re-read and re-hashed from every artifact; it is now cached per process, keyed by scope, release and recorded manifest root (a changed root misses and is re-verified). (b) Each plan rebuilt the whole schema's expected objects; now only the tables it changes plus their neighbours. On any builder refusal the full computation runs. PostgreSQL's limit is 1600 columns per table, including dropped ones. Nobody is told today; follow-up 3.
7. M3: ADR-0011 now says a refused change's relaxation stays. The application is the guard (claim 1). Required fields: the interpreter refuses a missing value on create (~16788), from the field contract, not the column. Hole found and closed: a docgen bill line could copy a blank into a required invoice-line field (`docgen-bill.ts`). That is now a per-line refusal like the others.
8. L6: a retired target the activation history shows was swapped in (`SWAPPED`, `SWAPPED_THEN_SUPERSEDED`, `AMBIGUOUS`) is never inert. L2: an unreadable retired plan no longer aborts the check; its leftovers are surplus, and the drift names it. L3: physical names are hashes of field and record-type IDs and tables are shared, so one company's abandoned "Amount (number)" refuses another's "Amount (text)". The refusal prints only the column's shape (type, nullability), no data and no company. L5: the two STORAGE-RETIRE-1 controls kill on distinct assertion messages.

## Grant and migration (disclosed)

`0204_storage_ever_active_releases.sql`: `module_storage_read_ever_active_releases(tenant, env)` is SECURITY DEFINER, read-only and STABLE, with the same scope guards as `module_storage_read_kernel_live_roots`. It returns release ids from the activation history and the pointer, and EXECUTE is granted to `north_star_module_materializer` only. L6 asks for it, and 0007 revokes the history from that role. `module-storage-transition` counted 5 readers; it now counts 6, and every per-reader check still applies to the new one. The release schema snapshot must be regenerated from CI at integration.

## Gates (sandbox PostgreSQL 16, Node 22.23.5; the 22.22.2 pin is not installed here; no digest test touched)

- typecheck (tsc, 5120 MB) exit 0; eslint and prettier clean on touched files; `regen-shared --check` current; `expected-red validate` OK (4359 entries, 385 manifests); test-reachability 23/23.
- `module-storage-revise-after-refusal` 5/5. `module-storage-retired-cost-first-party` 1/1 (numbers in claim 6). `docgen-bill` 19/19. `module-storage-retired-generation` 3/4: the concurrency subtest gets `MIGRATION_LOCK_TIMEOUT` on this sandbox, and it did the same on the unchanged base at the start of this lane. That file's 100-change check printed 77 ms → 277 ms (STORAGE-RETIRE-1 printed 95 → 752 here before). `module-storage-transition` 23/25: the one failing subtest is the checked-in schema snapshot, which fails on the base too (local PostgreSQL 16 against the CI snapshot).
- Controls reproduced red and restored: `STORAGE-RETIRE-2.expected-red.json` 5/5 (`abandoned-option-union-exact`, `widening-never-narrows` for claim 1; `converge-only-empty-tables` for 2; `application-refuses-undeclared-option` for 7; `was-live-never-inert` for 8). `STORAGE-RETIRE-1` 4/4. `enum-widen` materializer entries 8/8 plus the five compiler entries. Its migration-0024 entry could not run: its reference suite includes the snapshot test above.

## Not verified

Full CI; the schema snapshot with 0204; the Customize and STAFF path (`customization-service.ts` is untouched); the docgen fix by a test (the docgen bill suite has no copy scenario). Apps/web forms were traced through the interpreter by reading only.

## Decisions (one line each)

- Convergence never retypes or drops; a changed type falls to claim 3.
- The STORAGE-RETIRE-1 harness moved to `test/helpers/module-storage-retire-harness.ts` unchanged; `goLive` takes an optional verification service.
- The cost test copies a real retired generation's rows onto 99 staged releases (accounting reads exactly those), runs in `postgres-composed`.
- Revise file in postgres-135 (60 s, 24 s measured); the STORAGE-RETIRE-1 controls run only the test they kill (that file's concurrency subtest is host-sensitive).

## Owner question (claim 3)

Smallest design: `addField` gets an optional `fieldKey` (default: the label's slug, as today). When the prepare refuses `INERT_STORAGE_CONFLICT` for a field, Customize and the AI drafter propose the same patch with `fieldKey: <slug>_2`. The canonical field ID, and so the column, is fresh, and the storage plan is unchanged. **May `addField` carry an optional field key? This changes the canonical patch schema for both builders.**

## Follow-ups

1. Account failed attempts once the materializer may read attempt outcomes (claim 4).
2. Explicit IDs for record types (same as the question, for tables).
3. Tell a person before a shared table nears 1600 columns (count inert columns at prepare).

## Test it yourself

`PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/module-storage-revise-after-refusal.test.ts` (about 30 s). "On hold" is refused and "Paused" goes live; the check holds both. A forged option is refused. A record type comes back with a phone and a required region and without its code, and goes live; a record saves without the abandoned code. A non-empty leftover is refused with its reason. A release that was live once is never read as refused. The cost lines print from `test/postgres/module-storage-retired-cost-first-party.test.ts` (about 5 min).

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"STORAGE-RETIRE-2","base":"dbb09d3b3eb9778a268b87a528c9a63bd445a7d0","head":"1ab38252047cb51c9feffb14210a77d27df0ba74","changedPaths":["db/migrations/0204_storage_ever_active_releases.sql","docs/decisions/ADR-0011-compiled-module-storage-transitions.md","packages/postgres-provider/src/docgen-bill.ts","packages/postgres-provider/src/module-storage-materializer.ts","test/evidence/STORAGE-RETIRE-1.expected-red.json","test/evidence/STORAGE-RETIRE-2.expected-red.json","test/helpers/module-storage-retire-harness.ts","test/postgres/module-storage-retired-cost-first-party.test.ts","test/postgres/module-storage-retired-generation.test.ts","test/postgres/module-storage-revise-after-refusal.test.ts","test/postgres/module-storage-transition.test.ts"],"symbols":[]}
```
