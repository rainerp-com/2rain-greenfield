# BUILDER-SALE-CORRECTION-1 — Correct a mistaken sale after the shipments return

Status: Merged in [PR #317](https://github.com/rainerp-com/2rain-greenfield/pull/317) at `909f5ce0f`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49507737655).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49475144768

## Claims

The original caller can retry a successful allocation release even after its rows have been archived. After returning two shipments, a separate financial correction can release the payment, void the receipt and void the invoice.

## Decisions

Only when allocation rows are missing, recover the original company from a matching accepted receipt and invocation. Require the same tenant, environment, principal, action, input digest, request key, source, company and ordered allocation IDs. Keep current gateway policy checks, confirmation, the locked idempotency lookup and the live checks for fresh writes.

## Slices

The [signed-in case](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49472891552/job/152297479192) returned four and then two units. The payment stayed allocated. Releasing it restored CAD 33.06 to both balances. Separate void operations mirrored each original account and amount. The stored documents retained their numbers and Void states. The archived allocation remained with the original invoice and receipt. Repeating the commands changed no figures.

## Controls

Band A. [Before the fix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49471898221/job/152294153066) the second release attempt could not find the archived row. [The controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49473838517) check exact replay and refusal on a fresh key, a changed revision and another actor.

## Gates

Astra accepted `9f8d70624`. All 14 local checks and [18 open-item checks](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49473310648/job/152298859197) passed.

## Test it yourself

Run `node --import tsx --test test/postgres/staff-stock-planning.test.ts test/postgres/open-items.test.ts`.

## Filed

The test supplied accounts, an opening receipt, permissions and signed gateway confirmations. It corrects a mistaken entry. No money went back to a customer. Browser interaction and membership revocation between retries were not tested.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-SALE-CORRECTION-1","base":"65e78afa6b6048231207926f7e27a89ed3dcad2c","head":"9f8d706243689f80888febfa4ffc8136c9d8413f","changedPaths":["packages/postgres-provider/src/open-item-capability-executor.ts","test/evidence/BUILDER-SALE-CORRECTION-1.expected-red.json","test/helpers/staff-applied-receipt.ts","test/postgres/open-items.test.ts","test/postgres/staff-stock-planning.test.ts"],"symbols":[{"path":"packages/postgres-provider/src/open-item-capability-executor.ts","name":"OpenItemCapabilityExecutor"},{"path":"test/helpers/staff-applied-receipt.ts","name":"staffAppliedReceipt"}]}
```
