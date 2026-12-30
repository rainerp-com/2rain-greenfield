Verdict: ACCEPT
1d526fdb99a2dddcd8724834dcee6c8fae400317

Read by git only, b4d5630f7b..1d526fdb99, from the migration to the record. Nothing was run; whether the tests are green is the lane's word. Line numbers without a file are of `db/migrations/0408_tax_boxes.sql`; "step" is `packages/postgres-provider/src/tax-return-step.ts`.

## Musts
None. No wrong amount, no right that is too wide and no lost data was found.

## Shoulds
**1. One sale in another currency stops filing for good, also when it bears no tax (1671 to 1675, step 429).** Every sale gets rows "without this tax" for each tax of the company, in its own currency (1502 to 1507, 1534). The plan counts the currencies of all rows, not of the tax. Example: a quarter with 1,000.00 CAD at 5 % owes 50.00; one untaxed invoice of 200.00 USD stands beside it. Answer: "These days hold tax in more than one currency". That is not so, and there is no way round: a void of the invoice only adds a second row in USD, and since each return starts the day after the last one, no later quarter can be filed either. Nothing wrong is booked, so it is no must, but an ordinary company that sells abroad cannot use this.
*Cure:* refuse only where rows that hold tax are in two currencies; file the currency of the tax accounts, let the return hold the other entries too, and name them on the review as counted in no box ("200.00 USD of sales: add them yourself in your own currency"). At the least: true words for the refusal, and one line in the record and for the owner. Test: that quarter. There is no test with two currencies today.

**2. A purchase on a paper without tax settings is in no box, and nothing says so (1494 to 1507).** For sales, a paper without tax settings is counted from its entry (`bare`). For purchases there is no such road. Example: rent of 1,000.00 on a type of bill that has no tax: "Purchases without this tax" shows 0.00. What is owed is right, only that box is short.
*Cure:* the same road for a supplier's paper, or say it in the label and in the ready form ("only papers with tax settings"). No test asserts `boughtWithout` at all.

**3. A refusal sends a person to a page they may not have** (`apps/web/src/refusal-words.ts:1545`, `taxReturn.notTied`): "The page Tax report names each one". That page is the hand-made one and is composed in the local demo alone. The database already names up to five entries (1642 to 1670); say those, and where to look in the journal.

**4. Tests that are missing**, each one line in a file that is there: own tax claimed by 100; two taxes on one bill of which the own one is claimed by 0, with its credit; a credit in a company without its number; the entry of a return turned back by another door (`taxReturn.filedEntry`, 1898 to 1904: no test names it, though it is on the owner's list); two people taking back at once; a retry with the same key after the first answer came and was lost (now only two at the same moment); `notTied`.

**5. Small.** Taking back a return that booked nothing is refused for a day in closed books (step 793), though nothing would be booked; the database would allow it (1848). `row_id` (1579) is the same for two lines by hand of one entry on one account, tax and use: add the line number.

## The nine questions
**1. Earlier reads.** All cured.

| Point | Where | Test |
|---|---|---|
| Design must 1, every row held | 1494 to 1500, 1534, 1820; unique index 1396; before the first return 1721 | `tax-boxes`: comes late, taken back; `-cases`: older than the first, two offices; controls `untaxed-row-not-held`, `late-paper-lost` |
| Design must 2, what "owed" is compared with | 1468 to 1470, 1671, 1687 to 1693, 1767 | `tax-boxes` (three returns in a row), `-cases` and `-part` (by hand); control `payment-by-hand-unsaid` |
| Code must 1, a form over all offices | step 418 `within`, joined to the form's own conditions; it cannot be sent from an address; labels of offices are unique (0296:34) | `-cases`: two offices, second without tax; control `another-office` |
| Code must 2, speed | `picked` 1461 to 1467, `mixed` 1509 | `-size`: 10,000 papers 574, 1,805 and 2,443 ms; after twelve quarters 156, 645 and 739 ms |

Shoulds of both reads: the reversal through its scheduled row (1852), the list of functions, hidden names, all steps of two sides, version of the wear table named by the caller, no overlap among live returns only, profit when paid, "brought over" named, words for two taxes, closed month, credit, hidden paper, uneven split, amount in the fingerprint, whose law, the kept boxes count: all done and tested. "Too many rows": filing has no limit and never files a part.

**2. Two sides, by hand.** Price 100.00, own tax 5 %.

| Case | Cost | To get back | To pay | Supplier |
|---|---|---|---|---|
| claimed 0 | 105.00 D | 0.00 | 5.00 C | 100.00 C |
| claimed 40 | 103.00 D | 2.00 D | 5.00 C | 100.00 C |
| claimed 100 | 100.00 D | 5.00 D | 5.00 C | 100.00 C |
| no tax number | 105.00 D | 0.00 | 5.00 C | 100.00 C |
| charged 5 % claimed 100, own 7 % claimed 0 | 107.00 D | 5.00 D | 7.00 C | 105.00 C |
| credit of half, 40 | 51.50 C | 1.00 C | 2.50 D | 50.00 D |
| the same again | 51.50 C | 1.00 C | 2.50 D | 50.00 D |
| goods first, 40 | clearing 100.00 D, into stock 3.00 D | 2.00 D | 5.00 C | 100.00 C |

Every entry balances; the two credits are the bill; a void is its entry with sides changed. Without the mark `self` and `ownedByUs` are not written at all (never as "false") and the changed balance check of `_claim_plan` says the same sum, so digest and entry keep their bytes. The functions that read the figures and were not rewritten (claims of a bill, counter, scheduled, credited roles, invoice credits, tax by allocation) were followed; none takes the owed side for a charge.

**3. Boxes.** Tax boxes are the lines of the tax accounts, split in whole cents (1518 to 1530); the rest goes by size, then by code in a fixed order, so it reads the same again. Voids and credits are minus rows of their own entry; the code's version stays in the evidence, so a later change moves nothing. A line by hand without a tax, on an account of several offices, is in no box but is named on the review (1779). Exceptions: shoulds 1 and 2.

**4. Filing and taking back.** The plan is worked out again under the company row FOR UPDATE and its digest compared (1802 to 1805, 1888). Two at once: one gets the entry. The same key files once and tells the first answer (1907). One entry in two live returns, or days that overlap, cannot be stored. Closed books, a later return and a gap refuse. An ordinary entry is never refused by a filed quarter; only turning back the entry of a return by another door is. The database checks the owed box; the other boxes are the step's own reading between two equal fingerprints. That is enough, for the press alone can send them.

**5. Rights.** The snapshot has exactly the seven grants of the record (five runtime, two module), all SECURITY DEFINER with a fixed search path, both tables without any grant to a login and with forced row security. Reading asks the right to the tax report, filing also the right to post journals, again under the lock, in that company. No right, another company and no such return give one sentence. A paper somebody may not open keeps amount, code and entry number and loses its type, record and party. The sentence "whoever may read the posted books and post journals can now file" is right; two things to add are below.

**6. RULE ZERO: kept.** The form is a saved report, the returns a list, both presses buttons for any page. No form, box, province or rate in shared code. The country stands only in the module that owns the wear table (`packages/domain/src/bookkeeping`). Version 2 says proposal, "confirm with your accountant", the address, the day, and that the page itself was not opened. Nothing in the product calls `ccaPoolYear`, so nothing books or claims by it.

**7. The 19 functions.** Each compared with main 412a72fd20: none has changed there since b4d5630f7b, so a join today puts no old text back. None of the new names exists on main.

**8. Closed.** Reports over an engine's rows, lists over them and buttons of an engine are parts that wait for their own review (`staff-review-kinds.ts`, tested in `test/unit/tax-boxes.test.ts`); that is unchanged on main. The sales tax page and the tax report are not composed for the real sign-in, so no code can get the mark there. The functions themselves are granted at installation, but the journal's Post takes `taxReturn` only with a yes the server signs after a review, and for a journal only the known steps can ask for one. No way round was found.

**9. Speed, tests, controls.** Measured, see above. The eight controls turn red for the reason they name. The 63 PostgreSQL files not run here and the browser are left to the join; the record says so.

## Notes for the joiner
- Numbers 0408 to 0415 are taken on main 412a72fd20: this one must be 0416 or later, also in the snapshot, the controls and the tests that name it.
- A trial merge conflicts in eight files: `.github/workflows/ci.yml`, `apps/web/src/tax-report.ts` (main writes Excel cells now: the new column needs `figureCell`), `package.json`, `packages/postgres-provider/src/ledger-file-action.ts`, `test/architecture/expected-red-live-target.test.ts`, `test/architecture/tenant-completeness.manifest.json`, `test/fixtures/company-rule-pins.json`, `test/helpers/reachability-producers.ts`. Make `db/schema.snapshot.json` new; do not merge it by hand.
- Changed on both sides without a conflict, so read them: `packages/runtime/src/declared-report.ts` and `source-report.ts` (the `within` of must 1 must still reach the reader), `semantic-query-gateway.ts`, `serving-gateways.ts`, `step-catalog.ts`, `surface-runtime.ts`.
- If the branches for several currencies or the closing list land first: compare the 19 functions again with main of that day, and list both presses as "not offered" among the doors of the closing list.
- Run the 63 bill files and `tax-catalog` in the full run.

## For the owner (the record's list is complete; add the two sentences in italics)
- Five functions for the ordinary login: what filing would do, what taking back would do, doing it, what my own press did, where I may file. Two for reading: the tax of the books line by line, and the returns.
- Two tables that no login reaches. One check on the ledger: the entry of a return goes back only with its return.
- 19 functions written again with the same rights.
- No new right, but whoever may read the posted books and post journals in a company can file a tax return there and take the last one back. *That holds for every role that has both today. A rule that somebody else approves a journal first is not asked for here.*
- Whoever may enter tax codes can say "the company owes this tax itself"; every bill with that code then books tax to pay.
- Filing sends nothing to a tax office. *For now it does not work for days that hold a sale in a second currency.*
- For the accountant: which day a paper counts, a late paper in the next return, class 8 at 1.5, the claimed share of a tax the company owes itself.
