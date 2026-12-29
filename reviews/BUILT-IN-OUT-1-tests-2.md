Verdict: REVISE
4f76c1ea27f0045825ce8bccb6312ac9c197c3b5

BUILT-IN-OUT-1-TESTS, the cure of the test half: `git diff b6aa9cb5d2..4f76c1ea27`. By reading only; nothing was run.
In short: the six musts are cured in content. One cure brings a new red into the full run and disables two controls; it is small. Of the ten moved database tests, four claims should get a case on a company's own arrival.

## Must
1. **The stored-release tests will not be counted, and two controls stop working.** `test/unit/stored-release-reads.test.ts` and `-shipped.test.ts` now only import `test/helpers/stored-release-cases.ts`, which calls `test()` at its top level. Node 22.22.2 reports a test under the file where `test()` is called: the helper. `node-reporter-core.mjs` drops a top-level result from a file without a summary of its own, on purpose (`ownerOfHelperResult`; `test-reachability` has the case "wrapper"). So:
   - neither file gets credit, and the roll-up ends with "Unreachable test files" for both. Running the files directly shows green, as the record says; only the roll-up shows this. No other helper of the tests that are listed declares tests this way.
   - `read-right-stored-release-opens` and `read-right-recorded-approver-replays` (`READ-RIGHT-1`: a live release keeps opening) cannot be reproduced. They are not among the five that were run again.
   Cure: the helper exports the cases as names with functions, and each of the two files calls `test(name, run)` itself. Then run both controls, and check that both files stand in the evidence file of their unit suite.

## The ten tests moved to the frozen design
Each uses the company's own slips and journals; only the goods come in on the old receipt. The ledger functions are the same, so this is missing proof, not a known fault. The record says only that they run "as their siblings do", not what is no longer proved.

| Moved test | On a company's own arrival (what ships) | Not found there |
| --- | --- | --- |
| `count-books-scrap` | `goods-marks-counted`, `owner-clicks-count-books` | **goods held for a record are not scrapped or counted away**; scrap by serial number |
| `count-books-costs` | the parts alone: counts as above, freight in `cost-home-freight` | **freight that comes after a count or a loss** |
| `stock-cost-races` | `bill-price-races` is another function | **two people add the same bill; a take or a void beside it** |
| `transfer-in-books` | `proof3-long-run` (account does not move), `kept-at-change` | **two people move the last piece**; a closed day |
| `stock-cost-additions` | `cost-home-freight`, `stock-cost-ways-out`, `goods-marks-later-cost`, `owner-clicks-carriage` | an added cost in a closed month |
| `document-stock-part-return` | `goods-marks-taken` (4 of 10 back at their cost), `put-back-part` | back at the old cost after the average changed; thirds of a cent |
| `document-stock-part-return-books` | refusals in `put-back-part`; whole returns at once in `document-stock-return` | two people put back parts at once; a part held by a closed ledger |
| `document-stock-part-return-rule` | "more than is out" in `put-back-part` | the database's own rule against a direct writer |
| `bill-clearing-reconciliation` | `supplier-credit-world` checks it after its steps (`agree`), in many tests | an unposted bill is named |
| `bill-receipt-retirement` | nothing needed: I found no undo of an own arrival; goods go back to the supplier (`bill-price`, `supplier-credit`) | - |

2. **Should: the four in bold in one new file.** `withSupplierCredit` with `stockCosts` (as in `stock-cost-ways-out`) and `counts()` of `goods-marks-world` already bring goods in on own arrivals, so these are cases, not a new world. They are money and stock. They need not hold the merge if the record names them as open. The rest of the last column: one line in the record.

## The other questions
3. Controls: good. The three on the list of rights change the shipped file, and their test now reads that file, so they hold the same harm on what ships. `unreviewed-field-auto-approved` frees the credit limit instead of the number and is caught by the list of what the assistant does without a yes, now on the shipped design: the same harm, a better example. `ph1-supplier-priced-as-customer` reads the source and would see its fault. Apart from point 1, every control finds its source line, file and test name as before.
4. A lot's day, workflow rights, period lock: they prove what they say. The workflow test first shows both runs writing with their rights, so the refusals are not empty.
5. The rights census is exact and names what is missing. The two releases have their own stored answers.
6. **The 91 free fields are written down, not looked at, and the text is wrong; it harms nobody.** They are what the derivation alone would allow. For the application's own types the assistant acts on NINE, held by name in `capability-coverage`. The list holds the credit limit, standard costs and tracking without a word. Correct the comment ("one more change without a yes") and the record ("may change without a yes").
7. `frozen-design-users.json`: complete. My own search over imports and started servers finds the same 456. A new user or a stale line is red. "Can only lose lines" is not enforced: somebody can add a line by hand, and it then shows in the diff. Good enough.
8. The web contracts stand on own bills and own costs and say more than before. The 849 shards equal the matrix, none twice; all 1,500 database files have a tag.

## Not read
The recorded JSON answers, the reordering inside `ci.yml` beyond the check above, and the long tests in the table beyond names and the parts that decide a row. "Not found" rests on searches by name and word.
