# PAYMENT-TYPED-ID-1 keeps a payment and a bill separate when their IDs match

Status: Built on HOLD-COMPANY-1, awaiting hosted evidence and independent review
CI tier: pull request

## For the owner

A company can make these records with the existing document, settlement
and deposit blocks in Customize. The design links each payment to a type
of bill. A payment and a bill of a different type may share a record ID.
Paying a bill, taking the payment off and funding a deposit must then
give the same balances as they do for separate IDs.

## Claims and decisions

1. Apply and undo lock the same rows in the same company. Record order comes first, with the debit target first on a tie. Each end keeps its own amounts, ledger and revision.
2. Review and confirmation require the actual source and target types. A record still cannot pay itself. No grant, posting rule or automatic action changes.
3. The private three-argument `open_item_target_shape` reads the operation already resolved from the grant’s release at consumption and at commit. The old two-argument check stays strict.
4. The native migration is `0541_payment_typed_id.sql`. Renumber it on the combined branch, where another packet also has number 0541.

## Test it yourself

`node --import tsx --import ./test/helpers/use-books-design.ts --test test/postgres/payment-typed-id.proof.ts`

In the paired example, a payment of 20 puts 3 on a bill of 8 and 2 on
a bill of 7. The balances become 15, 5 and 5. Undo restores 20, 8 and 7.
A confirmed deposit of 6 uses 6 of a payment of 13. The same ID on the
two types gives the same result. The stored approvals fail the check
with a missing source type or one changed to the target’s type.

## Controls and gates

- `payment-id-supplied` reproduces the first hosted refusal. A payment without a line table must skip another document’s supplied lines.
- `payment-id-applied` and `payment-id-unapplied` distinguish a bill’s own share from the payment total.
- `payment-id-reviewed` catches the old blanket refusal. `payment-id-self` catches permitting one record to pay itself.
- `acct-doc-core-lock-order` still tests the early target lock before posting.
- Local migration loading, lint, formatting and focused TypeScript diagnostics passed. The first hosted deposit proof passed. The two-bill case stopped at the receipt’s line check. The rerun, mutation tests and joined schema check are pending.
- The packet check observed six changed paths and one symbol. The native base has a duplicate BILLING-RULES-REDO-1 ledger row already corrected in BATCH-313.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"PAYMENT-TYPED-ID-1","base":"e3dbae0b827a4383eda15fbdc82b47a00f921935","head":"80569c03ae86abb6e06c9f5c48c25ef173c1d319","changedPaths":["db/migrations/0541_payment_typed_id.sql","packages/postgres-provider/src/open-item-capability-executor.ts","test/evidence/ACCT-DOC-CORE.expected-red.json","test/evidence/PAYMENT-TYPED-ID-1.expected-red.json","test/helpers/money-asks-world.ts","test/postgres/payment-typed-id.proof.ts"],"symbols":[{"path":"packages/postgres-provider/src/open-item-capability-executor.ts","name":"LockedEnd"}]}
```
