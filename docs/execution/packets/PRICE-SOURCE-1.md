# PRICE-SOURCE-1 — Reuse catalog pricing on another document

Status: BUILT at full CI green (run 48954813713)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/48954813713

Behavioral. No Critical path touched. No stops.

## Claims

1. Sales order entry and stored resolution consume one catalog price binding. The generated Sales application matches the checked-in authored bytes, including its override declaration.
2. A compiled service visit editor previews the dated quantity break. Its writer resolves the price, captures the winning row and revision despite forged evidence, reprices on hours, and falls back to the item after expiry.
3. Revoking only the service override blocks a manual price. Restoring it permits an above-floor price with actor evidence. The compiler refuses missing item fields, incompatible quantities, overlapping evidence roles and an override permission on another line.

## Decisions

- Keep the binding inside trusted package composition. Item catalog, ranked lists, currencies, dates, refusal codes and floor still use the existing engine. Each destination declares its own override permission. The builder grants nothing.
- The service visit exists only in tests. A first-party fixture adds the declaration to a patched package and provides catalog lookups over scalar IDs and full-precision price slots. Ordinary Customize links are relations and custom decimals have too little precision. There is no owner-facing binding, new public syntax, migration or installed service module.

## Slices

- Sales remains the shipped consumer. Service visit exercises the same editor and operation gateway on a separately compiled document.

## Controls

- `price-source-preview-break` removes preview tiers. The service preview loses the dated break.
- `price-source-evidence` swaps the source row and actor outputs. The independent SQL read of the service line detects the swap.
- `price-source-override` uses ordinary line update rights. The denied override succeeds.

## Gates

- Local checks passed for generated authored bytes, app and demo releases, typecheck, focused lint, formatting, Sales and workspace unit tests, service PostgreSQL test and static expected-red validation. A search exclusion probe stopped the initial preview and evidence controls before their pricing assertions. The fixture now uses the existing searchable currency field type for the three-letter code. The last local permission control timed out after 300 seconds. No limit was changed.
- [All three controls passed independently](https://github.com/rainerp-com/2rain-greenfield/actions/runs/48957202349) on a2348d0a9. [Full CI](https://github.com/rainerp-com/2rain-greenfield/actions/runs/48954813713) passed on 61fb8bfe8, the same tree as a2348d0a9 on main 7e2e4c574. The review and merge queue remain separate.

## Test it yourself

- Run `node --import tsx --test --test-name-pattern="service visit preview" test/postgres/price-lists.test.ts` to exercise the service editor and inspect its persisted prices.
- Run `node --import tsx --test --test-name-pattern="catalog prices require" test/unit/sales-definition.test.ts` for compile refusals.

## Filed

None.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"PRICE-SOURCE-1","base":"7e2e4c574c275816c0878add7f39bf2ef3ecfcc9","head":"4b4dcfc50ff18c29f2fdd0a8e204d726ca8c6824","changedPaths":["packages/domain/src/app/order-entry.ts","packages/domain/src/catalog/price-source.ts","packages/domain/src/sales/definition.ts","test/evidence/PRICE-SOURCE-1.expected-red.json","test/helpers/price-source-fixture.ts","test/postgres/price-lists.test.ts","test/unit/sales-definition.test.ts"],"symbols":[{"path":"packages/domain/src/catalog/price-source.ts","name":"bindCatalogPricing"},{"path":"packages/domain/src/sales/definition.ts","name":"salesPriceSources"},{"path":"test/helpers/price-source-fixture.ts","name":"servicePricingFixture"}]}
```
