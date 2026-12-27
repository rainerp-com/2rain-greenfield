Verdict: REVISE
19490c3cc450001b594d8b786e7ba348d3143a9c

INTERCO-BILL-1, code review of the ENGINE against the design read (e747ae865), the notes of batch 282 and points 6 to 26 of batch 283. Read against its base d1d391b08. Read only: I ran no test, gate or control. The branch has moved on by one note (e17c7f075), no code.

The making of the bill is right: the four points of the design read are cured, and I found no way to two standing bills, to a posting, or to a word for somebody who holds one company. ONE defect must be cured before batch 282 joins it: the reading that the combined report will use can be too small without saying so. Only that difference is read again, not the whole packet.

## P1. `owedOnDay` answers a sum that leaves papers out, and says nothing (money)
`db/migrations/0364_intercompany_bills.sql:281-288`, `packages/postgres-provider/src/own-company-bills.ts:1033, 1058-1065`.
`intercompany_bill_pairs` takes the last 1000 links of the seller with EVERY partner, in both directions, and only then drops those this person may not read, or whose type is not in the part any more. `owedOnDay` counts what is left: `links.length === 1000`.
1. Harbour has 1,100 links: 700 with Quayside, 400 with Lakeside. The reader holds Harbour and Quayside. The last 1000 hold, say, 620 of Quayside; 620 is not 1000, so an answer is given without the 80 oldest. An invoice of 314.00 among them that is still open stays in both the receivable and the payable of "All companies together", and nobody is told.
2. The part is taken off, or its bill type is changed: every link is dropped, the answer is an empty list, which reads as "nothing is owed between them". The 314.00 that was taken out yesterday counts twice today, also for earlier days.
3. The same count makes `pairs` say `more: false` when a link among the 201 was dropped.
4. The other way: a pair that is paid stays a link for ever. A group with five such invoices a working day passes 1000 in its first year, and the report has no answer from then on.
5. It cannot answer in time either. Each link asks both rights by itself: at least 9 whole projections of the release are read and parsed for ONE link (part 1, two shapes 4, rights 2, two companies 2). That is about 1,800 for `pairs` and 9,000 for `owedOnDay`, in one statement; at 5 ms each (my assumption, not measured) 9 s and 45 s.
Cure: one function for `(released, seller, buyer)`, or the pairs grouped by company pair and type pair. Shapes and rights are asked ONCE for each group, not for each link. The limit counts the rows of that group before anything is dropped. Whatever was withheld, not in the part any more, or above the limit gives NULL (`owedOnDay`) or `more: true` (`pairs`), never a smaller sum or an empty list. For `owedOnDay` leave out links whose two papers are both settled or void and were so on that day, or set no limit once the rights are asked once.
Tests: 3 links with the limit set to 2 and one of them with a company the reader does not hold; the part taken off with 314.00 open; the time for 200 links written in the record. A control for the first (money).

## "Done already?" does not fit contract(ENGINE-ACTIONS) 2 yet (6c459ef95); for the entry of points 25 and 26
Not a defect of this commit, but `stepEngines` refuses to start an entry with derived keys whose engine has no `did` (`step-engines.ts`, `stepEngines`). This one derives its keys (`openedRecordKey`), so:
- Today the same yes after a lost answer gives `stopped`, `billStands` with the bill (`own-company-bills.ts:655-670`). Nothing is made twice, but it does not say "this form made it". `request_key` is stored and `intercompany_bill_facts` returns it, only of the standing link, and the provider drops it.
- `did(view, thing, requestKey)`: read `intercompany_bills` by invoice AND `request_key`, also a replaced link and a bill that is over, with both rights as in `intercompany_bill_links`; null to who may not. Asked before everything else. Then a yes sent again after the bill was voided says "this form made the bill; it was voided since". Today, as I read it, that yes ends in `refused` with a raw code and no sentence (no test has it); no second bill either way, since the bill's ID comes from the key.
- `make` catches its own refusals and RETURNS them. Inside an open `commitConfirmedSteps` (an import, the ticked rows) it has no transaction of its own: `changed` and `refused` then come back after the draft and its lines were written, and the list would commit them. There a refusal must end the list (thrown), or be compared before the first write. For the same reason `review` must never run inside an open list: it would not be undone.
- `locks`: the two company rows (the buyer's for writing), the invoice's key, the invoice. `may` = `offer` is not null. `there` = issued and no bill stands.
- The company that is asked (point 26): another company than the named one is answered with the words for "not here", never "this customer is not that company".

## Looked at and right
- **One bill.** Two presses: both company rows, the invoice's key, then the facts again in a fresh statement, and a unique index behind it. A review is that very press, undone. Removed, voided, made again, restored at the same moment: one stands (`0364:139, 267`); a bill that was replaced never comes back.
- **Void and credit.** An invoice voided before the yes makes none. Voided, credited, paid or changed on one side afterwards: nothing is undone by itself; it is named with the amount and the way out, for a draft and for an issued bill apart (`paperDifferences`). A credit before the bill is said in the review, and the bill is for the whole.
- **Amounts.** Copied line by line without rounding; the database compares every line, the total, supplier, currency, company and that this very transaction made the draft. Total and subtotal of the invoice must be the same.
- **Tax and accounts.** No treatment is chosen: a registration not ended in either company, or an assessment also of 0.00, stops it, by the shared 0363. Cells for tax, account, shop and job are offered by neither Customize nor the compiler.
- **Posting.** Nothing is posted. The bill is made by its ordinary create under the person's own rights; a robot is refused by a trigger. Accounts are asked at Issue as for every bill.
- **Rights.** Both walls ask reading of the invoice and its lines here, and making and reading of the bill and its lines there; `offer`, `review`, `make`, `papers`, `companies` answer null, `pairs` nothing.
- **Customers apart.** Tenant and environment in every read, forced row security, no table right to anybody, links that only move forward.
- **Real sign-in.** `declareOwnCompanyBills` stands in `STAFF_KINDS_AFTER_OWN_REVIEW`, so nobody can publish the part there.
- **Lock order** (ADR-0094, point 9): write fence, policy epoch, both company rows with the lower ID first, the key, the invoice, the new rows. The buyer's row for writing at once is right: the create takes it so. A press waits for no old bill's row, so a restore, which takes the key after its bill, makes no circle with it.
- **RULE ZERO.** No page, panel, list or address. In `apps` only the words of a merge refusal changed. No type is known by name; a made-up pair is tested. The kind turns on the engine only and says so.
- **Controls.** Eleven, all of the five areas, each on a real guard.

## Filed (no round)
- The record's Proof says only `GATES`: what was green at this commit, and whether the eleven controls were run, is not said. Fill it in before the join.
- The table "Blocks that exist near this one" (point 15) is missing, and the record still speaks of ENGINE_ACTIONS: it is STEP_CATALOG.
- Whoever may merge customers reads "one of your own companies", and naming a record twice says `partyTaken`, also when the naming was done in a company this person does not hold. Neutral words for whoever may not read it there.
- The restore refusal names "the invoice it came from" to somebody who may hold only the buying company. "Another bill was made in its place since" is enough.
- A bill type that is not issued any more gives a null shape, and `intercompany_bill_over` then fails on a null column name: `offer` on its invoices ends in a fault. Let it count as standing.
- For a day before a bill was voided and made again, `owedOnDay` knows only the new bill; the old one stays in the payable of that day.
- 100 lines in one press: the review has 15 s; no time is written down.
- Named companies: the last of two people wins; the yes carries nothing of what was shown.

## For the join of batch 282
- Take it after the cure of P1, never `owedOnDay` as it is.
- 0363 is the same file as in INTERCO-STOCK-1: keep ONE. Both packets have a 0364: renumber above 280 and 281; the controls name the file. Reader 268 and shards 787 to 790 are provisional; schema picture, table count and pins anew.
- Whatever restates `docgen_restore_raised` keeps `intercompany_bill_back` beside it.
- Test in the report: 314.00 and its bill, receivable and payable 0.00 together; after a credit of 14.00 on both again; with a DRAFT bill 314.00 stays, and the page says why; a null answer is said as "not taken out", never shown as 0.00.
- Take out the smaller of the two sides; the rest is named as not matching. INTERCO-REPORT-1's sentence on papers must also cover "Make the bill".
- Goods moved by INTERCO-STOCK-1 and also invoiced are owed twice: the review of the act says so once it is an entry; the engine does not know it today.
