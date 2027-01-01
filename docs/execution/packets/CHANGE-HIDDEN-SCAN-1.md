# CHANGE-HIDDEN-SCAN-1 follows exact references in large designs

Status: Awaiting joined evidence
CI tier: pull request

## For the owner

A program must wait for permission to see a new field. A calculation can reveal that field, even through several other records. Looking up the calculations in a large design now takes less time. The owner’s choices and the order in which fields appear are unchanged.

## Decision

For up to eight hidden fields, keep the direct check. For larger sets, look up exact quoted names once in each stored expression. Include keys and names that can appear later in the same chain. Preserve the literal check for a name containing a quote. No new storage, grants, setup or access.

## Proof

`node --import tsx --test --test-name-pattern='a wide choice|what is worked out from a hidden field' test/unit/role-reads.test.ts`

Both tests passed. The new check compares ordered answers to the previous scan in 72 combinations of initial size and declaration order. It includes partial names, escaped and stringified text, keys and cycles.

Each of `hidden-scan-chain`, `hidden-scan-exact`, `hidden-scan-quoted` and `read-scope-worked-out-goes-with-it` failed its declared assertion and passed on restoration. The existing control moved with indentation. Both manifest checks, formatting, lint and TypeScript diagnostics on the changed files passed.

A synthetic check with 2,200 fields waiting, 500 calculations and four dependencies in reverse order took a median 1,057 ms before and 1.43 ms after on a shared machine, over five samples after warm-up. Each run checked the same ordered result. This times only the lookup. The check with one hidden field and eight calculations took less than 0.03 ms per call in every batch.

The record check found four paths. Its only finding was the existing duplicate BILLING-RULES-REDO-1 in the native ledger.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"CHANGE-HIDDEN-SCAN-1","base":"6ca597e2c1f4d8d32afe63e68dbc7560b0b9fcdc","head":"1accef9eafbd7cb491bb532e264bade3dcf2c938","changedPaths":["packages/canonical-model/src/role-reads.ts","test/evidence/CHANGE-HIDDEN-SCAN-1.expected-red.json","test/evidence/READ-SCOPE-1.expected-red.json","test/unit/role-reads.test.ts"],"symbols":[]}
```
