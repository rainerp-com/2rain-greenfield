# RECEIVE-ROLES-1 — Resolve receiving records from the release's links

Status: Built on TRAIN-9 at 605dc82a8, integrated CI passed, queue pending
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49055672147

## Claims

1. The receipt, receipt line, order, order line and received total use the endpoints of six declared links. The stock ledger uses its existing movement identity. All six roles require separate company-owned tables in the same namespace.
2. The production receiving, posting and reconciliation paths continue to call receiptBinding. Supplied product and standalone purchasing releases use their exact link IDs. An unrelated application without these receiving markers returns no binding.
3. A typed set of exact relation IDs selects another graph even when the supplied records coexist. The test exercises this at the storage resolver, including a renamed order behind unchanged links and a second record bearing its former name.
4. A crossed order line, wrong parent ownership, duplicated relation, missing entity scope or shared physical table is refused before the writer starts.

## Decisions and limits

- Keep the posting kernel, permissions and release bytes unchanged. Neither a browser nor a command supplies this binding.
- This is the entity and relation portion of B1. The compiler still needs to emit per-operation bindings and select them on replay. Fields, state and option IDs, routing, grants and the posting writer inventory still have supplied dependencies. No owner-built order is claimed to post here.

## Gates

- Workspace typecheck, focused lint and formatting, six role tests, first-party name baseline and 2,687 static mutation targets passed.
- A local comparison of all nine checked-in storage payloads found the same six entities and six relation columns under both selectors in every release.
- [Four independent controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49031717123) passed at 6ca1b499d. They restore name selection, omit the order-line check, relax parent ownership and remove company scope.
- [Focused workflow](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49031722492) covers purchasing definitions, receipt authorization, order endings, accounting and stock posting. The full matrix remains due on integration.

## Test it yourself

Run `node --import tsx --test --test-name-pattern=RECEIVE-ROLES-1 test/unit/purchasing-definition.test.ts`. Expect six passes, including separate supplied and renamed orders, refusal of a cross-order link and refusal of tenant-wide received quantities.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"RECEIVE-ROLES-1","base":"605dc82a8aea0551bd6c3094029d6601583d8151","head":"6ca1b499d023e894b288cf610089819a347a991b","changedPaths":["packages/postgres-provider/src/goods-receipt.ts","test/evidence/RECEIVE-ROLES-1.expected-red.json","test/unit/purchasing-definition.test.ts"],"symbols":[{"path":"packages/postgres-provider/src/goods-receipt.ts","name":"receiptBinding"},{"path":"packages/postgres-provider/src/goods-receipt.ts","name":"receiptRelation"}]}
```
