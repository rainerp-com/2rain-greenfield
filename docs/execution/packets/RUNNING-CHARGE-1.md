# RUNNING-CHARGE-1 — a running charge column on lists, from the bound rate plan

Status: STOP — design confirmed, build not started: it is a multi-lane vertical, not one light pass (reason below)
CI tier: full (not dispatched; no executable change on this branch)
Branch `packet/RUNNING-CHARGE-1` = design note `docs/design-notes/RUNNING-CHARGE.md` + a two-parent merge of `origin/main` (1875077fb). No product code. No migration, no rung.

## Claims
1. None yet. Nothing executable landed; S34 still refuses `addRunningChargeColumn` (unchanged).

## Why STOP (AGENTS.md §3(d): the plan does not settle a product-visible fork; and the size is not LIGHT)
- Today a quote exists only as a per-record `get` read model (`billingServiceReview`, `billing-quote.ts`) that needs a pinned view, the quote grant, a company argument and several PG reads per record. A list result row (`SemanticRecordDto`: `displayValues`, `relationLabels`) has no per-row derived-cell channel from an async read.
- Re-measured footprint (same shape as TIME-CLOCK-1 / WORK-LOG-1, which took 3+ WIP commits and a migration): canonical-model list-column key + list read-model capability and binding; compiler check + reader rung (`node scripts/renumber-rungs.mjs`) + release schema snapshot churn (needs PG); runtime gateway executor for a list query fanning out quote `get`s (cap 50 rows, concurrency 4, blank cell + reason on refusal, column omitted without the quote grant); a web endpoint and lazy cell (surface-runtime is server-rendered, so a new fetch route is needed); Customize `saveListView` quote column + screen form + `ai-draft-kinds.ts`/`targets.ts` entry + preview sentence + replay/diagnostics + discovery S34 flip; PG shard 82 tests + the red probe. Est. L; the isolated-sandbox compile budget (COMPILE-PERF-1) also forbids adding steps there.
- Fork for the orchestrator (product-visible): (A) server fan-out in the list gateway (design note §3; one round trip, bounded cost, quote grant enforced where it is today) vs (B) a client-side lazy fetch per visible row against the existing quote `get` (smaller server change, but a new web route and per-row requests). Recommendation: A, as the design note says; one lane, serial after any lane that mounts `builder.ts`/the release lineage.

## Controls
- Planned red probe (design §5): read the quote under a system role instead of the viewer's grants -> "hidden without quote grant" must fail.

## Gates
- None run. `check-records.sh`: record only.

## Test it yourself
- Nothing to try yet. Today: Customize -> On rent list -> there is no Running charge column; the patch `addRunningChargeColumn` is refused with "This version does not support patch kind".

## Decisions
- Money is shown only, never posted: the column reads the quote; no ledger, no lock, no write, no migration.
- Branch stays `packet/RUNNING-CHARGE-1`; the design note's slice list stands (member, form, drafter, list column, preview sentence) once chartered as a vertical.
