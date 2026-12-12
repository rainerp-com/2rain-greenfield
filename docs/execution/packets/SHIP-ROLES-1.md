# SHIP-ROLES-1 — Resolve fulfillment orders from released links

Status: BUILT on 605dc82a8, awaiting integrated CI
CI tier: pending full

Behavioral. No Critical path, migration, release or permission change.

## Claims

1. The stock provider takes the order and its lines from the pinned shipment links. It checks their company scope, parent relationship, reservation and shipped-quantity references. Missing, duplicate or conflicting records and shared physical tables refuse the binding.
2. A fresh compilation with only Dispatch and Dispatch lines in the two order roles produces the two expected storage tables, quantity column and parent link. A separate reader fixture keeps the supplied tables alongside the two new tables and checks that those supplied names cannot redirect the binding.
3. The supplied flow still passes the PostgreSQL fulfillment and shipment reconciliation suites.

## Decisions and limits

- Version 1 uses the registered product and Sales namespaces and their released link IDs. The same resolver serves the executor, posting service and reconciliation. Neither HTTP input nor a table-name search selects the source.
- The compile fixture changes two entity IDs, declares company ownership and updates references to those same resources in a copy of the permission acknowledgement. It starts without an active release.
- The order field, state, link and operation IDs remain fixed. There is one order binding per target. Owner configuration, multiple simultaneous bindings, replay across remaps and posting an alternate order are outside this proof.

## Controls

- `ship-roles-header`, `ship-roles-line` and `ship-roles-link` substitute a supplied table or an unrelated link.
- `ship-roles-parent`, `ship-roles-reservation` and `ship-roles-projection` admit a conflicting line or document.
- `ship-roles-company`, `ship-roles-table` and `ship-roles-duplicate` admit shared scope, another entity’s physical table or a repeated link.

## Gates

- All 17 local Sales tests, workspace typecheck, focused lint and formatting passed. The real-tree vocabulary and module guards passed. The static control check found 2,692 entries.
- [Sales and both PostgreSQL suites](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49032207899), [five binding controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49032212817) and [four isolation controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49032217648) passed at 60eeaf578.
- [Sales with the fresh-release test](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49032743653) passed at f483d491b. This commit adds only the test.

## Test it yourself

Run `node --import tsx --test --test-name-pattern='SHIPPING:' test/unit/sales-definition.test.ts`. Expect four passes covering a newly compiled order, two coexisting sets of tables, conflicting links and invalid storage.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"SHIP-ROLES-1","base":"605dc82a8aea0551bd6c3094029d6601583d8151","head":"f483d491b0b61cb49bd01d388633d43b26d8e35b","changedPaths":["packages/postgres-provider/src/fulfillment.ts","test/evidence/SHIP-ROLES-1.expected-red.json","test/unit/sales-definition.test.ts"],"symbols":[{"path":"packages/postgres-provider/src/fulfillment.ts","name":"fulfillmentBinding"},{"path":"packages/postgres-provider/src/fulfillment.ts","name":"exactRelation"},{"path":"test/unit/sales-definition.test.ts","name":"redirectedOrder"}]}
```
