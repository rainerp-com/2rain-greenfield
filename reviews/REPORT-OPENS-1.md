Verdict: ACCEPT
61f224ba1d8392c18fac8940f691f2e9e576293c

Read only; no test was run by the reviewer. The code the record names is all present; `@@GATES@@` is still a placeholder.
No blocking point.

## What was traced
- **The sum is the sum of its list.** The records of a figure come from the same function as the figure (`grouped-report-v2.ts`): same candidates, joins, row rules, filters and void choice, in one read-only snapshot. The total under the list is worked out again from those rows. "Raised from" and "booked" answer one row for each paper or line (`GROUP BY` in 0353), so no join doubles an amount.
- **540.00, 1,230.00, together 1,770.00.** By lines each machine has its own; a whole invoice of two machines stands under "Several records", never under one of them. A line taken off a draft no longer counts; a voided line keeps its place for "Count them too".
- **Hidden fields, costs, own records only.** Opening a figure passes the whole authorization of the report first (`authorizeReportBody`). A hidden field, a cost or a record type of which the person sees only their own, on the source or on any link, withholds the whole report, and then nothing opens. The void state stands in the body of the report, so a role that may not see State gets no figure at all: "Count them too" cannot be used to tell which invoices are void.
- **An address changed by hand.** The figure is parsed strictly (four keys at most, bound values, offset limited) and the parameters go through the check of the report itself. A hand-written key of a hidden linked record matches nothing: its rows carry the one word "Restricted".
- **The records need their own right.** Without it one sentence, no name and no count. Names are read one by one through the ordinary page read.
- **Two companies.** Both new reads take tenant and environment from the trusted session and the company by name, and may be run only by the module runtime role. The record found is joined again under the reader's own row rules.
- **By what was booked** also needs the right to see those bookings and to read the thing.
- `staff_member_closed_part` was compared with its last text (0352): five lines added (four rows, one comment), none lost.
- A live report keeps its figures and says that void papers are counted; the approver reads which it is.

## Tests owed (no round)
1. A role that may not see State, on a report that leaves void papers out: the report and its records are both withheld. Traced, not tested.

## Join notes
- **278:** `staff_member_closed_part`: 278 still states it in 0352, so this text may follow, after 278's 0353 to 0355 (renumber). LINK-SET-LATER-S3 leaves bill lines out, so "Raised from" is untouched.
- **279, RENT-STOPS-1:** it restates `staff_member_closed_part` from an older text: one last text with every row. LINES-MOVE-1 states it too (0348). LINES-MOVE-1 refuses to move a billed or drafted line, so a paper's source stays true.
- **279, SHOP-PLAN-2:** shared places only (`semantic-query-gateway.ts`, `serving-gateways.ts`, `module-runtime-interpreter.ts`).
- **280, ONE-SHOP-ROLE-1:** also 0353 and reader 261 (ROLE-PDF-1 too): one reader number that names all features, or one each; an older server must refuse every one of them. Joined test: a person with only "own result" opens no report and no figure.
- **281:** FEE-AT-28-1 states `staff_member_closed_part` as well. With CANCELLED-ASKS-1 only `surface-runtime.ts` and `module-runtime-interpreter.ts`, different places. The test of TASKS-RENTAL (`machineIncome`) must turn to 540.00, 1,230.00 and 1,770.00.

## Filed
- A report may count void papers while it uses a named measure that was approved with them left out; the page says that they are counted, not that the measure differs.
- "Several records" tells a reader that there is more than one, also where one of them is not theirs to read.
- A bar of a chart opens nothing; the table beside it does.
- `@@GATES@@` and the status line.
