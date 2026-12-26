Verdict: ACCEPT
f1fd70967e70e267ef927e4719f6666634e49acb

Read: only the joined save of PRICE-LIST-ANY-1 (50c12b751) and LINK-START-1 (0a352f14c). The code under `packages` and `apps` is the same as at 4cdb4793b; since then only tests, lists, the record and the schema picture changed. Read with git only: nothing was run here, and the batch's own record still says its tests are running. So this accepts the code; the merge still waits for the green full run.

`INT` = packages/postgres-provider/src/module-runtime-interpreter.ts

## Blocking
None.

## Each point: cured, and what proves it

| # | Point | In the code | Test with figures |
|---|---|---|---|
| 1 | Another customer on an order that has no starting rule of its own: the lines are priced again | Cured. INT 9068: the early way out is gone | Yes: `line-prices-people` "another customer": 8.00 becomes 6.00, a typed 3.75 stays (same rule as 108.00 to 102.00, other figures) |
| 2 | The customer changes because another link did | Cured. INT 9139: the lines are asked for the changed link and for each link that followed it | Yes: `batch-277-item-fills`: 20.00 becomes 17.00, a typed 7.50 stays |
| 3 | The item changes because another link did | Cured. `moved` asks `relinks` (INT 8055 ff.) | Yes: same file, 20.00 becomes 8.00 |
| 4 | `linkedAt` and `currencyAt` read `startedLinks` first; a link that became empty is empty | Cured. INT 9584, 9641 | Yes for the item (row 3). None for a link that becomes empty, none for the currency |
| 5 | One `fillingWhatMayChange`; `refused` ends every try | Cured. INT 7886; both kinds report through `filledIn` | Yes: a place whose customer has two equal prices is refused whole; the lines stay 20.00 and 14.00 |
| 6 | The "Since then" try, also where only the lines are priced | Cured | Yes for a quantity (`line-prices`, "a check refuses the new price"). None for another customer |
| 7 | Price refusals stand before the "stays" branches | Cured, with the required amount too | Yes for two equal prices: 12 to 8 pieces is refused and 96.00 stays, on a line and on a record. None for a required price at another quantity, or at another supplier without a price |
| 8 | Two equal prices refuse | Cured, for quantity, customer and place | Yes, in all three ways |
| 9 | Quantity, unit, day and currency before the price | Cured. `line-totals.ts` 4352 to 4370 | **None.** No test starts a quantity, unit or day from a record beside a price |
| 10 | `reads`, `verifying`, `rulesRead`, `startedLinks` carried on | Cured in all calls. A followed link always writes its words too, so it is never lost as "nothing changed" | Yes through rows 2 and 3 (the words are the same before and after in both) |
| 11 | `v6` shapes, readers | One shape holds both; 258 refuses prices, 259 refuses places. A price with further places or "only suggest" is refused in words | A control for each reader. No test with both kinds on an older server; none needed |
| 12 | Hidden words at every door | Cured. Reads and copies hold both kinds; the evidence goes through one function | Yes: `batch-277-price-words` (0.125 not on the record, in a list, by search, in the answer of the own save, or in a refusal) and `line-prices-roles` (page, history, assistant). None for a role on a record with both kinds of rule |
| 13 | `stay` goes by field: one refused line keeps all lines at the old price, and each says so | As described | None |
| 14 | "Left empty on purpose" is for links and texts; an emptied price is asked again | Cured | Yes for the price (`line-prices`, 9.75 emptied) |
| 15 | First install with both kinds | Both stand in one design | Yes: `batch-277-item-fills` starts on such a design |
| 16 | Closed in the real sign-in | 0350 and 0352 both keep the `savedRecords` row beside the rows of 0349 | Yes: `line-prices-people` |
| 17 | A paper over a link that followed | Not part of the save | A slip: yes (`batch-277-paper-link`). An issued bill whose link followed later: none |

Also looked at: nothing of either packet was lost in the join. The one rule left out on purpose (a price becomes optional) now excepts an order whose bill is compared with it, and `batch-277-supplier-price` proves it. All 8,068 controls of the tree find their text exactly once.

## How long a save of 30 lines takes
**No measured figure is written down.** `batch-277-item-fills` changes the place of an order of 30 lines and prints the time, but it only fails above 20 seconds, and the record names no number. The same holds for 100 lines in `line-prices-people`.
By reading: a change that passes goes over the lines once. A change where one line is refused goes over them up to about four times when only the price follows, and about six when the customer follows too. Expect a refused change to take several times as long as the printed figure; no test measures that.

## Build in (none holds up the batch)
1. A test for row 9, because it is money: a line whose quantity starts at 12 from its request, with prices of 10.00, and 9.00 from 10. Expected 108.00. Before the change of order it would say "No quantity yet, so no price".
2. A test for rows 6 and 13: another customer on three lines, where the owner's check refuses the new price of one. Expected: the customer changes, all three keep their price, and each says what it would be.
3. A test for row 7: a required price, 10 to 12 pieces, and no price any more: refused with "Type the value yourself", nothing saved.
4. A control for the followed customer (INT 9139, leave out `startedLinks`), killed by "the customer follows the place", and one for the order of the rules, killed by test 1. The join's own money rules have none; the packets' controls do not cover them.
5. Write the printed time for 30 lines in the record, and measure one refused change.

## Filed
- A quantity that starts from another field of its own record is still worked out after the price. The line then says "No quantity yet, so no price": empty and said, never wrong.
- One line that refuses holds the new price back from all lines of the order. It is said on each; going by line instead of by field would be kinder on long orders.
- One paper test over an issued bill whose customer followed another link.
- One role test with a price and a filled-in link on the same line.
