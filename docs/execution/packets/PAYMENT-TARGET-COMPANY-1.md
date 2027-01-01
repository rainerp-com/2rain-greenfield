# PAYMENT-TARGET-COMPANY-1 matches the bill in the paying company

Status: Awaiting hosted evidence
CI tier: pull request

## For the owner

Two companies can make bills with the same record ID. A payment or
credit in one company must reach its own bill. The other company’s draft
must stay unchanged. A bill held only by that other company is refused.

## Decisions

- Apply and issue with application still require one live owner of the source. Count the matches in that company separately for each requested target.
- A missing target stops the whole payment. A bill held only elsewhere still gives the existing company refusal.
- The credit check can run before the invocation receipt exists. Migration 0546 reads the source’s company from its released type and checks the fresh application rows against the grant, including the order, target and amount.
- The total and currency come from that company’s bill. The existing rule for how much the credits can take stays in place.
- No new permission, grant, operation, tax rule or choice of account.

## Test it yourself

`node --import tsx --import ./test/helpers/use-books-design.ts --test test/postgres/payment-target-company.proof.ts test/postgres/credit-invoice-typed.test.ts`

The example creates both companies and all papers through ordinary
operations. With both bills present, 2 of a payment and a credit of 3
pay 5 of a bill of 8. Both drafts in the other company stay unchanged.
The test also asks for a missing bill alongside the one found twice.

## Controls and gates

- `payment-target-owner` catches the second draft stopping a payment.
- `payment-target-missing` catches an extra draft standing in for a missing bill.
- `payment-target-credit` catches looking up the total in both companies.
- `typed-credit-after-line-credit` still rejects a credit over the billed total.
- Before the repair, the hosted test reached the matching bill and refused it as missing. All 545 migrations loaded. Formatting, lint, focused TypeScript checks and the six-path record check passed. The hosted rerun, controls and joined schema check are pending.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"PAYMENT-TARGET-COMPANY-1","base":"6413b5a285ee2c6b958ce2d1a0ad37950e0877f5","head":"cc31947bf9bc37548f6306871df6dd90d2c10d7a","changedPaths":["db/migrations/0545_payment_target_company.sql","packages/postgres-provider/src/open-item-capability-executor.ts","test/architecture/expected-red-live-target.test.ts","test/evidence/CREDIT-PART-1.expected-red.json","test/evidence/PAYMENT-TARGET-COMPANY-1.expected-red.json","test/postgres/payment-target-company.proof.ts"],"symbols":[]}
```
