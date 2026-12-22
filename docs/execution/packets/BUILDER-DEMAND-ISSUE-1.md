# BUILDER-DEMAND-ISSUE-1 — Offer separate stock confirmation on an outgoing plan

Status: Merged in [PR #295](https://github.com/rainerp-com/2rain-greenfield/pull/295) at `2b60b4faa`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49188209305).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49179336561

## Claims

An author can explicitly add a stock button to a new outgoing plan. The approved line, item, location and quantity drive the slip. Ordinary supply and demand choices still create planning figures alone.

## Decisions

Keep the stock button independent of the lifecycle. Display the separate confirmation and manual close in the form and both decisions. Rebuild the entire saved choice during verification. A companion progress record remains a separate planning option.

## Slices

The [combined billing test](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49178962473/job/151287103345) installed the generated definition, issued six of ten, settled the CAD 33.06 invoice and closed the request. Closing preserved the movements and payment. The [staff test](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49178962473/job/151287103276) checks preview and rejection when the saved choice loses its stock action.

## Controls

[Three controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49179126829) change valuation, remove the manual close advice and replace supply with demand. The direction control follows the new selector and keeps its original failure assertion.

## Gates

Astra accepted `0f9c50630`. Four focused unit and rendering tests, lint and TypeScript passed. The mutation manifest check found all 2,932 entries.

## Test it yourself

Run `node --import tsx --test test/postgres/staff-stock-planning.test.ts`.

## Filed

The slip can be prepared in any state. Issuing it does not remove the planning commitment. Close the plan separately after issue to avoid double counting demand. This proof does not measure the projection after closing, publish the combined choice from a blank tenant or post a cost journal.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-DEMAND-ISSUE-1","base":"c49fbe4d7a76337b4bd48e3c88c2d551929c90c1","head":"0f9c50630afaafa9e507104221c90744923d132d","changedPaths":["apps/web/src/app-server.ts","apps/web/src/component-registry.ts","apps/web/src/surface-runtime.ts","apps/web/test/surface-runtime-contract.test.ts","packages/canonical-model/src/record-members.ts","packages/customization/src/linked-document-draft.ts","packages/postgres-provider/src/staff-field-preview.ts","test/evidence/BUILDER-DEMAND-ISSUE-1.expected-red.json","test/evidence/BUILDER-ITEM-PLANS-1.expected-red.json","test/postgres/builder-line-billing.test.ts","test/postgres/staff-stock-planning.test.ts","test/unit/customization.test.ts"],"symbols":[{"path":"packages/customization/src/linked-document-draft.ts","name":"draftLinkedDocument"},{"path":"packages/customization/src/linked-document-draft.ts","name":"matchesLinkedDocument"}]}
```
