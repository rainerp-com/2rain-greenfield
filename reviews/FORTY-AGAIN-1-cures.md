Verdict: REVISE
fe3d1c11d88ab898edfbe36142bc7aac07aa24e4

Range read: 00f0dc779..fe3d1c11d8, with git only. Nothing was run; what is said below follows from the code.
One blocking point: a one-word cure and a test. No wrong period and no wrong figure was found.

## Blocking

**B1. After the first day was moved, a report over records cannot be exported, and has no second page.**
- Where: `packages/postgres-provider/src/module-runtime-interpreter.ts:1751`, `reportPage(view, report, input, ...)`. `input` holds the days as typed; the days that were read are in `used` (line 1649).
- Why: `reportPage` binds the page to `req.parameters` (`packages/runtime/src/declared-report.ts:511`) and gives that binding to the export (518) and to the next page (525). The page writes the moved first day into both links (`apps/web/src/component-registry.ts:11040`, 11217, 11219). So the link asks with other days than the binding holds, and is always answered "refresh".
- Case, with the lane's own report "Trips by harbour": 2 January 2027, From 2027-01-01, Before 2027-01-01, "Apply filters". The page moves From to 2026-01-01 and shows North 2, which is right. "Export CSV" now asks for 2026-01-01 to 2027-01-01 with a binding over 2027-01-01 to 2027-01-01: status 409 on a download link, so no file, every time it is pressed on that page. With more than 50 groups "Next page" says "Results changed. Refresh the report." although nothing changed.
- Way round: press "Apply filters" again, or "Refresh report" after a failed next page. Nobody is told so for the export. It fails closed: no file with other days ever leaves.
- Every company-made report over records has it, on the very press N1 is about.
- Tried to disprove: nothing between the page and `reportPage` changes `input`; `used` is taken only for the receipt (1774). Reports over an engine's rows are safe: their link keeps the typed days. The books are safe: the next page keeps the typed days, and the cursor binds those.
- Cure: `reportPage(view, report, used, snapshot, limits)`. In `test/postgres/report-days.test.ts:315`, press "Export CSV" on the moved page and compare the file with the page; with a small page size, press "Next page" too.

## N1 otherwise: right
- **Books** (ledger detail, income statement, the same by shop, balance sheet): the first day comes from the database's own fiscal start of that last day, with the calendar of that day (0106, 0187, 0327). Boxes, sentence, notes, drill links and the budget beside it all use the days of the answer.
- **Book year from July:** 30 June 2026 gives 1 July 2025, in the books and in the other two kinds. Year 1 is clipped as the database clips it.
- **Balance sheet:** "Compare with the day before" moves to 1 January 2026, so it compares with 31 December 2025, as it opens for that day.
- **Comparison with an earlier period** on engine reports: worked out from the moved days. The file has From and Through on each row, and the sentence.
- **"Before" on record reports** is not counted: before 1 January is all of 2026, and the sentence names 2026-12-31. Right.
- **Time zones:** civil days throughout; "today" is the company's own day.
- **No calendar:** the books stay hidden as before. No figure is made up.
- **Rights:** a day is called impossible only when the same person gets the report for another day, so nothing kept from them is told.
- **Ordinary days:** same query, same days, same figures.

## Points A to D
- **A: half done, and the record says so** (status BUILDING). The three places are cured. The adding up of "Prior years" and 6050 is right and hides nothing. 1 January was run on 88 files and 49 click journeys, by the lane's word. 2 and 31 January and 28 February still run: this must be finished before CODE FINAL.
- **B: done.** I counted the table: 27 PASS, 12 OTHER SET-UP, 1 waiting; 17 K, 2 K-, 20 S, 1 not done. The headline agrees. "Closed parts used" is back; 15 and 36 name the installer's command; "ten in a row" says what stands elsewhere.
- **C: done.** 31 and 39, below.
- **D: done.** One row of the list, in order: customer, place, period, amount, prepared by, rule.

## The proofs
- **31: now as the text says.** The prepared draft itself is issued, with 160.00 on 1100 and 4000, then emailed from the page's forms. The removed and the voided drafts are those of a second place. Issuing goes through the operation gateway, not the button; the row says S.
- **39: now as the text says.** Priya gets the box `prepareMonth`, brings the file and matches; her page offers no complete, fee, reopen or deposit; the books do not move. Nora posts the fee and completes, 30,398.10. S again; Priya's role is given by a helper, not on the form.
- **35: not done**, and said so. **37: not touched** in this range.

## RULE ZERO
Kept. `report-period.ts` knows no report. The rule stands in the three places where reports are run, and a made-up record type proves it. No new page.

## Nothing weakened
No assertion lost: those of 31 moved to the second place and grew. Shard 844 is added and no shard is lost. `validReportParameters` lets From after Before through, but its only caller goes on to the run that moves it.

## Filed (not blocking)
1. **"My result" has the same New Year fault, and worse words.** `apps/web/src/my-result.ts:63`: From after Through gives null, and `renderMyResult` answers 404. A shop's manager who changes only Through to 2026-12-31 on 2 January loses the page. It is older code and a page of its own, not the general block the ruling names, so I do not count it against the lane. It is met from 1 January on: I advise curing it in the same round with the same rule, or ruling it out. The record names only the tax report as an exception; the combined report, the open accounts and the ledger file also have their own rule, and refuse in words.
2. Engine and record reports take the book year's month as set today, not as of that day. For a company whose month changed, the sentence "the first day of that book year" could be untrue, and differ from the books. I found no way in the product to set or change that month, so nobody can meet it now. To be cured with the first form that sets it.
3. Income statement by shop with a day that does not exist (only by address, a date box cannot send it): the form comes back without its `by` (`ledger-report-read-model.ts:892` runs before 611), so the next press shows it without columns.
4. An engine report asked through 0001-01-01 with a later From would ask for a balance on 0000-12-31 (`source-report-run.ts:356`), which PostgreSQL refuses: "not available" instead of words. The books refuse that day in words.
5. The list of records behind a moved figure does not say which days it covers; its records are the right ones.

## Not read
Which closed part each S task needs, against the code. The older parts of the tasks files and the design files. The click journeys. ci.yml beyond the shard numbers. The tests' run times and results are the lane's word. The one merge has no hand resolution.
