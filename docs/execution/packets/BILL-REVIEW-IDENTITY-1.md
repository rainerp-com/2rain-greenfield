# BILL-REVIEW-IDENTITY-1 — Reject a stale receipt comparison even when the price did not change

Status: Merged in [PR #322](https://github.com/rainerp-com/2rain-greenfield/pull/322) at `fe2d9131d`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49627764444).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49605780871

## Claims

The internal payable check can require the same bill, source records, release and open credits as an earlier review. An unchanged hold stays held.

## Decisions

Keep the price decision digest intact. Include the current locked quantities and cents, original accounts and journal lines, and saved revisions in a separate digest. Sort locked credits by movement identity. Do not expose it on a screen or accept it as authority to post.

## Slices

The [database test](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49603127262/job/152751838238) staged a one-unit CAD 4 settlement. The same draft still compared at CAD 15.99. The price decision stayed unchanged but the earlier receipt comparison was refused. Voiding all staged splits restored the original comparison. These changes ran inside a transaction that rolled back.

## Controls

Band A. [Thirteen controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49603143760) cover the new digest, balance changes and stale checks, plus the existing lock, read-only and hold controls.

## Gates

Astra accepted `84251fcb2`. All 14 local checks, 17 focused tests, both hosted PostgreSQL cases, thirteen controls and the full branch matrix passed.

## Test it yourself

Run `node --import tsx --test test/unit/match-clearing.test.ts`.

## Filed

This is an internal precondition on the comparison. It is independent of the issue approval and cannot post a journal or record a settlement. Keep the stock expense refusal in place.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BILL-REVIEW-IDENTITY-1","base":"4089f32abe92d99ac07c0e9f5864380cfef1e656","head":"84251fcb2973e826d7e2c29b8f305e52f634f7cb","changedPaths":["packages/postgres-provider/src/match-evaluation.ts","packages/postgres-provider/src/matched-credits.ts","packages/postgres-provider/src/stored-charge-preview.ts","test/evidence/BILL-PAYABLE-RECHECK-1.expected-red.json","test/evidence/BILL-REVIEW-IDENTITY-1.expected-red.json","test/helpers/receipt-history.ts","test/unit/match-clearing.test.ts"],"symbols":[{"path":"packages/postgres-provider/src/stored-charge-preview.ts","name":"receiptComparisonDigest"},{"path":"packages/postgres-provider/src/stored-charge-preview.ts","name":"recheckStoredPayable"}]}
```
