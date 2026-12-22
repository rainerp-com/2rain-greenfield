# BUILDER-CUSTOMER-RELEASE-PROOF-1 — Correct a customer receipt on the signed-in payment page

Status: Built; integrated branch verification in progress. Tier: Behavioral (test and helper files only).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/50227968177

## Claims

1. In the returned-sale journey a customer receipt applied to an invoice is released through the signed-in payment page over HTTP, with one release form per verified allocation.
2. Review records no approval; the confirmation form carries a grant and no caller-supplied key. A changed field or a supplied key is refused with 422.
3. After confirmation the payment and invoice balances reopen, the application is archived and the journal is unchanged. Confirming again replays the same result.
4. The supplier and customer journeys share one form reader, listener choice and approval check (`test/helpers/staff-payment-form.ts`).
5. The direct service release stays for refund and service journeys.

## Decisions

Reuse the supplier release helper rather than a customer-only copy, so one reader keeps both journeys honest (building blocks, not features).

## Slices

`test/helpers/staff-applied-receipt.ts` (customer release on the page), `staff-payment-form.ts` (shared helpers), `staff-supplier-settlement.ts` (now uses them).

## Controls

None: no silent-harm claim. The journeys assert the stored application, balances, approvals and ledger directly.

## Gates

Hosted [run](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50215571062): supplier journey 239 s, stock cycle 723 s, return refund 963 s.
[Integrated full run](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50227968177).

## Test it yourself

`node --import tsx --test test/postgres/staff-supplier-settlement.test.ts test/postgres/staff-return-refund.test.ts` (PostgreSQL via `scripts/dev/fake-docker.sh`).

## Filed

Operators still grant the first role and designate stock accounts; this packet changes neither.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-CUSTOMER-RELEASE-PROOF-1","base":"11058477c070a9a21476d8a6a4176bd4000983d4","head":"315117f4d0faa44d430cff561eac8105ed1be63d","changedPaths":["test/helpers/staff-applied-receipt.ts","test/helpers/staff-payment-form.ts","test/helpers/staff-supplier-settlement.ts"],"symbols":[]}
```
