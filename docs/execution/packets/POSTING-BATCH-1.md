# POSTING-BATCH-1 — Create a document and its posting rule together

Status: evidence_ready, integrated CI passed, queue pending
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49055672147

## Claims

1. A change set can create an open item and its posting rule together. The server records the posting direction, side, line type, rule ID and optional account field on the compiled target.
2. A missing target or a different existing pin stops the draft before it can be stored. A caller still cannot choose the stored shape.

## Decisions

The parent application has no shape for a newly declared type. Keep that provisional member free of undefined values. The compiler checks the declaration against the other members of the same change. Resolve its target from the compiled candidate before encoding the payload. Replay reads the saved choice. The posting engine, roles, compiler and language are unchanged.

## Controls

- `posting-batch-record` drops the server pin when the parent lacks the new type.
- `posting-batch-rebind` silently replaces an existing pin when the debit or credit side changes.

## Gates

A single change declaring a type and posting first reproduced `CANON_VALUE_UNSUPPORTED` on 501c6e44d. The same test passed on 5d3649c2d. Six combined changes also applied and replayed with identical authored definitions in memory. Formatting, focused ESLint, semantic TypeScript checks of the four changed files and 2,789 static control checks passed.

Both unit suites passed. The [focused runs](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49037780271) include the PostgreSQL test that reads the saved payload, rejects a caller-supplied pin, then drafts and issues the invoice. Both [controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49037784558) passed. The record check reported unrelated historical findings and none for this packet. Full CI belongs to the integrated train.

## Test it yourself

Run `node --import tsx --test --test-name-pattern='a new document and its posting' test/unit/docgen-bill-customize.test.ts`. Expect a pass for the new item and posting together, canonical replay, missing target and changed side.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"POSTING-BATCH-1","base":"501c6e44d2983e40af287ab18ce6cba150751cd4","head":"5d3649c2d88fa0ad108e4c26619578aa8758022a","changedPaths":["packages/customization/src/patch.ts","packages/postgres-provider/src/customization-service.ts","test/evidence/POSTING-BATCH-1.expected-red.json","test/postgres/docgen-bill.test.ts","test/unit/docgen-bill-customize.test.ts"],"symbols":[{"path":"packages/customization/src/patch.ts","name":"preparePatchForRecording"},{"path":"packages/customization/src/patch.ts","name":"pinCompiledPostings"},{"path":"packages/postgres-provider/src/customization-service.ts","name":"PostgresCustomizationService"}]}
```
