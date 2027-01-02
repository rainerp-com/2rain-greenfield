# CHANGE-COUNT-1 records what a financial change must preserve

Status: CODE FINAL (checks pending)
CI tier: pull request

A change that ends on a live design may leave an open bill, posted work or a payment that a person can still take back. Each of the 37 kinds that can hold money on this base now says what stays, what to count and which correction to keep. The review follows each form's existing declaration. For example, an action that asks whether a credit limit is met needs a financial review, while one that checks for a file does not.

## Closed scope

- The table contains no authority to end a change. It supplies no new reversal, no tax decision and no payment. The existing posting-rule exception is unchanged. The worker, real sign-in, activation and buttons remain closed to any extension here.
- The ordinary change inventory has 132 members on this base. The unit test checks every descriptor, each conditional form and every declared kind of action guard. Missing or unused financial rows fail. The 16 further kinds that hold stock or a signature without money need separate treatment.
- Migration 0554 (0515 on the original branch) adds only `north_star_internal.change_under_way`. It runs with the invoker’s authority and has no login grant. Only the fixture owner uses it. Unknown sources, a different release or generation, unknown bindings and filtered tables supply no answer. A verified zero is different.
- For posted work, the latest rule entry for a record determines whether a post still stands, using the order and scope from 0210. A reversal removes it from this count. Posting again puts it back once.
- An open signature obligation counts once by company, record type and signature field. This says nothing about whether an invitation can be used. A finished obligation leaves the count.
- The existing 0480 and 0512 release checks for clocks, bookings and approvals stay as they are. They do not provide a company-qualified count for these new sources. Before any future use, the caller must prove access to the complete scope and recheck in the switch transaction.

## Evidence

- Four tests in taken-off-options passed. Focused TypeScript diagnostics, declaration checks and ESLint passed for the changed source and tests. The 13 migration control checks passed and 10,472 registered deliberate breaks still named live text.
- The two PostgreSQL files passed in run 53136654925. Run 53136658825 confirmed seven deliberate breaks. The eighth, change-count-field, returned zero for the wrong type. Its first crossed pair failed before the second crossed pair named in the manifest. The restored suite passed all 28 tests. The manifest now names the first failure exactly. Its rerun, combined build and combined schema remain due.

```record-claim
{"schemaVersion": "northstar.record-claim/v1", "packet": "CHANGE-COUNT-1", "base": "cbbd30099fa464c593b2eb0b0c16bea9f85930b4", "head": "04933a41976e23fe6647480f9c846a8a0b8a7def",
 "changedPaths": [
  "db/migrations/0515_change_under_way.sql", "packages/customization/src/live-money.ts", "test/architecture/expected-red-live-target.test.ts",
  "test/evidence/CHANGE-COUNT-1.expected-red.json", "test/helpers/change-count.ts", "test/postgres/contract-signatures.test.ts", "test/postgres/posting-rule-step.test.ts",
  "test/unit/taken-off-options.test.ts"
 ],
 "symbols": [
  {"path": "packages/customization/src/live-money.ts", "name": "MONEY_EFFECTS"},
  {"path": "packages/customization/src/live-money.ts", "name": "MONEY_UNDER_WAY"},
  {"path": "packages/customization/src/live-money.ts", "name": "moneyEffectOf"},
  {"path": "test/helpers/change-count.ts", "name": "privateCount"}
 ]
}
```
