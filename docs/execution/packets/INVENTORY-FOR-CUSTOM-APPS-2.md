# INVENTORY-FOR-CUSTOM-APPS-2 — A receipt drafted by the Builder form takes ordinary case prices; entered units posted end to end

Status: BUILT (review fixes done; gates green in lane; full CI rides the orchestrator batch)
Branch `packet/INVENTORY-FOR-CUSTOM-APPS-2` cut from `packet/INVENTORY-FOR-CUSTOM-APPS-1` at `c4b2423f2` (accepted on re-review). No migration, permission, grant, reservation or stock-account change. Record-claim head `a6625e145` is the final code head; only this record's docs commit follows it.
CI tier: full https://github.com/arpabove/arp/actions/runs/50594610357

## What the owner hit first, and what changed
A priced receipt from the "Lines can be entered in any unit" checkbox drafted "Entered unit cost" at 18 places, so the line value was compared at 18 places and one case of 12 at 10.00 (0.833333333333333333 each, 12 x that = 9.999999999999999996) refused `UNIT_COST_NOT_EXACT`. Only prices that divide evenly saved.
- **Form field.** `linked-document-draft.ts` drafts "Entered unit cost" at precision 24, scale 4 (a currency's places, ISO 4217 at most 4); the stock "Unit cost" stays 38/18. `matchesLinkedDocument` replays by re-drafting, so it matches unchanged.
- **Cost per stock unit, rounded once.** `exactUnitCost` rounds price x d / n to the stock cost's scale, half-even, then checks that stock quantity x cost rounds like entered quantity x price at every place from 0 up to max(entered places, min(cost places, 4)), half-up as the receipt posting rounds (`roundHalfUp`, `freezeReceiptCosts`). Only if the nearest cost fails and the other neighbour at the same scale passes is the other stored (three-pack at 10.15: 3.383333333333333334, because ...333 x 3 = 10.149999... rounds to 10.1 at one place).
- **Where the remainder goes.** The part below the cost's 18th place (4e-18 on 1 CS of 12 at 10.00) stays in the exact value fact (`value_delta` 9.999999999999999996). The receipt's single rounding per document and currency books 10.00 (`minor_delta` 1000). No cent moves to another line or account. A stock cost cut to 2-4 places compares at those places and refuses a price that does not divide evenly. The approval sentence now says so.

## Review items → what changed (second review, of c4b2423f2)
- Announce 1 (form refuses most case prices) → form field at 4 places; exact once-rounded cost as above. Tested through the form-drafted field: unit (drafted scales 24/4 and 38/18, 1 CS of 12 → 0.833333333333333333; 2-place cost refuses) and PostgreSQL (`entered-units-posting`: the form's own receipt stores 12 EA at 0.833333333333333333 and posts 12 EA, `minor_delta` 1000). Controls `form-drafts-entered-price-at-18-places`, `nearest-cost-kept-when-it-rounds-away`.
- Announce 2 (short stock cost refuses non-terminating prices) → approval sentence: "kept at fewer places (two, say), “Unit cost” refuses any price that does not divide evenly by the conversion". Unit assertion.
- Announce 5 (no slip or receipt posted end to end) → `test/postgres/entered-units-posting.test.ts`: (1) the form-drafted receipt in cases, readied, confirmed through the kernel review and posted (12 EA, frozen value 10.00); (2) the same, then a form-drafted shipment line of 2 PK (pack of 4) taken: one slip with 8 EA copied, confirmed, issue movement −8 EA.
- LOW-1 (clear on an already-direct line erased its price) → `quantity-mutation.ts`: the price goes with a clear only when the prior line was converted (`dropPrice`); a direct line keeps its price and reconverts at 1/1. PostgreSQL case (5 EA at 1.25 saved again as 6 EA keeps 1.25/1.25). Control `direct-line-price-dropped-on-clear`. The two round-1 clear controls are re-pointed at the renamed lines, with the same mutation.
- LOW-2 (new item kept the old price) → refused `UNIT_ENTRY_GROUP_INVALID` "Enter the price for the new item" when a write moves the item of a priced line without a price. Customize line links are create-only (update contracts carry no relations), so this only reaches entries whose item link is a stored field. Unit case on `prepareQuantities` with such a store: refused when moved, admitted when priced or unchanged. Control `new-item-rereads-old-price`. Approval sentence adds "changing the item needs a new price".
- LOW-3 (half-even check vs half-up posting on exact half-cent ties) → the check now uses the posting's half-up at every minor unit 0-4 (see above). Control `line-value-compared-only-at-its-last-place`. Left open: a document of several lines whose exact sum lies on a half-cent tie can still differ by one minor unit from the sum of the entered values. Each line keeps its own value.
- Announce 3, 4 (rung 127 collision; shared lists) → unchanged: renumber and regenerate at integration.
- Announce 6, 7, 8 → unchanged (see the first record). Note: `postgres-42` was already estimated over its 480 s budget by the first packet (`entered-units-receipt` 300 s). The new file sits in `postgres-102` (estimate 210 s, measured 191 s). `entered-units-receipt` moved to `postgres-104` at its measured time (estimate 200 s, measured 171 s), so no shard is over budget.

## Controls (test/evidence/INVENTORY-FOR-CUSTOM-APPS-2.expected-red.json)
`form-drafts-entered-price-at-18-places`, `line-value-compared-only-at-its-last-place`, `nearest-cost-kept-when-it-rounds-away`, `direct-line-price-dropped-on-clear`, `new-item-rereads-old-price`. In the first packet's manifest, `case-price-posts-as-stock-cost`, `cleared-line-rereads-case-price` and `typed-price-discarded-on-clear` are re-pointed at the rewritten lines with the same mutation.

## Gates (lane)
Typecheck clean (`NODE_OPTIONS=--max-old-space-size=5120`). ESLint and Prettier clean on every touched file. `regen-shared --check` current. `test-reachability` 23/23 (shard budgets included).
- Unit: 500/500 across `entered-units` (13 tests) and the 12 files and `surface-runtime-contract` the first packet ran. 11 of them first failed only on `git show` of commits missing from the shallow clone; after fetching those two commits they pass.
- PostgreSQL: `entered-units-posting` 2/2 (191 s), `entered-units-receipt` 2/2 (171 s), `measured-entry` 2/2, `measured-template-lines` 1/1, `staff-field-preview` 5/5.
- Expected-red: 12/12 reproduced and restored (this packet's 5, plus the first packet's 7 in the files touched here). `validate`: 3892 entries in 337 manifests still name live text.
- `repository-hygiene` 12/13: the matrix-lock case fails on `docker ps` under the sandbox's fake docker, with or without this change.
- Not verified: a signed-in browser run of the checkbox, `check-records.sh`.

## Test it yourself
1. `PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/entered-units-posting.test.ts`: a receipt drafted by the form takes 1 CS of 12 at 10.00, stores 12 EA at 0.833333333333333333 and posts 12 EA valued 10.00. Then 2 packs of 4 on a shipment leave as 8 EA by slip.
2. `node --import tsx --test test/unit/entered-units.test.ts`: the cost rules, the drafted field scales and the approval sentence.
3. In Builder, a priced receipt with "Lines can be entered in any unit": add Units EA and CS and a conversion of 12 per CS for an item, then enter 1 CS at 10.00 on a line. It saves 12 EA at 0.833333333333333333.

## Decisions (one line each)
- The other rounding neighbour is used only when it alone keeps the line value at every minor unit. Otherwise the cost is the plain half-even rounding.
- The entered price is drafted at 4 places, the most any ISO 4217 currency uses. A finer price needs a hand-edited change set.
- `startRuntime` (test helper) accepts capability factories so the slip's draft step can run in the lighter PostgreSQL harness.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"INVENTORY-FOR-CUSTOM-APPS-2","base":"c4b2423f2d4b3df803098665085d88b8cf2ac09f","head":"a6625e14547ef35c27fcac6479cf37612e0c7c5e","changedPaths":["packages/customization/src/linked-document-draft.ts","packages/customization/src/render.ts","packages/postgres-provider/src/exact-unit-quantity.ts","packages/postgres-provider/src/quantity-mutation.ts","test/evidence/INVENTORY-FOR-CUSTOM-APPS-1.expected-red.json","test/evidence/INVENTORY-FOR-CUSTOM-APPS-2.expected-red.json","test/helpers/customization-fixture.ts","test/postgres/entered-units-posting.test.ts","test/postgres/entered-units-receipt.test.ts","test/unit/entered-units.test.ts"],"symbols":[{"path":"packages/postgres-provider/src/exact-unit-quantity.ts","name":"exactUnitCost"},{"path":"packages/postgres-provider/src/quantity-mutation.ts","name":"prepareQuantities"},{"path":"packages/customization/src/linked-document-draft.ts","name":"draftLinkedDocument"}]}
```
