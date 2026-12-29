# BUILT-IN-OUT-1-TESTS — The tests of BUILT-IN-OUT-1 prove their claims on a company's own records

Status: BUILT (gates green in lane; one red, `role-sends-prices`, is a question about the program, for the first lane)
CI tier: pull request
Branch `packet/BUILT-IN-OUT-1-TESTS`, from `packet/BUILT-IN-OUT-1` at `b6aa9cb5d2`. Cures the read `claude/review-BUILT-IN-OUT-1-tests`. Tests, evidence and lists only; nothing of the program.

RULE ZERO: no page, block or engine is made here; every record a test stands on is made in Customize.

## The six musts
| Must | What it proves now | How it ran |
| --- | --- | --- |
| 1 web contracts | A company's own bill list: tabs by stage, newest first, supplier by name, formula kept inert. What goods cost stands on the arrival's lines and in the valuation, never on the slip or the job. Stock by item sends four sums as it ships, and the two of `remaining` with a company's orders and jobs. | `test:contracts` whole: 94 of 94 |
| 2 customer's price | `prices-home`: the customer of an own priced document is picked by the role of a customer, read from the source of the application. | 5 of 5; `ph1-supplier-priced-as-customer` red and restored |
| 3 the assistant | `agent-world` adds nothing to the assistant. The four tests that press a button of an old record import the old lists themselves: `business-map`, `assistant-endpoint`, `agent-tasks`, `workflow-consumer`. What it may change without a yes is now read on the application as it ships (`capability-coverage`). | all 8 files of `test/agent` and 28 database files with an assistant; last run of each green |
| 4 a lot's day | New `lot-expiry-own-arrival`: a company's own arrival asks for the day of each lot, refuses a day that is none or another than the lot has before anything moves, and asks once. | 5 of 5 |
| 4 workflow rights | New `workflow-own-start-grants`: for a workflow started by "a record is created" and one by "moved on", a role gained later widens nothing, a write does not outlive the automation's rights, only a person's Retry moves a stopped run. | 5 of 5 |
| 4 period lock | `period-lock-commands` runs on the application as it ships; only its import went. | 1 of 1 |
| 5 what ships | New `shipped-design-censuses`: every right by record type and its exact binding; every field the derivation alone would let change, by name (91; without a yes the assistant changes NINE, held by name in `capability-coverage`). New `stored-release-reads-shipped`: live releases keep opening, with stored answers of the shipped design. The others say "frozen" in the test's name. | 2 of 2 and 9 of 9; the renamed files 159 of 159 |
| 6 the frozen design | `test/architecture/frozen-design-users.json` names the 456 tests that stand on it, found over every import and every server a test starts. It may only lose lines. `period-lock-commands` and `statement-groups` left it. | `built-in-orders-exit` 8 of 8; `statement-groups` 7 of 7 on what ships |

## Found on the way
- The read named three red contract tests; there were 35. The other 32 read the release file as a history of releases, and it holds one now: cured in the one helper they share.
- **Four controls of rights caught nothing any more.** `evaluator-binding-removed`, `stale-active-binding-added` and `governed-package-key-renamed` change the shipped list of rights while their test read the frozen one; they point at `shipped-design-censuses` now. `unreviewed-field-auto-approved` made a customer's number free, which another rule stops today; it makes the credit limit free now. All four red and restored.
- **Ten database tests were red on the application as it ships and in no list**, because they receive goods on the old receipt: `count-books-costs`, `count-books-scrap`, `document-stock-part-return`, `-books`, `-rule`, `bill-clearing-reconciliation`, `bill-receipt-retirement`, `stock-cost-additions`, `stock-cost-races`, `transfer-in-books`. They run on the frozen design: 72 of 72 green; what that leaves unproved is below. So the list is 456 names, not 446.
- `document-stock-fixture` books the old receipt only where the design has one (`document-send-back` 7 of 7).

## Read again (`claude/review-BUILT-IN-OUT-1-tests-2`): the three points
1. Both `stored-release-reads` files call `test(name, run)` themselves. 18 of 18; the evidence reporter names both files with 9 results each. `read-right-stored-release-opens` and `read-right-recorded-approver-replays` red and restored.
2. New `test/postgres/own-arrival-goods.test.ts`, on what ships, goods from a company's own arrival: goods held for a job are not scrapped or counted away; freight after a scrap, a count and a count put right; two people on one freight bill, a take beside it, a void beside it both ways; two people moving the last piece. Amounts by hand, and after every step all accounts, trial balance and stock against books. 7 of 7: **no fault of the program found.** The freight bill is written on the ledger's own functions (`stock-cost-world`), not through a bill's page.
   Broken on purpose in a copy, six faults, not kept as controls (the old ones hold the same lines): all cases but "freight after a count" went red.
3. The sentence on the 91 fields is corrected, here and in the test.

Not proved on an own arrival, one line each: scrap by serial number (`count-books-scrap`); a transfer on a closed day (`transfer-in-books`); an added cost in a closed month (`stock-cost-additions`); part returns: back at the old cost after the average changed, and thirds of a cent (`document-stock-part-return`), two people at once, and a part held by a closed ledger (`-books`), the database's own rule against a direct writer (`-rule`); an unposted bill is named (`bill-clearing-reconciliation`). `bill-receipt-retirement`: nothing needed.

## For the first lane
1. **`role-sends-prices` is red, and it is a question about the program; not cured here.** "a price made of what an item costs: 20.00 + 60 %" fails with "A required template value or source record is unavailable." (`document-template-sources.ts:705`). Until a company has made an arrival that brings goods in at a cost, nobody, the owner too, may read the standard cost somebody typed on an item (`NO_COST_SOURCE`, `item-costs.ts`), so a price made of it stays empty. Tried in a copy: with an own arrival in the design first, and its rights in place of the old ones, 4 of 4 green. Either the rule is meant so, and the test gets that setup, or a typed standard cost should be readable without an arrival.
2. After the merge: `node scripts/regen-shared.mjs` (the shards of `ci.yml` were ordered anew). A test of 286 on the frozen design makes `built-in-orders-exit` red until its name stands in the list, with its reason in your record.
3. If 286 changes the shipped design: read and correct the numbers in `shipped-design-censuses`, and run `stored-release-reads-shipped` once with `UPDATE_STORED_READS=1`. Until then the engine reads are compared and the release roots are not.

## One line each, no more work
- 6: an item's cost on its page and in the export, for a smaller role, is proved on the frozen design only.
- 7: so are switching on stock accounting for stock that is there, and most refusals of lots and serial numbers in the posting code. `statement-groups` left.
- 10: the check that no caller writes a stage field sees one lifecycle, the journal draft: thin.
- 13: `staff-worker-link` no longer proves a refusal because of the account link; the refusal it sees is that the posting operations disagree. Two releases were not built: not small.
- 14: the hash of the single release file is not pinned any more (re-baseline). `stored-start-chains` and `-combined` run 32 of 33, 84 of 88 and 59 of 63 changes; which fall out is not named. `owner-clicks-repair` moves sign-in attempts back 16 minutes in the database.
- 17: about 2,300 controls are proved only by tests on the frozen design, and go with it.
- `eval-harness`, the paid run by hand, sets its tasks on the old orders and cannot run on what ships. Not touched.

## Gates
After the second read: types 0, lint, format, `regen-shared --check`, `check-expected-red` green; `shipped-design-censuses` 2 of 2. Before it: types 0 (both halves), lint, format, `regen-shared --check` and `check-expected-red` green; no job twice in `ci.yml`. Controls red and restored: the five named above. Architecture: `ci-tiers`, `test-reachability`, `repository-hygiene`, `built-in-orders-exit` 62 of 63; "matrix lock and legacy-process waits fail busy at their bounded deadline" needs a real Docker, which the sandbox lacks. The renamed page budget ran once, green.

## NOT verified
No full run. Of the database tests on what ships, only those named here and the sample ran. More tests that lean on an old record without naming it may be red.
