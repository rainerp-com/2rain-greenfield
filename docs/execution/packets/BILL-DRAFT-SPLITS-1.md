# BILL-DRAFT-SPLITS-1 — Read the original receipt credit for each saved bill line in PostgreSQL

Status: Merged in [PR #323](https://github.com/rainerp-com/2rain-greenfield/pull/323) at `a2969b6ab`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49656638686).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49641688015

## Claims

An internal check independently calculates how much of a receipt each saved line would clear. The proposed entry requires agreement on every line and original credit.

## Decisions

The private SQL function uses the release and stored draft to locate quantities, products, receipt lines and currency. It locks distinct movements together, applies the existing allocation rule and checks the exact stored amount of each line. The caller holds the release and record locks. The existing order, unit, supplier and price checks still apply.

## Slices

The [signed-in test](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49633018725/job/152859150488) saved two and three units against the same receipt. The split was CAD 8 and CAD 12. Swapping those amounts left the total at CAD 20 and failed the line check. The test supplied permissions and accounts. The read recorded no issue, settlement or additional journal.

## Controls

Band A. [Fourteen controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49633027608) exercise private access, stale revision, amounts, quantities, missing and repeated lines, original movement, account and entry identity and the call from the internal proposal.

## Gates

Astra accepted `f27c73327`. The [snapshot run](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49630496399) changed only the private function. The 19 focused cases, three hosted PostgreSQL cases and fourteen controls passed at `3907fcfd7`. The first full run flagged an outdated control count. Only the generated test count changed, from 1169 to 1174. All 14 local checks and the full branch matrix passed at `f27c73327`.

## Test it yourself

Run `node --import tsx --test test/unit/match-clearing.test.ts`.

## Filed

This adds no runtime privilege. The SQL calculation assumes an authorized caller holding draft locks. It cannot authorize a bill, verify the full comparison by itself, consume a receipt or write a journal.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BILL-DRAFT-SPLITS-1","base":"8a39149f867a7e73d056173578262d57118fa30c","head":"f27c73327b94738e609556d3a7c488cd219205f4","changedPaths":["db/migrations/0177_bill_draft_splits.sql","db/schema.snapshot.json","packages/postgres-provider/src/receipt-issue-review.ts","test/architecture/expected-red-live-target.test.ts","test/evidence/BILL-DRAFT-SPLITS-1.expected-red.json","test/postgres/staff-receipt-payable.test.ts","test/unit/match-clearing.test.ts"],"symbols":[{"path":"packages/postgres-provider/src/receipt-issue-review.ts","name":"verifyDraftSplits"},{"path":"packages/postgres-provider/src/receipt-issue-review.ts","name":"reviewReceiptIssue"}]}
```
