# UX-COMMAND-BAR

CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/46297698853
(Full on e80d49e66, after the two-parent merge of main f980c37c2 with the goldens regenerated; this record commit only changes the record.)

- **Status** READY; accepted by the lane-U lead. Tip: `HEAD` of `packet/UX-COMMAND-BAR`. Merge note: ledger-styles had one block where this packet and UX-LIST-CARDS each deleted different lines; both deletions kept.
- **Blocks** Any record with a lifecycle can offer its applicable next transition as the one primary action, with up to two others visible.
- **Businesses served** Rentals, field service jobs, logistics shipments and fabrication jobs.
- **Scope** Shared record rendering and advisory permission previews. Declared next lists win. An empty list uses pinned operation ID order because the compiled effect omits the authored transition order key.
- **Grammar** The primary lives in the Next-step card. More holds archive, restore and transitions to blocked or unclassified states.
- **Test it yourself** Open an available rental. Choose Rent out and review its confirmation. Check Send to repair in the header and Retire in More. On a retired rental the card disappears. On an editable Item, Edit is visible.
- **Owed** Lead’s before/after rental and Item screenshots at desktop and phone widths, and full CI.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"UX-COMMAND-BAR","base":"4d076d159557b4302f061cc317509aca32f0d88a","head":"bd1ce5b08dd330dc02d70e104eebda1baeb2736e","changedPaths":["apps/web/src/component-registry.ts","apps/web/src/ledger-styles.ts","apps/web/src/surface-composition.ts","apps/web/src/surface-contract.ts","apps/web/src/surface-runtime.ts","apps/web/test/browser/composed-application.spec.ts","apps/web/test/browser/customer-defaults.spec.ts","apps/web/test/browser/customize-inspection.composed-application.spec.ts","apps/web/test/browser/inventory-locations.spec.ts","apps/web/test/browser/inventory-replenishment.spec.ts","apps/web/test/browser/look.composed-application.spec.ts","apps/web/test/browser/order-entry.spec.ts","apps/web/test/browser/order-pricing.spec.ts","apps/web/test/browser/price-list-pricing.spec.ts","apps/web/test/browser/purchase-pricing.spec.ts","apps/web/test/browser/receivables-credit.spec.ts","apps/web/test/browser/receiving.composed-application.spec.ts","apps/web/test/browser/sale-fulfillment.composed-application.spec.ts","apps/web/test/browser/sales-order.composed-application.spec.ts","apps/web/test/surface-runtime-contract.test.ts"],"symbols":[{"path":"apps/web/src/surface-composition.ts","name":"compositionNextStep"},{"path":"apps/web/src/component-registry.ts","name":"recordNextStep"}]}
```
