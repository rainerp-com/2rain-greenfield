# PAYMENT-EARNED-DATE-1 checks when the bill’s own work was earned

Status: Awaiting hosted evidence
CI tier: pull request

## For the owner

A payment may arrive before work is finished. A payment and a bill can
also have the same record ID in their separate types. The bill still
has to wait until the work is earned. That date cannot stop the payment.
Voiding the payment must leave the bill and its work intact.

## Decisions

- The existing posting rule still refuses a bill whose own work has no earned date or a later earned date.
- Migration 0545 checks the company held by the writer. The lookup from 0544 matches each candidate line to its type and parent in the pinned release.
- A paper with no lines owns no supplied work. When two types fit the same line and parent the lookup refuses to guess.
- The void checks the order of billed shares for documents with lines. No paper without a line type can have a share of its own.
- No caller, grant, tax treatment or automatic action changes.

## Test it yourself

`node --import tsx --import ./test/helpers/use-books-design.ts --test test/postgres/payment-typed-id.proof.ts test/postgres/open-item-taxed-posting.test.ts`

Both examples use the same earlier payment date. One uses distinct IDs
and the other repeats the bill ID on the payment. Each applies 3 and 2
to bills of 8 and 7, removes the payments and voids the receipt. The
same work remains billed and the first bill retains its revision and balance.

## Controls and gates

- `payment-id-earned` restores the old rejection for unrelated work in the same company.
- `payment-id-void` repeats the first hosted void failure when an unrelated bill shares the payment ID.
- `g12-s2-earned-through` checks the two refusals for a bill’s own work.
- All 544 migrations loaded. Lint, formatting, targeted TypeScript checks and the independent read passed. The first hosted payment reached void, which mistook a bill’s shares for the payment’s. The rerun and the joined schema check are pending.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"PAYMENT-EARNED-DATE-1","base":"491d2624c79d590bb0bbea0b8fa3f14d368fba5d","head":"207a2fec609063c26a933fe0c99f998711307da3","changedPaths":["db/migrations/0544_payment_earned_date.sql","packages/postgres-provider/src/open-item-capability-executor.ts","test/architecture/expected-red-live-target.test.ts","test/evidence/PAYMENT-EARNED-DATE-1.expected-red.json","test/helpers/money-asks-world.ts","test/postgres/payment-typed-id.proof.ts"],"symbols":[]}
```
