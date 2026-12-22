# BUILDER-SLIP-LIMIT-1 — Set a maximum per line on each stock slip

Status: Merged in [PR #300](https://github.com/rainerp-com/2rain-greenfield/pull/300) at `d52497944`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49235819759).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49218523611

## Claims

A signed-in author of a decimal demand plan with a stock action can name an optional field for the maximum to issue from each line on a slip. The operator enters that limit on the line. Each draft uses the smaller of the limit and the outstanding quantity. A slip still needs separate confirmation.

## Decisions

Keep the request quantity as the basis for the stock list. Calculate each draft under the original locks from the confirmed quantities on that source line. Refuse nonpositive limits when drafting. Reserve reader 120 for plans using this feature. The generated slip supports twenty whole digits plus the quantity scale. Older plans keep their previous storage and behavior.

## Slices

The [signed-in case](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49216035284) issued a six-unit request at once with an eight-unit limit. The same plan with a four-unit limit issued four then two, refused a third issue and reversed the first slip before the second. The [precision case](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49217540471) checks the actual stored quantities and links for two lines of the same item. One uses eleven whole digits and nine fractional digits.

## Controls

Band A. [Nine controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49216625513) exercise the maximum, remainder, positivity, required field, scale, reader, applied binding, signed field and stored draft. [Three further controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49217546609) cover whole digits, generated precision and changing the draft to reuse the first line limit.

## Gates

Astra accepted `231013b1e`. Astra identified that the original decimal slip was narrower than the request and asked for same-item coverage. Both changes are included. All 14 local preflight steps passed. The language ledger records the optional binding outside the G2 corpus.

## Test it yourself

Run `node --import tsx --test test/postgres/staff-stock-planning.test.ts`.

## Filed

The limit is stored on the line. The operator cannot choose a different quantity with each click. Returns still reverse a whole slip. The two-line case checks a draft. It does not post those large quantities. Purchasing and account setup are supplied.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-SLIP-LIMIT-1","base":"cf2533c2059eb17d327508edf1ee61f9b9e3a821","head":"231013b1e1a875f465250c30c3079afdb2e143f8","changedPaths":["apps/web/src/app-server.ts","apps/web/src/component-registry.ts","apps/web/src/surface-runtime.ts","apps/web/test/surface-runtime-contract.test.ts","packages/canonical-model/src/document-posting-engines.ts","packages/canonical-model/src/line-stock.ts","packages/canonical-model/src/reader-rungs.ts","packages/customization/src/apply/line-stock.ts","packages/customization/src/line-stock.ts","packages/customization/src/linked-document-draft.ts","packages/customization/src/render.ts","packages/postgres-provider/src/line-stock-draft.ts","packages/postgres-provider/src/staff-field-preview.ts","test/evidence/BUILDER-SLIP-LIMIT-1.expected-red.json","test/fixtures/g2/language-conformance/decisions/BUILDER-SLIP-LIMIT-1.json","test/helpers/builder-stock-books.ts","test/helpers/staff-booked-issue.ts","test/postgres/staff-stock-planning.test.ts","test/unit/customization.test.ts","test/unit/line-stock-customize.test.ts"],"symbols":[{"path":"packages/canonical-model/src/line-stock.ts","name":"limitedSlipQuantity"},{"path":"packages/customization/src/linked-document-draft.ts","name":"draftLinkedDocument"}]}
```
