# BUILDER-SUPPLIER-REOPEN-FORM-1 — Reopen and edit a saved supplier design on the signed-in Builder

Status: Built; integrated branch verification in progress. Tier: Behavioral.
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/50227968177

## Claims

1. A plain open of the signed-in Builder shows the author's saved supplier terms (type, three record names, two number prefixes) as editable fields under "Saved supplier bills and payments".
2. The form shows only when the saved design replays exactly, the supplier type is offered exactly once and live reads succeed. Otherwise the empty form shows.
3. The reopened page carries no preview, token or draft ID, and submits nothing.
4. Editing a term and previewing again works, and saving again reuses the original proposal; the active release does not change.
5. Both Builder panels share one saved-design read for the same snapshot, author and release. Different authors or releases never share it.
6. A saved payload whose digest disagrees is discarded.

## Decisions

Show saved terms only on a plain open, never over a submitted preview, so a stale design cannot overwrite what the author just typed (`apps/web/src/component-registry.ts`).
No AI submission, publication or permission policy changes.

## Slices

Reader and one read per page: `packages/postgres-provider/src/staff-field-preview.ts`, `staff-refund-draft.ts`.
Prefill and escaping: `apps/web/src/surface-runtime.ts`, `component-registry.ts`.
Journey: `test/postgres/staff-supplier-settlement.test.ts` (reopen, edit, preview, reuse, save).

## Controls

Manifest `test/evidence/BUILDER-SUPPLIER-REOPEN-FORM-1.expected-red.json`:
- `supplier-saved-actor` (read shared across owners or environments) -> killed by `test/unit/customer-credit-refund.test.ts`, "the two Builder panels share one saved-design read".
- `supplier-saved-digest` (damaged payload accepted) -> killed by the same test.

## Gates

[Focused hosted run](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50214907223/job/154868257568) passed in 246 s, with 26 focused UI tests.
[Integrated full run](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50227968177) at the batch head.

## Test it yourself

`node --import tsx --test test/unit/customer-credit-refund.test.ts apps/web/test/surface-runtime-contract.test.ts`
`node --import tsx --test test/postgres/staff-supplier-settlement.test.ts` (PostgreSQL via `scripts/dev/fake-docker.sh`).
In the app: save a supplier design in Builder, open Builder again, and the saved terms appear as editable fields.

## Filed

No AI path reopens a design yet; submission for independent review stays as before.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-SUPPLIER-REOPEN-FORM-1","base":"280926ffeeeb136ec5cc3c356443b74b5c98affa","head":"b23b556839dd9e9915a6ee77530c1e5c6b08dd13","changedPaths":["apps/web/src/component-registry.ts","apps/web/src/surface-runtime.ts","apps/web/test/surface-runtime-contract.test.ts","packages/postgres-provider/src/staff-field-preview.ts","packages/postgres-provider/src/staff-refund-draft.ts","test/evidence/BUILDER-SUPPLIER-REOPEN-FORM-1.expected-red.json","test/postgres/staff-supplier-settlement.test.ts","test/unit/customer-credit-refund.test.ts"],"symbols":[]}
```
