Verdict: ACCEPT
c8ce1d09d45809091b440e3ea9c4ac14fcad3b2c

Read against origin/main 28e63b0b0, by reading only; no test was run. The branch tip was still c8ce1d09d at the end. Equal months for costs, days for income: ruled, not reopened.

## Blocking defects
None. No path was found that books a cent twice, loses one, crosses a company or tenant, or widens a right.

## Fix before the batch lands (small, no wrong posting)
1. **The review before the yes can state month amounts that are not the ones booked.** `open-item-capability-executor.ts`, the PREPAID-SPREAD-1 branch of the plan detail, prints the first and the last share only; `render.ts` tells the approver "the last share takes the odd cent". The engine floors the running total, so odd cents fall inside the row. 100.00 over 12 months is booked 8.33, 8.33, 8.34, four times over. The review says "8.33 a month, the last 8.34", which adds up to 99.97. 1,000.00 over 12 is the same with 83.33 and 83.34 (999.97). The books are right and each month shows its true share before its own yes. Fix: when the shares differ, say "8.33 or 8.34 a month, 100.00 in all"; correct the Customize sentence and the record ("the last month takes the rest"). Test: 100.00 over 12. The existing 1,200/12 and 1,000/3 cannot show it.
2. **"Access denied" is still what a person with the right reads when nothing is due.** `recognition.nothingDue` and `recognition.nothingScheduled` have no sentence, so `showIssue` ends in OPERATION_PERMISSION_DENIED. Bill of 1,200.00 ended early, press the button again: "Access denied". The same for income on every day after its month was booked. `recognition.costLineNegative` and `recognition.totalMismatch` also have no words. Fix: add the sentences.
3. **The mended wait makes a new, rare one.** The void now takes schedule rows, then the books. A customer's credit note that names a deferred invoice still takes the books first and the rows after (`open_item_post` -> `ledger_recognition_record_credit`). Before this packet void and credit note had the same order. Now: the credit note holds the journal counter and wants the rows of the invoice; the void of that invoice holds the rows and wants the counter; PostgreSQL ends one. They share the customer's key only when the credit type declares `credits` (`#lockCreditedInvoice`); with `creditsInvoiceRelationId` alone they do not. Nothing wrong is booked, since only one of the two may stand anyway. A run and such a credit note had this circle already. Fix for both: in `open_item_post`, a declaring credit note locks the named invoice's rows before `open_item_post_scheduled`.
4. **A dated line's cost account is not looked up at issue.** Two active Expense accounts, none assigned: an undated line is refused at issue, a dated one of 1,200.00 is accepted. At month end the one shared run is refused for the whole company, income included, and Close with it (`ledger.ambiguousRole`), until an account is assigned. Loud, in words on the page, and recoverable. Fix: call `ledger_recognition_account` for each scheduled line in the plan.

## Limits the record should list
- A bill line with non-recoverable tax cannot be spread. The holding leg is base plus tax, the schedule is base only: 1,200.00 with 96.00 tax gives 1,296.00 against 1,200.00, `recognition.totalMismatch`, refused without words. This matters as soon as tax on bills is joined.
- "Every share named by bill and month" holds up to 24 shares; "names each entry" of a refused void up to 12, then "and N more, the last ...".
- In a company with costs, a run that holds income only shows 50.00 in the table under a summary that still says "(minor units)".
- A second person whose review went stale (`recognition.previewChanged`) gets a refusal, not the fresh review: that name is missing in the two lists of `surface-runtime.ts`.
- `ledger_recognition_lines` asks only for class expense. It would admit `rounding_difference` (normal side "either"), which every run then refuses, and `cost_of_sales`, which `openItemPost.directStockCounter` refuses undated (the dated line hides its role from that check). Customize offers neither and the compiler refuses cost of sales on a bill, so this is only the database's second line. Ask for normal side D and refuse cost of sales there.

## Asked for, and the answer
- **Every cent once.** Shares telescope to the total for any amount and 1 to 120 months; 0.01 over 3 is 0, 0, 0.01 and zero shares are never due. Negative line refused; past months take the bill's day; the commit check ties issue, schedule and entry per line. A second yes is stopped by the spent approval, the digest, the row locks and the alternating sequence. An early end takes only rows whose state is 0, on the day of the yes; its reversal gives the months back on their own days.
- **Income.** All nine restated functions compared with their last text (0198 and 0293): no guard lost, no figure, date, side or refusal changed. The digest has the same bytes when no bill is ended. New on every run: a commit check that no month is booked before its day.
- **Void.** The guard fires inside every void path, names the latest standing entry per month, and takes the rows first, so run and void see each other. A paid bill is refused earlier, as before. With a month booked in closed books: reopen, reverse, then void.
- **Close.** Waits for cost months due, not for months of a voided bill.
- **Accounts.** The holding account is frozen at issue from the entry itself. The cost account is the one assigned on the day of the run; the reversal uses the accounts of the entry. An inactive one stops the run in words until it is active again. A kind can never change.
- **Rights.** Book, end and reverse all need `recognition_run` on that company, asked at the policy preview, in the review and again under lock in the apply. The door that said "Access denied" is open to exactly those people, for the company whose page they are on. New functions: owner postgres, fixed search_path, no grant; the review has the one EXECUTE it had. Those people now also read bill numbers and amounts left: no new right, but say it to the owner.
- **Another company or tenant.** `rest`, `plan`, `review` and the apply all filter by tenant, environment and company. Another company's bill answers "no months left".
- **Older runtime.** Reader 219 only with the choice; the old five-argument call of the review still works through the default.
- **Real sign-in.** Closed in worker and SQL inside a set; alone the kind is in the never-opened list.
- **Company B.** Only the two texts named in the record, plus the button rows and the door that now opens.

## The older income fault ("read, not run"): agreed
Invoice of 15 January, January not booked, voided 5 February, Close January on 10 February: `due(31 Jan)` ignores a void of a later day, so Close says 1 move is due; the page plans for today, finds nothing, and never passes a day. Not for ever: closing through the void's day or later works. No wrong amount. Medium as a nuisance, its own ticket; not made worse here.

## Claims without a test or control
- The mended wait (item 3 of the record): the race test accepts "exactly one stood", which a deadlock also gives. No control, and the record's list of missing controls does not name it.
- Two accounts of one kind, an account made inactive or assigned anew between the bill and a later month: no test.
- The new door for a person without the right, or for another company: no test. The run and review share the older permission controls.
- "Dated that day" in the database, the whitelist of holding accounts in the database, and an end run that touches another bill or income (second half of `earlyMonth`): no test.
The nine new and seven re-pointed controls: each original text occurs once and the mutation removes what it names. No other older control needed re-pointing.

## Join notes
Migration 0294 is also the number of SALES-TAX-T1; reader 219 and shard 356 are provisional. A later restatement of `staff_part_waits` must keep the last line. With tax on bills: see the first limit.

## Not verified
Anything that needs a run: the suites and controls, full CI, whether the deadlock loser is retried by the trust service, speed of the review with many schedule rows.
