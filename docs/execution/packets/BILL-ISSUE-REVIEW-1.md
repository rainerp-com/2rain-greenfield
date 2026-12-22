# BILL-ISSUE-REVIEW-1 — Propose both journal lines for an exact bill against a receipt

Status: Merged in [PR #323](https://github.com/rainerp-com/2rain-greenfield/pull/323) at `a2969b6ab`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49656638686).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49628538904

## Claims

An internal check proposes a debit to the original receipt clearing account and an equal credit to the supplier payable for a matching untaxed draft. It rejects an earlier proposal if the mapping changes.

## Decisions

Check the released issue action and permission. Recheck the saved bill and receipt under lock. Compare each line with independent posting facts. Require exact amounts on every line, even if differences would cancel. Include both accounts, the day, the account map version and the locked comparison in the review digest.

## Slices

In the [signed-in scenario](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49624175409/job/152827493088) the owner selected the supplier and price on the order. The test supplied ledger setup and the issue permission. The internal proposal identified CAD 20 on each side. A missing or ambiguous payable account blocked it. Changing the mapping invalidated the previous proposal. The test rolled back the account changes.

## Controls

Band A. [Thirteen controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49624186950) cover line identity, amounts, holds, issue permission, journal accounts, ambiguous destinations and stale reviews.

## Gates

Astra accepted `8a39149f8`. All 14 local checks, 18 focused unit cases, three hosted PostgreSQL cases, all thirteen controls and the full branch matrix passed.

## Test it yourself

Run `node --import tsx --test test/unit/match-clearing.test.ts`.

## Filed

The internal result is not an approval. No staff screen consumes it yet. It consumes no grant, posts no journal and creates no claim. Keep the existing stock expense refusal until issue, allocation and reversal can be enforced together. Price variance and tax remain outside this case.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BILL-ISSUE-REVIEW-1","base":"84251fcb2973e826d7e2c29b8f305e52f634f7cb","head":"8a39149f867a7e73d056173578262d57118fa30c","changedPaths":["packages/postgres-provider/src/receipt-issue-review.ts","packages/postgres-provider/src/stored-charge-preview.ts","test/evidence/BILL-ISSUE-REVIEW-1.expected-red.json","test/postgres/staff-receipt-payable.test.ts","test/unit/match-clearing.test.ts"],"symbols":[{"path":"packages/postgres-provider/src/receipt-issue-review.ts","name":"reviewReceiptIssue"},{"path":"packages/postgres-provider/src/receipt-issue-review.ts","name":"receiptIssueLines"}]}
```
