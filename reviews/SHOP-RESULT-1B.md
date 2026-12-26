Verdict: REVISE
96796815042ad594bbf2b94ddfe5a8a0e90d543c

Independent code review, by reading only (`git diff 4305e5548..967968150`); nothing was run. One blocking point. The rest of the report is sound.

## Blocking

**B1. With two currencies, "Others" opens the entries of other shops, with another sum, or nothing.**
`db/migrations/0326_result_report.sql:86` and `:100`; `packages/postgres-provider/src/ledger-report-read-model.ts:538`; the link in `ledger-result-read.ts:249-259`.
- The page without a currency ranks the shops over all currencies together (`sizes` reads `parts`, and `parts` is cut by `unit` only when one is asked for). The link of an amount always carries the currency of its row. To open "Others" the reader calls `ledger_result_page` again with that currency, so the shops are ranked a second time over that currency alone. The eleven largest are then other shops.
- *Wrong sum.* Fourteen shops, one revenue account, one period. CAD: S1 1,400.00, S2 1,300.00, down to S14 100.00. USD: S1 1.00, S2 2.00, up to S14 14.00. The page shows S1 to S11 alone and "Others (3)" = S12, S13, S14: CAD 600.00, USD 39.00. A click on USD 39.00 ranks by USD: S14 to S4 stand alone, "Others" is S3, S2, S1. It opens three entries of 3.00, 2.00 and 1.00 with the heading "Others (3): USD 6.00". None of them belongs to the amount clicked.
- *Nothing.* Thirteen shops with CAD, only three of them with USD, one of the three in "Others". The second ranking finds three shops, so there is no "Others", `columnRecords` answers null, and the click ends in "Report unavailable".
- "Shops you may not see" has the same fault with more than 30 shops: which hidden ones are among the first 30 depends on the currency.
- This breaks the brief ("a click opens that column's entries only"). It is silent and it is about money, so it blocks. The page itself still adds up; single shops, "Not marked" and "Whole company" open correctly.
- *Cure:* rank before the currency is cut away. `sizes` (and so `marks`, `rest`) reads the sums of all currencies of the period; `unit` limits only the rows, `undivided` and the notes. Then the page with or without a currency and the click name the same columns. A shop without an amount in the asked currency then shows 0.00; that is acceptable.
- *Test:* the fourteen shops above in CAD and USD; `opens()` over every amount of the unfiltered page, and once more with the currency asked for. Today no database test of the report books a second currency. One control for this claim (money).

## Asked and found in order
- **The whole.** Whole and parts come from the same `cells`; a line without a set goes to `none` through the FULL JOIN; a set holds one member of a kind (0145), so no line counts twice. An account at +100.00 North and -100.00 South stays as a row with whole 0.00 (`HAVING bool_or`). Period, calendar, company and sign are 0187's own. Voids and undo entries copy the mark and stand on their own day, also when the period cuts a month. The kernel has no year end closing entry; an opening entry has balance accounts only.
- **Closed, renamed, two kinds.** The archived name is read; the name is always today's; each kind reads its own member of a set.
- **Rights.** The books are gated by `ledger_report_access` (release, fence, epoch, live company), in the function and again after the read. The list right is checked in the database and at the page; own records only gives no columns. A hidden shop's ID and name are in neither the page nor the facts. An address with its ID, an unknown ID or another company's shop gives the same "not found". `by=hidden` style addresses give what the column already shows.
- **Migration.** Both public functions are SECURITY DEFINER with a fixed search_path; the helper is not granted; PUBLIC is revoked; only the runtime role may execute. Tenant, environment and company stand in every read of company data. `by` is at most 64 characters, must equal a named kind, and is bound, never put into the text. Time: 2 seconds a statement, 5 seconds in all; 500 rows; 2 MB; 50 entries a page.
- **Without a kind.** `namedResultKinds` reads the release in memory. No link, `keep` or note is added, the drill renderer writes the same text, and no statement is added. Unchanged, by reading.
- **Every company.** No trade in the code; the kind's name is the company's. What cannot be divided is named from the origin of the entry and is not spread.
- **Controls** are seven, all in money, permissions or company separation. The tests go through the real writer, gateway and page, and would fail without the change.

## The page budget
Not by this packet: its change adds no statement to any ordinary page; it runs only in the income statement's reader. On the base (c0bfd889f) the likely sources for the detail pages are the new reads in `apps/web/src/surface-runtime.ts`: `orderedFor.heldInPart` and `.forArrival` (WAITING-STOCK-1), `itemVoids.letGo` (MONEY-ASKS-1), `taxReasons` and `draftProofs` (SALES-TAX). What gives the home page its two I did not find by reading; the joining lane measures it.

## Rulings made here
- Ranking adds currencies at face value (100 JPY as 100 CAD). It decides the order only, never an amount. Accepted.
- A hidden shop beyond the 30 largest stands in "Others" without a name. Accepted: no name is told and the row adds up.
- Entries of "Shops you may not see" may be opened: that reader already sees the same entries in the ledger.

## Filed (no round)
- `ledger-result-read.ts:332`: a period before the first mark says "No amount names a shop yet", though later ones do. "In this period or before it" would be true.
- `0326:83`: any unmarked line on the price difference account is called goods, also one from a journal by hand or a posting rule.
- `result-report-clicks.test.ts`: the title says "and no more reads", but the test counts none.
- The record should say that the page budget's cause is not known, only that it comes with the base.
