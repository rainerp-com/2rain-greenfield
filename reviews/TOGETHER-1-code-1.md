Verdict: REVISE
d4e5c8dee9da024e9a5270b2c9ca13721004e30b

Read against b4d5630f7b, with git only. Nothing was run: what is said of a test is what its text asserts. "pg/" is `packages/postgres-provider/src/`.
In short: the wall between companies holds, the statements add up, nothing is taken out twice, the split posts nothing. Three musts: a difference reported that is not there, a sentence that hides one side's amount, and a split that one 0.00 line stops.

## Musts

**M1. A bill that was made a second time is listed as a difference that is not there.**
`pg/own-company-bills.ts:1202-1217` compares every link of the pair. `intercompany_bill_between` (0385, line 337 on) gives "every link ... also of bills that were replaced since".
- Case: North's invoice to South is 314.00. South's first bill is voided (or its draft removed), a second one is made and booked. The balance sheet is right: 314.00 out on both sides, 0.00 left. But "What does not match between the companies" lists the invoice with 314.00 / 0.00 / difference 314.00 and "linked bill not booked, or not open any more", and does so until it is paid. Two replaced bills give two such rows.
- It also hides a true one: `pg/together-source-read.ts:311-314` gives the row for the whole difference only when there is no papers row. A credit of 14.00 that one side booked and tied to no paper then has no row at all (the sentence on the balance sheet still says the 14.00).
- Cure: compare each invoice once, with the bill of it that stands on that day. A replaced link counts only when no other bill of that invoice stands. Give the whole difference a row whenever the papers rows do not add up to it.
- Test: in `together-papers`, void the bill, make it again, issue it: no papers row. Then a credit of 14.00 on one side, tied to no paper, beside another paper that differs: both rows are there.

**M2. The sentence about sales between the companies tells only the seller's amount.**
`pg/together-source-read.ts:356-361` says `one.billed[0]` and never `billed[1]`.
- Case: North's invoice of 1,000.00 is dated 31 December; South books its bill in January, because its December is closed. January's income statement holds South's cost of 1,000.00, so the result together is 1,000.00 too low. The sentence reads "North billed South 0.00 CAD from ... January ... This income, its cost and any gain still in the goods are not taken out." A reader takes it that nothing is in the figures. In the third source the row reads 0.00 / 1,000.00 and "still counted twice" 0.00.
- This is the half of must 2 of the design read that is missing: a statement is misleading, and the only sentence about it says 0.00.
- Cure: when the two differ, say both: "North billed South 0.00, South's bills of it in this time come to 1,000.00. This income, this cost and any gain ... are not taken out."
- Test: invoice in one month and bill in the next; read each month. Both amounts stand in both, also in the file.

**M3. One 0.00 line for one customer stops the whole split, with an untrue sentence.**
`pg/docgen-bill.ts:2641-2647`: "Every line on ... is 0.00 or blank; nothing was billed." is thrown without `nothingLeft`, so `pressForEach` (line 3042-3050) rethrows it and everything is taken back. "Every line" is by now every line of this customer.
- Case: a supplier's bill of 350.00: Rope 350.00 for B, Freight 0.00 for C (the supplier charged none; a line of 0.00 may be issued: `open-item-capability-executor.ts:2234-2235` refuses only blank and below zero). B can never be billed, and the person reads that every line is 0.00. On an issued bill the line's customer can no longer be taken off on the form.
- With one customer on the whole record, the same 0.00 line is skipped, named, and the 350.00 is billed.
- Cure: with the customer on the line, treat it as nothing to bill for that customer (`nothingLeft`) and keep its words "Freight is 0.00 and was not billed".
- Test: that bill gives one draft of 350.00 for B and the sentence about Freight; no draft for C.

## Shoulds

1. **"All of them or none" has a gap.** When a customer's part has a refusal and also something to withdraw (`taken`), `pressed.one` returns with notes and commits. Case: B's Rope is taken off a bill whose draft stands, B gets a line of -20.00, C one of 250.00: C is drafted, B's draft emptied, B's new line refused. It is said in the notes. Hold the promise or correct section 5 of the record.
2. **Two first presses at once are not tested.** "pressed again, and by two at once: billed once" (`test/postgres/together-split.test.ts:190`) presses a bill that is billed already; it would pass without any lock. Use a fresh bill. By reading it holds: the lines and rows in `pressForEach` are read before a lock, but a second whole line fails on the key in the database (`openItem.supplyDuplicate`). A share has only the second look inside `one`. Lock the record first.
3. **A customer merged into another** blocks later presses: `row.counterparty_id !== line.party` (`docgen-bill.ts:3026`) compares old ids, and says the line stands on another customer's bill. Compare the customer of today. Only outside customers: 0385 refuses to merge the record of an own company.
4. What a customer with nothing to bill had to say (`nothing`, line 3042) is lost as soon as another customer gets a draft.
5. **A worse answer than before for a first day after "today".** `owedOnDay` now passes `since` (`own-company-bills.ts:1170`). Where one company's today is still the day before (two time zones, a period opened as "today") the days are refused, the pair is "could not be read whole" and nothing is taken out. Clip `since` to the last day.
6. The tax stop (`own-company-stop.ts`) is asked only when the person pressing may make the bill at the other company. Otherwise nothing is told, and the refusal comes after the income is issued. Say "tax was not checked; somebody who may make bills at B does that".
7. Record against code: section 2 "A line that names no account of the books is said too": no code says it. Section 4 says each difference is also a sentence: a pair without accounts (`unset`, line 331) and papers that differ but net to zero are rows only.
8. With a comparison period "On no shared line: 6100 Rent ..., -500.00" stands twice with two amounts and no day (line 403).
9. "The entries behind it" lists the entries of the period, so it does not add up to a figure of the balance sheet, and "Earnings not yet closed" has none. Say so on the source.
10. Amounts of single papers are shown as stored, not to the cent of the currency (line 1203-1217); the pair's own amounts are formatted.
11. The period, its comparison and the linked papers are three moments. The papers are guarded (nothing is taken out unless they equal the books) and the record says so; the two periods are not named.
12. A credit does not lower the amount "billed" that is told. Say "before credits".
13. A company that is not active is left out without a word (`grouped-report.ts`, `activeReportCompanies`). Say on the source that only active companies are in it.
14. **Real sign-in.** The report is closed there (a report over a source, 0387). The billing button with the customer on the line is a new part of `declareDocumentGeneration`, which is open, and `staff-review-kinds.ts:294` and the closed parts in the database do not name it. Every earlier new part of that kind was closed at first. Close it, or put it on the owner's list; today it is neither.
15. **Claimed in section 9 of the record, with no test or control:** a company of another tenant refused; the controls "right asked in every company" and "two currencies refused" (there are 6 controls); set-up changed or removed through the assistant (admitted). Also without a test: only own records, a hidden field, a right in one company only; a comparison period, credits, part payments and an earlier year in the new source; a share in a split; a voided invoice that frees its lines. The first two and the hidden field are the wall: add them now.

## For the joiner

- With `packet/BATCH-291` (2781bbb8e2) git reports conflicts in ci.yml, package.json, `reader-rungs.ts`, `engine-source-reads.ts`, `source-report-run.ts`, `run-matrix.sh`, `reachability-producers.ts`. **Without** a conflict this is lost or wrong:
  1. `DOCGEN_LINE_CUSTOMER_SURFACE_READER = 293` (`packages/canonical-model/src/document-generation.ts:190`). BATCH-291 goes to 308: a program that never heard of a customer on the line would accept the design. Number it above the highest.
  2. `source-beside-run.ts` is new there and a second runner of source reports. It asks `seen(run, source)` for this company only and never `seenInEach`, `companies` or `partly`. A side-by-side report over this source is refused ("adds up two companies or more"): safe, but wrong. Ask each company there too, or refuse it when designed.
  3. `seen` gives `limited` there. `seenInEach` must unite `limited` over the companies as it does `kept`; else a column worked out from own records only is added up as whole.
  4. `openCompany`, `firstPeriod`, `chosenOf` moved out of `runSourceReport`; the branch's changes (`askIn`, `several`, `partly` for statements, line 431) must follow them. Keep `partly` and `ownTime`, both. Every maker of a `SourceRun` needs `askIn`.
  5. `taken.stocked(...)` in `docgen-bill.ts` must end up inside `pressed.one`, so that it runs for each customer.
  6. Suite numbers 859 to 861 (806, 807 in ci.yml) are taken there: a second key of one name in package.json wins without a word.
- **CURRENCY-1** (fc1ccbcb7a): no conflict in the code files, and `currencyDifference()` (`together-source-read.ts:220`) is not enough. It takes no arguments and stands only in the balance sheet. Also to change: 0380 refuses two currencies and is not touched there, while `ledger_statement_page` is new in 0416; `addTogether` has one minor unit and calls papers of another currency "unread" (`companies-together.ts:432`); `open-accounts.ts` there gives the books by currency, so `sellerBooks` is compared with an account total in the books' currency; 0385 refuses the bill (`otherCurrency`).
- Slice 2's 0434 is provisional; BATCH-291 is at 0419.

## Slice 2, section 6 of the record: what would be wrong

1. **6.5 undoes the sale in the wrong month.** "Not taken out on either side" for a tied return: sold for 1,000.00 in October, returned in November. October keeps 1,000.00 of sales between the companies, November -1,000.00. Must 5 of the design read asks that a tied return takes back exactly its own line, on its own day.
2. **6.2 and 6.3 use only the moving average.** A return to a supplier leaves at the cost of its own arrival (0248), so it must carry that arrival's gain, not the average's.
3. **6.2, "Add cost to stock" pressed after part was sold:** bill 1,000.00 for 10, cost to the seller 600.00, 4 sold before. 160.00 of the gain of 400.00 is in the cost already, 240.00 in stock. The plan puts all 400.00 in stock. Credits and part quantities need the same split.
4. **6.1 against 6.6:** with invoice and bill in two periods "both stay", yet the stock is lowered by the gain on the last day. Say on which line the other side stands, or the balance sheet does not end at 0.00.
5. A bill the buyer books to something that is neither stock nor cost (an asset, spread over months) is not named; it belongs to the line "could not be taken out".

## Answers

**1. Musts of the design read.** (1) Kept: a list is read only for companies that passed `seenInEach` (`source-report-run.ts:128-149`) and `wholeListRows`; test "who may read two of three ..." and control `t1-hidden-company-said-by-rights`. (2) Half kept: see M2. (3) Kept: the sentences come from the engine, not from rows, also in the file; "a report whose own filter drops the difference still says it" and its control. (4) Kept, both halves: the standing sentence about invoices without a bill (`together-source-read.ts:410`), and the tax stop in the same transaction with "registered for tax: refused whole, no draft is left"; see should 6. (5) Slice 2.

**2. Who sees what.** Each right is asked in each company before a list or a figure is read. Two of three: the third is not read, not named, not in a count, total, choice or file; the one general sentence "not all counted" follows from rights alone, so it is the same whether the third has rows or not; the test compares the two pages. A right in one company only: refused as fewer than two, in the same words for everybody. A hidden field of the list, or only own records, takes that company out; a column hidden in one is hidden in all. Companies come only from the rows of this tenant, never from a request or a design. No leak found. The words of an assistant's answer were not followed to the end.

**3. Figures.** Whole cents, exact, no rounding. Taken out: the smaller side, only when papers equal the books and one account holds them; accounts between two companies are unique in the database (0185), so nothing goes twice; a third party's invoice is no link and stays. Unread is said, never 0.00. Two currencies are refused before any figure. Income less cost of all earlier time is "Earnings not yet closed". Drafts, voids and part payments follow what is open on the day.
- By hand 1, the lane's own: income 1,700.00, cost 700.00, result 1,000.00. Money 987.50; owed 512.50 against 500.00, 500.00 out, 12.50 left and named; result -1,000.00: ends at 0.00.
- By hand 2: invoice and bill 314.00: owed by customers 314.00 - 314.00, owed to suppliers -314.00 + 314.00, balance 0.00. Income and cost still hold 314.00 each, said. While the bill is a draft: nothing out, "314.00 differs".
- By hand 3: invoice 1,000.00, buyer paid 400.00, seller has not booked it: 600.00 out on both sides, 400.00 left at the seller against -400.00 of money at the buyer, balance 0.00, "400.00 differs" said.

**4. Existing reports and presses.** A button with one customer goes through `pressed.one` once, as before. `sharePlaceOf` changes only for a customer on the line; the customers of credits do not. The open papers and billed sums are worked out only for linked papers. A choice with one option is allowed now. `partly` also counts for statements, which says more, not less. The one step back is should 5. The record measures 1.5 s for 3 companies of 10,000 entries; not verified here.

**5. The split.** Each line goes to one customer in its own cents, so it adds up; a line without a customer is billed to nobody and named. Pressed again: nothing new. A line moved to another customer is refused while billed. A draft is taken back as any draft; the void of an issued one is the older way. Without rights at B: the invoice draft is made, the bill there waits for somebody who may. Tax: refused, never guessed, as far as should 6. Not right: M3, should 1.

**6. RULE ZERO** holds: a source, an own record type and the billing button; no page, list or button by hand, no type named in the code. No migration, function, grant, right or table in the diff: the claim is true. Real sign-in: should 14.

**7. Controls.** The six `t1-` ones each change the line they name, and the named test asserts exactly that. Those of BATCH-282 and INTERCO-REPORT-1 only follow moved text and mean the same. Not tested: should 15.
