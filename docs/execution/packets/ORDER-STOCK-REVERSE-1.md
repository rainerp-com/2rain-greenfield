# ORDER-STOCK-REVERSE-1 — Reverse a configured receipt against its original journal

Status: Local PostgreSQL check passed. Full checks passed on the integrated tree. Queue pending.
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49093476899

## Claims

The published receiving action posts seven units and reverses all seven against the original movement. Each command keeps its own key and invocation on retry.

## Decisions

Use the existing reversal command through the configured post operation. Use the inventory aggregate to read quantities and the stored ledger to check the two sides of the reversal.

## Slices

A purchase receipt for CAD 22.75 debits inventory and credits clearing. A second document supplies the original movement and no new cost. Its inverse journal credits inventory and debits clearing by exactly CAD 22.75.

## Controls

The test requires a stored movement of minus seven joined to the original transaction, exact retirement and inverse journal. It reads seven then zero on hand. The reconciliation must return a CAD row with zero fact value, inventory, held value, outstanding entitlement, clearing and difference.

## Gates

Astra accepted the integration at `9a9757f1a` with the unit split and signed-in draft changes on main. The earlier full run passed. The pull request run timed out in the former combined unit suite. Both split suites keep executed-file checks.

Astra accepted `77fcff6a4`. The focused PostgreSQL case passed in 164 seconds. The integrated branch includes the [release](ORDER-RELEASE-1.md), [stock movements](ORDER-STOCK-1.md) and [receipt posting](ORDER-STOCK-BOOKS-1.md) checks.

## Test it yourself

Run `node --import tsx --test --test-name-pattern='released order actions book' test/postgres/inventory-reconciliation-shipments.test.ts`.

## Filed

Still open are partial returns, shipment accounting, selection of custom fields and records, and setup from blank. The test supplies the records, grants, accounts and master data.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"ORDER-STOCK-REVERSE-1","base":"b84c42d8bb4e591dad6025665b2089f9c6dfa61a","head":"77fcff6a4fbddb4d6f75a38b3538ea6a2778f6c3","changedPaths":["test/postgres/inventory-reconciliation-shipments.test.ts"],"symbols":[{"path":"test/postgres/inventory-reconciliation-shipments.test.ts","name":"checkOnHand"}]}
```
