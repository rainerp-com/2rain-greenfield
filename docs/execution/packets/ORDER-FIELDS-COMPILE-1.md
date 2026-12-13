# ORDER-FIELDS-COMPILE-1 — Use one compiled definition for the configured order actions and fields

Status: Local checks passed. Hosted checks pending.
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49099247329

## Claims

One release can describe eleven order operations and six stock fields with new identities.

## Decisions

Keep the real compiler and the two stock readers. The test supplies the field-to-role mapping explicitly.

## Slices

The test resolves both post actions and checks six physical columns and all eleven renamed operations on the same release.

## Controls

Each lookup checks the authored identity and refuses the old one. An opposite-side lookup cannot provide the post action.

## Gates

Astra accepted `d6dc84dd8`. Both order definition suites passed locally with 83 tests. Hosted coverage runs with the follow-up that persists the mapping.

## Test it yourself

Run `node --import tsx --test test/unit/sales-definition.test.ts`.

## Filed

No posting or signed-in authoring claim in this test. The next packet removes the manual mapping.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"ORDER-FIELDS-COMPILE-1","base":"499df93210b411a9aa6c63707d92bf4da08111a2","head":"d6dc84dd89b13fe85575b4b8f39a9e65b12d7da0","changedPaths":["test/unit/sales-definition.test.ts"],"symbols":[{"path":"test/unit/sales-definition.test.ts","name":"compiledOrderRelease"}]}
```
