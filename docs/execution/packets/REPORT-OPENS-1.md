# REPORT-OPENS-1 — Every report offer can be saved, a figure opens its records, an invoice knows what it was raised from

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pull request
Branch `packet/REPORT-OPENS-1` from `packet/BATCH-277` 6d97a5271. Critical: money, permissions, company separation; one migration (0353, two reads). Findings F5 and F6 of TASKS-RENTAL. Names and amounts are invented. No new role, permission, account, ledger role, table or tax rule. No question for the owner. **Joined in BATCH-281: 0353 is `0369_report_opens`.**

## What a person gets
1. **What the form offers can be saved.** State was offered and refused, because the check of the save read the design as it is written, and State is added by the compiler. It now asks the finished design when the written one refuses. A test saves every offer of the form on every list of a company, one by one. It found three more, cured too: the sum of a line's amount (its currency stands on the invoice) was refused; a moment counted apart, and a long text as a group, are no longer offered.
2. **A refusal is a sentence with the name of the field**, never an ID.
3. **Void papers are left out of a new report of money**, and of a new named measure, and the page says so with a link "Count them too". Choosing Void in a State filter asks for them as well. The author can tick "Count void papers too"; the approver reads which it is; the CSV has a column for it. **A report that is live keeps its figures** and says beside them that void papers are counted.
4. **A figure opens the records it adds up**: figures of groups, totals, subtotals and pivot cells, with the same filters, period, company and void choice. 540.00 for L-1 opens its two invoices of 270.00, each a link; the last row is the figure, worked out again in the same snapshot. A line opens its invoice.
5. **"Raised from"**: invoices, and their lines, are grouped by the record that billing wrote them from (a price rule, a bill button, Collect), by a link of that record, and by what it had out (its booking). One invoice for L-1 (270.00) and L-2 (1,230.00) and a second one for L-1: by line L-1 540.00, L-2 1,230.00, together 1,770.00.

## How
- **Nothing is stored for it.** `open_item_supplied_lines` (0082, 0159) already names the sources of every billed line, so invoices of before are grouped too. LINK-START-1, LINK-SET-LATER-S3 and TOTALS-SHOWN-1 leave the lines of a bill out; no field was added.
- 0353: `report_raised_from` and `report_booked_by`, read only, for the module runtime role: IDs of the trusted tenant and the named company. The record itself is joined under the reader's own row rules.
- **An invoice of several records or machines** stands under "Several records", never under one of them; a report of its lines tells them apart. The same after an exchange of the machine: no amount is split by a guess.
- The void state is the one the design names (`openItems[].states.void`, rule J). It is read to leave papers out and never shown. It needs no permission of its own, but a role from which State is hidden gets neither such a report nor its records, also not with "Count them too" (the test the review asked for).
- The records are read by the reader of the figure (`readFigureRecords`), in its read-only snapshot. Their names are read one by one as their own pages read them.
- Body keys `voidPapers`, `links[].raised`, `links[].booked`; surface reader 261: an older server refuses the release. A release without them keeps its bytes.

## Rights
- A report by "Raised from" needs the read of that record type; by what was booked also "See ... bookings" and the read of the thing. Grouped by the record alone, one a person may not read is "Restricted".
- Hidden fields, costs and own records only: the whole report is withheld, as before, and with it every figure's records.
- Who may read the figure and not the records reads one sentence, without a name or a count.
- Closed in the real sign-in: `raised` and `booked`, in the worker and in `staff_member_closed_part` (from its last text, 0352).

## Decided here, to be overruled by a note
- **Leaving void papers out is not closed in the real sign-in.** Reports are open there today; closing it would shut every report of money or leave it wrong. It shows less, never more.
- "By what it had out" goes one step beyond the brief ("a link of that record"): the hires of TASKS-RENTAL book their machine and have no link to it, so the finding stayed otherwise.

## The review
ACCEPT at 61f224ba1 (`origin/claude/review-REPORT-OPENS-1`), no blocking point, one test owed, written. Its join notes hold for whoever joins this packet. After it only tests and this record changed.

## Older tests that say something else now, and why
- `report-company-access`, `report-analysis`: a refusal is a sentence with the field's name (the ID stays in `subject`, by which an upgrade finds the field).
- `report-pivot`: a choice with more options than columns can show was offered and then refused; it is no longer offered.
- `company-rule-pins.json`: two of five, the assistant's shared tool schema and the guidance of its report kind. Customer B's offers, prompt and design text are the same.

## Filed
- A bar of a chart opens nothing itself; the table beside it has the same figures.
- Groups of linked records stand in the order of their IDs, not their names, as before.
- A thing booked by its kind or from a pool is not named by a report; a record made by a Raise button without a back link is not grouped by its source.
- A test of TASKS-RENTAL (`machineIncome`) states today's refusal and that a figure opens nothing: after the join both lines must say the new behaviour.
- From the review: a report may count void papers while it uses a named measure approved with them left out; "Several records" says that there is more than one, also where one is not the reader's to see.

## Neighbours
ONE-SHOP-ROLE-1 and FACTS-OF-DATES-1 also take 0353 and reader 261, and `surface-runtime.ts`. `staff_member_closed_part` is stated whole here: the joiner keeps the rows of all.

## Controls (`test/evidence/REPORT-OPENS-1.expected-red.json`, 10)
All red and restored in the lane: `ro1-void-left-out`, `ro1-new-money-leaves-void-out`, `ro1-records-of-the-figure`, `ro1-several-is-of-none` (money); `ro1-raised-own-company`, `ro1-booked-own-company` (company); `ro1-bookings-right`, `ro1-records-own-right`, `ro1-closed-in-the-worker`, `ro1-closed-in-the-database` (permissions). Older ones that follow their text: 14 rows of `staff_member_closed_part` into 0353 (one of them run: `chart-closed-in-the-database`), and run red as well `chart-closed-in-the-worker`, `reports-s2-link-grant`, `reports-s2-minor-unit-average`.

## Gates (Node 22, PostgreSQL 16 en_US.utf8)
- PostgreSQL, 0 failed: `report-opens` 11 (185 s alone, on the last tree); `report-admission` 2, `report-read-only` 3, `report-v2-provider`, `report-pivot-provider`, `report-reader-bounds`, `report-company-reader-bytes`, `report-company-reader-invoice-report`, `report-analysis`, `report-analysis-reader`, `report-chart-clicks` (Chromium) 1 each, `link-grouped-views` 2, `result-report` 13, `record-invoiced` 1, `migrations` 10, `staff-closed-go-live-notice` 1, `staff-open-kinds` 1, the page budget 1.
- Unit, compiler, integration and agent: every file once, in parts, while the last fixes were made; what was red was repaired and run again. On the last tree but for test files: reports, reader numbers, pins, closed parts and all of integration 595/0; `report-authorization` 23/0; the compile budgets alone 7/0 and 5/0.
- Architecture: 451 of 457. Red here only what needs a real Docker or a user who is not root; the orchestrator runs these six: `matrix pre-lock guard sweeps a planted stale PostgreSQL container`, `matrix pre-lock guard does not touch a concurrent lane container`, `matrix refuses to start when a recent planted container remains after lock acquisition`, `matrix lock and legacy-process waits fail busy at their bounded deadline`, `the matrix refuses to run when it cannot record its lease`, `the wrapper refuses when it cannot record its own lease`.
- Typecheck, eslint, prettier, `regen-shared --check`, `check:schema` (353 migrations): green. Shard 729, provisional.

## Not verified
Hosted CI; clicking in a browser (the pages were read and their links followed as a browser does); an archived server against the new keys.

## Test it yourself
1. Customize, a report on an invoice list: group by "Raised from ...", sum Total, filter State. Draft, approve, activate.
2. Open it: the note about void papers, then press a figure: its invoices, and the same sum below.
3. `PATH=/tmp/fakebin:$PATH ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu node --import tsx --test test/postgres/report-opens.test.ts` (4 minutes).
