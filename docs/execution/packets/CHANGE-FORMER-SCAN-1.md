# CHANGE-FORMER-SCAN-1 follows earlier prices and calculations

Status: Awaiting joined evidence
CI tier: pull request

## For the owner

An earlier calculation or copy may have left a price on a record. The price stays hidden from anyone without permission to see it while earlier designs load. Checking a wide set of these fields now uses the same lookup as the design.

## Decision

The runtime passes its full list of copies and calculations to the shared check. The caller still chooses which prices to show and receives the same fields in the same order. The release cache, company and role checks, and access grants are unchanged.

## Proof

`node --import tsx --test test/unit/agreed-prices.test.ts`

Both tests passed. The existing release uses real compiled rates, totals and an invoice. The new case compares the runtime result with the previous check for six list sizes. It includes a reverse chain, a cycle, a longer name and a quoted name inside text. Both focused role checks also passed, including 72 comparisons of insertion order.

`former-scan-all` cut off the list after 50 and failed at the missing late calculation. The restored test passed. The `ext-agreed-price-copy-shown` control now removes the dependencies at the shared call. It keeps the same PostgreSQL test and assertion. Its run belongs to hosted verification.

On a shared machine, five samples after warm-up with 2,200 waiting fields and 500 calculations whose results were already withheld took a median 558 ms before and 2.58 ms after. With four new results in reverse order the medians were 3,210 and 2.30 ms. Load varied considerably. This measures one synthetic runtime check, excluding the database and request handling.

Four manifests, formatting, lint and focused TypeScript diagnostics passed. The record check saw five paths and reported only the native ledger’s duplicate BILLING-RULES-REDO-1.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"CHANGE-FORMER-SCAN-1","base":"ed749a2bcc3f5ec43fa6b47663cfc61c1ad43474","head":"bb829d5a15cbd062cd37d2cc7809028690671643","changedPaths":["packages/canonical-model/src/role-reads.ts","packages/runtime/src/agreed-prices.ts","test/evidence/CHANGE-FORMER-SCAN-1.expected-red.json","test/evidence/EXT-FIELDS-1.expected-red.json","test/unit/agreed-prices.test.ts"],"symbols":[]}
```
