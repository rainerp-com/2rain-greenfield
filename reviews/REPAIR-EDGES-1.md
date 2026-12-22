Verdict: REVISE
ff79a8b61a142ef3807b18072fad61cdf1861632

Independent review, first round, by reading only. Range: a970f63e3..ff79a8b61 (six commits, no merge among them). The code was read at 42aacb964; ff79a8b61 adds one line to the record and nothing else.

## Blocking defect
1. **Removing a billed line from the record silently lowers "Invoiced from this record".** `packages/postgres-provider/src/record-invoiced-read.ts` `readLines` reads the record's own lines with `includeArchived: false`, and `recordInvoicedRead` then asks for invoice lines only for the lines it found. An issued invoice line whose source line was archived is never looked for, and the answer is still `ready`.
   - It can happen on every owner-built button. The guard against archiving a billed line (`docgen-invoiced-guard.ts`, `locksOf`) works only when the button declares `lock`. The button both the visual builder and the AI drafter make declares none (`packages/customization/src/document-generation-draft.ts:770`, `lineBillingMember`). In `packages/customization` the word appears only in the raw schema and in the review sentence.
   - Scenario: a job has lines of 45 and 120. The invoice CB-000001 is issued for 165. Somebody removes the 120 line from the job. The job now shows "Invoiced CAD 45.00" and "CB-000001 · CAD 45.00". The invoice is still open for 165 and nothing says that something is missing. With both lines removed the page says "Nothing is invoiced from this record." The owner may then bill the work again.
   - The check `issued && mine.length !== wanted.size` does not catch it: `wanted` was already built without the lost line.
   - Fix: include archived lines when collecting the record's line IDs, or find the invoice lines by the record itself (each drafted row stores it in `header_fence`; `open_item_supplied_by_key_prefix` reads by it). Do not solve it by adding a lock to the button: buttons already released have none.
   - Test: in `record-invoiced.test.ts`, issue 45 + 120, archive the 120 line, expect 165.00; archive both, expect 165.00. Add a control that puts `includeArchived: false` back.

## Not blocking, please fix in the same round
2. **The page writes "denied" audit rows for reads nobody asked for.** The invoice header read is asked with `previewEligibility` first, but the invoice lines read (and the record's lines read) goes straight to `invoke`, which records a denial (`semantic-query-gateway.ts` `#answer`). A role that ticks the invoice but not its lines gets one DENIED row for each view of a billed record. The figure is correctly withheld; only the log is wrong. Fix: ask `previewEligibility` for `listOf(item.lines.entityId)` and for each of the record's line lists before reading. Test: with the lines permission removed, opening the page adds no denied row.
3. **"Raised from" is cut at 50 without a word.** `raisedFromRead` uses `sources.slice(0, MAXIMUM_INVOICES)`. One collect press may bill 200 records (`DOCGEN_COLLECT_CAP`), so an invoice for 80 records shows 50 links as if they were all. The record promises "a link to each record it came from". Say "and 30 more". The same code starts up to 50 reads at once; the neighbouring `line-stock-position-read.ts` reads four at a time so that one page cannot take every database connection.
4. **"Nothing is invoiced" is said before the reader's right to invoices is asked.** Somebody who sees the margin panel but may not read invoices reads "Nothing is invoiced from this record." before billing and "not shown to you" after it. So they learn that an invoice exists, though no amount or number. Fix: if the person may not read an invoice type this record is billed to, answer withheld in both cases.
5. **A removed button can hide its invoices.** `lineRelations` knows only line tables a button bills now or the page shows. If a button is retired and its line table is hidden while another button remains, the same false "Nothing is invoiced" appears. Finding rows by the record itself (fix 1, second form) closes this too.
6. A supplier's bill raised from the record that the person may not read withholds the customer invoice figure as well. Safe, but the sentence gives no hint why.

## What I tested and found right
- **Counted twice:** no. The link is read DISTINCT per invoice line, and only linked lines are summed.
- **Another record's line:** not counted for button bills. For rate-plan billing the stored sources are the record and its parent, so the parent also shows its child's invoice lines. That is a true link, but the panel does not say it.
- **Two currencies:** kept apart; each has its own row.
- **Voided and withdrawn:** released links are not read, a voided state is skipped again on the invoice itself, and an archived draft is skipped. Partly settled and settled invoices count as invoiced.
- **Withheld or cut off:** a withheld or absent field, more than 50 invoices or 1000 lines, a repeating page mark or a failed read all give "not shown" with no number. An unanswered cost reads "Not shown". Defect 1 is the one hole.
- **Another company:** every invoice is read in the page's company through the person's own query; one that is not found there withholds the figure.
- **Raised from:** a record the person may not open gives only "A record you cannot open": no name, type or ID. It asks before it reads, so it writes no denied row.
- **Refused stock step:** the words come only after the person's right to that action is confirmed in that company. A hidden state gives the general message. For Put back the record behind the slip is read with the person's own right, and any failure keeps the general message. The server's refusal is unchanged; the words file only moved.
- **Bare Take on the slip's page:** only the bare command is dropped; the action on the record and Put back on the slip stay.
- **Role preview:** true in both cases. It matches migration 0209: the owner alone may approve, and only while nobody else can.
- **Sign-in wording:** no sign-in file is in the diff.
- No migration, permission, grant or limit changed. No industry word in the new runtime code. No owner ruling was taken; Gap 2 is only written up.

## Controls
All six remove what they name and point at a message the test really gives. None covers defect 1, a named record in "Raised from", or the stock-step words shown to a person without the right.

## Join notes
- Shard 203 is new in `ci.yml`, `package.json`, `run-matrix.sh`, the hygiene test and the reachability list; renumber at the join.
- BILL-TAKEN-1 edits four of the same files. It keeps the record's line as the first source, so the panel will find its lines.

## Not verified
- Nothing was run: no test, control, typecheck or CI. Defect 1 is read from the code, not reproduced; it rests on the line archive being accepted when the button has no lock.
- Whether a composed page offers the removal of a line at every step of an owner's record.
- Page speed for a record with many invoices.
