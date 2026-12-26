# REPORT-OPENS-1 — Every report offer can be saved, a figure opens its records, an invoice knows what it was raised from

Status: BUILDING
CI tier: pending full
Branch `packet/REPORT-OPENS-1` from `packet/BATCH-277` 6d97a5271. Critical: money, permissions, company separation; one migration (0353, a read). Findings F5 and F6 of TASKS-RENTAL. Names and amounts are invented. No new role, permission, account, ledger role or tax rule.

## What exists and is reused
- The report bodies v1 to v4, their offers (`reportOfferV2`), the two readers, the one authorization (`authorizeReportBody`), the read-only snapshot, the compiled registration.
- `open_item_supplied_lines` (0082, 0159): every line that Generate charges, a bill button or Collect wrote names its sources: the record, its line, and for a line its record. "Raised from" on the page reads the same rows. So **no field is added to an invoice**, and invoices of before are grouped as well.
- LINK-START-1, LINK-SET-LATER-S3 and TOTALS-SHOWN-1 give no such link: a bill's lines are left out of all three. SHOP-RESULT marks entries of the books, not papers.
- The state "void" of a paper: `openItem.states.void`, which the design names itself (rule J).

## What is new
1. **F5, saving.** Cause: State is a field the compiler adds; the form reads the finished design, the check of the save the written one. The check asks the finished design when the written one refuses. A test saves every single offer of the form, one by one. What cannot be saved is not offered. A refusal is a sentence with the field's name.
2. **F5, void papers.** A new report or named measure that measures money of papers which can be void keeps `voidPapers` (the state field, and the void state) in its body and leaves them out. The author can tick "Count void papers too"; a reader can ask on the page, by a link or by choosing Void in a State filter. The page and the CSV say which. A live report has no such key: same figures, and one sentence beside them. Reports without money do not change.
3. **F6, a figure opens its records.** Each figure of a table is a link to the same report with `open=<group>`. The same reader runs, with the same filters, company, void choice and row rules, and lists the records of that group with what each adds, a link to each, and the figure worked out again by the same SQL in the same snapshot. Totals, subtotals and pivot cells too. Asked besides the report's own rights: the read of one record. Without it: one sentence, no names and no count.
4. **Raised from.** A link offer `raised_from.<type>` for every type whose billing (price rule, bill button, Collect) writes this paper, on the paper and on its lines, and one link further on (the machine). A paper of several such records stands under "Several records"; its lines tell them apart. A record the reader may not see is "Restricted".

## Doors and functions that change
- canonical-model: `schemas.ts` (body key `voidPapers`, choice `voidPapers: 'counted'`, a link group of two hops behind `raised_from`), `declared-report.ts`, `declared-report-v2.ts`, `reader-rungs.ts` (one surface rung for both keys: an older server refuses the release).
- compiler `declared-reports.ts`, `projections.ts`; `release-repository.ts` (floor check).
- customization `report-revision.ts`, `measure-revision.ts`, `render.ts` (the approver reads it), `ai-draft-kinds.ts` (guidance).
- runtime `semantic-query-gateway.ts` (`invokeReportRecords`), `declared-report.ts`, `report-authorization.ts`; provider `grouped-report-v2.ts`, interpreter; web: report form and page.
- 0353: `north_star_internal.report_raised_from(company, type, ids, by line)`, read only, SECURITY DEFINER for the module runtime role: IDs of the trusted tenant and the named company only; the record itself is joined under the reader's own row rules. And `staff_member_closed_part`, from its last text (0352): a report that uses `raised_from` is closed in the real sign-in.

## Decided here, to be overruled by a note
- Leaving void papers out is **not** closed in the real sign-in: reports are open there today, and closing it would shut every report of money or leave it wrong.
- A figure of a chart opens nothing itself; the table beside it has the same figures.

## Neighbours
ONE-SHOP-ROLE-1 and FACTS-OF-DATES-1 also take 0353 and state `staff_member_closed_part` or `surface-runtime.ts` again: the joiner renumbers and keeps all rows.

## Questions for the owner
None.
