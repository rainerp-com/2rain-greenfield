Verdict: REVISE
fcf3270dfc2e075d41af238c56dfd1eb927ac601

BUILT-IN-OUT-1, the test half. Base `5d5a975ddf`. By reading only: no test, build or database was run.
In short: the move is careful and most claims stand on a company's own records. Two things block. Four gaps and the count of the frozen design should be cured or written down.

## How the changed files were found
`git diff -U0 --no-renames` over `test`, `apps/web/test`, `.github`, `scripts`, `package.json`: 601 files. Per file, the lines with an assertion, test name, skip, limit or count, removed against added: 387 files only gained the import of the frozen design, 157 changed without such a line, 57 changed one. Read: the diffs of all 57 (the two deleted definition tests by test name and in part) and nearly all of the 157. A second search went the other way: tests that did NOT change, run on the shipped application, and still name an old record.

## Blocking
1. **Three web contract tests will be red in the full run.** `apps/web/test/surface-runtime-contract.test.ts` did not change, does not take the frozen design, and reads the shipped definition:
   - "the declared Bills List filters each state tab…" (line 1621): `surface.vendor_bill_list` is gone; `surface.list` of undefined throws.
   - "inventory shipment cost is declared separately…" (3995): `shipment_detail` and `customer_invoice_detail` are gone.
   - "a declared List sends its figures…" (1374): expects six sums, `rows, rows, related, related, remaining, remaining`; Stock by item now declares four (Incoming and Open demand went).
   CI runs this suite only on a full run or when the file itself is selected, so the green quick run did not show it, and the record does not name it.
   Cure: the first two on a company's own bill list and own cost, or on the frozen design with that reason; the third expects four sums, and the `remaining` sum gets a List that has one. Then run `test:contracts`.
2. **A money control lost its test, and nothing on the shipped application proves its claim.** `test/evidence/PRICES-HOME-1.expected-red.json`, `ph1-supplier-priced-as-customer` ("a party that is only a supplier gets no customer's price"). It names the test "a priced line is the same definition with and without the sales module" and expects `option\.supplier`. `test/unit/prices-home.test.ts` now has "a priced line needs no order of the application's own", which asserts two priced lines and that it compiles. The control cannot find its test, and by reading the new test stays green with the fault in. `test/unit/customization.test.ts` still asserts the customer role on two own priced documents, but on the frozen design file, so it cannot see a fault in `price-source.ts` either. The record speaks of 82 controls gone and two repaired, not of this one.
   Cure: assert in the renamed test that the customer of a priced line is picked by the customer role, and point the control's name and message there. Every other control at this head still finds its source line, test file and test name, apart from names built at run time, which the base has too.

## Claims that no longer stand on a company's own records
The engines are the same code, and 184 of the frozen files name no old record in the file itself, so nothing here is untested. What is missing is the proof on what a company has today. By weight:
3. **Stock: the day of a lot at arrival** (`lot-expiry-arrival`). It receives through the old purchase order (`w.buy`, `purchasePage`). That a company's OWN arrival asks for the day, refuses a wrong one before anything moves, and does not ask twice has no test on the shipped application; there `source-report-stock` sets days directly. The code has its own path for it (`bringStockIn`, `lot-expiry-screens.ts`). Cure: the first four cases on the own arrival of `own-stock-world`.
4. **Rights: what a running workflow may do** (`workflow-consumer`). A role gained later does not widen a grant, a write does not outlive its grants, only a person's Retry moves a stopped run. All of it starts from the old receipt. On the shipped application `workflow-record-created-approval` holds a withdrawn read and one Retry; I found nothing for the rest. Cure: start these cases from "a record is created" or "moved on".
5. **Stock and books: the period lock's own commands** (`period-lock-commands`): Close only later, Reopen only earlier, a closed period refuses. It names no old record, and the lock ships. Cure: take the import out and run it; likely nothing else.
6. **Rights: an item's cost is hidden** (`item-cost-hidden`) reads the old documents. Own arrivals are held by `cost-home-rights` and `source-rights-everywhere`; the item page and the export for a person with a smaller role stand only here. Small.
7. Also only on the frozen design, to be written down: switching on stock accounting for stock that is already there (`stock-accounting-rails`), groups of accounts in the statements (`statement-groups`, names no old record and could move), most refusals of lot and serial numbers in the posting code (`stock-tracking`).
Tax, signing, credit limit (two at once too), returns, merging, moves between companies and bills against orders all have a test on own records.

## Guards of "what ships" that now look at the frozen design
8. Their names or comments still speak of the shipped application, so the record reads better than it is: `test/unit/stored-release-reads` ("every release the shipped application was published as still opens"), `booking-slot-ui-states` in `test/unit` ("every Task offered on the shipped release's record pages"), `test/compiler/reversibility-census` (from which the act-at-once set is reviewed), `test/compiler/g2-module-conformance` (the exact census of rights), `test/performance/page-budget`, and the `surface-composition`, `surface-launcher`, `surface-list` and `field-numbering` tests of the canonical model. The exit test holds a part on the shipped one: 22 record types, exact rights, undo of a rename, all steps compile.
   Cure: the census of rights, the act-at-once census and the stored releases run on both designs; the others say "frozen" in their name.
9. `test/agent/agent-world.ts` imports `orders-design-assistant.ts`, which adds the retired records to the product's own registries of the assistant. By imports, 919 tests on the shipped design therefore run with an assistant that production does not have. The helper's own header says only a test that presses such a button imports it. Cure: do as the header says.
10. The check that no caller may write a stage field reads the shipped application, which has one lifecycle left (the journal draft). Thin, not wrong. Cure: read it with the starter steps applied.

## The count of users of the frozen design
11. 418 is the number of files with the import line, not of users. **Seven unit tests get it through a helper and are not counted:** `change-kind-ids`, `reworded-kinds-1` to `-4`, `stored-start-kinds`, `stored-start-removals` (`change-kind-cases.ts` imports `customization-upgrade.test.ts`). They prove that every kind of change still gives the same design, now on the frozen one, and nobody said so. The browser specs that start a frozen server are not counted either: 24 through `order-entry-server`, one through `meta-sales-fixture`; the record says "twelve browser specs".
12. "May only shrink" is a number typed by hand. It went from 409 to 418 in the join, and one test can be swapped for another unseen. Cure for both: a written list of names that may only lose lines, worked out over all imports and the started servers.
**Leaking into what ships: no.** No package, app, script or image reads the fixture; only tests, `.prettierignore` and the name policy (as a second word list, on purpose) name it.

## Assertions that changed
13. `test/postgres/staff-worker-link`: it proved that an older server answers the release before the account link and refuses the first one with it. With one release in the file the first half is skipped, and the refusal is another one ("document-posting operations disagree"). It no longer proves a refusal because of the link. The code says so, the record does not. Cure: write it down, or build the two releases in the test.
14. `release-size`: the test that pinned the hash of the single file went; its own message allows that at a re-baseline whose record says so. `stored-start-chains` and `-combined` run 32 of 33, 84 of 88 and 59 of 63 changes; which ones fall out is not named. `owner-clicks-repair` moves the sign-in attempts back 16 minutes in the database. One line each in the record.
15. True reasons, checked: one release instead of many (`> 1` became `> 0`), lower floors in `app-size-limits` for a smaller application, the older reader's floor in four tests, `item-flow`, and the other outcome of `batch-276-finish-rollback`, which the record states openly. No test was skipped or made conditional apart from 13.

## The files and the controls that went
16. Four test or helper files went (`cost-home-shipment`, `purchasing-definition`, `sales-definition`, `without-built-in-orders`) and eight evidence files. The refusal of a move whose right differs from its button's right still stands in `module-runtime`.
17. 82 gone, two new, three changed: the count is right (8,641 to 8,561). They guard posting code that only the old documents reach; no Customize block can author its bindings. That code still ships without a control, as the record says. Found no protection of a company's own records that lost its control, except finding 2. 2,306 of the 8,561 controls are proved only by tests on the frozen design: worth a line, since they go with it.

## The lists
18. By script, all good: 1,499 database test files with exactly one shard tag each, 849 shards equal to the matrix in both directions, 635 unit files once each in `package.json`, the same nine lists in the same order in `reachability-producers.ts`, no listed file missing.

## Not read
Snapshots, compiled and baseline JSON; the evidence that went beyond name and claim; most of the 387 one-line imports; the browser specs that did not change; the inside of long database tests beyond names, set-up and the parts named here. Findings 3 to 7 rest on searches by name and word, so a test under another name may hold one of them. Finding 1 covers what could be told by reading; a full run may show more, first in database tests outside the record's lists. The branch has one newer commit, a note for the lane only.
