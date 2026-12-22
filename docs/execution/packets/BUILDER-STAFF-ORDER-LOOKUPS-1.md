# BUILDER-STAFF-ORDER-LOOKUPS-1 — Identify denied reads when choosing a linked record

Status: Merged in [PR #336](https://github.com/rainerp-com/2rain-greenfield/pull/336) at `7a3ec893a`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50009193553).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/50001139466

## Claims

A reference search that the query policy denies shows Access denied. The signed-in browser checked location and party on two published order forms, both on focus and after typing.

## Decisions

The editor reuses the existing operation permission message and preserves other error handling. This change grants no access. The test uses an initial operator grantor and a proxy that alternates servers.

## Slices

[Implementation at `d45653a99`](https://github.com/rainerp-com/2rain-greenfield/commit/d45653a991cb0547aed1d672b543ce42aa95433e). [Related run](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49991141929).

## Controls

A withdrawn read originally reported Save unavailable. The focused tests check a fresh refusal on selection, both search submission paths and a non-policy failure. The browser requires a matching response and visible alert with no record options.

## Gates

All 16 [preflight steps](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49997818547) passed. The [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50001139466) checks the integrated tree at `abf8cca08`.

## Test it yourself

Run `node --import tsx --test test/postgres/staff-published-assignment.test.ts` on the combined checkout with test dependencies installed.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-STAFF-ORDER-LOOKUPS-1","base":"8ede216cff3d6bf033925371e01f1e8262b276ae","head":"d45653a991cb0547aed1d672b543ce42aa95433e","changedPaths":["apps/web/src/document-editor.ts","test/integration/surface-data-binding.test.ts","test/postgres/staff-published-assignment.test.ts"],"symbols":[]}
```
