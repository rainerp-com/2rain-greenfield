# SCREENS-UPGRADE-1 — Screens one can move, read at a glance, and make one's own

Owner, 2026-12-25: build the Gantt, board, tables, charts, forms and company
look on the side, on this branch, outside the orchestrator's batches. Every part
is a Customize choice or a person's own view. No migration; no posting, booking
or permission rule changes.

1. **Gantt.** Bars with progress, the lines between steps, today, weekends, and
   warnings in words for an overlap or a step that starts too early. A bar is
   dragged or stretched; the record's Edit form opens with the new dates and the
   person saves.
2. **Board.** Cards are dragged to a stage; the same review and confirm follow.
   A board now reads its dates as days, not as raw instants.
3. **Tables.** Rows grouped by a column (the server sorts them), a person's own
   columns, values typed into a row, and a bar for a percentage.
4. **Charts.** Parts stacked in one bar, a shaded grid, an area under a line;
   marks lead to their row. A report with a chart is drawn on a role's first
   page. Every company report used to stand in one twelfth of its page; fixed.
5. **Forms.** An optional field may show only for some answers of another. A
   field with a value always shows, and all show without the script.
6. **Company look** (`declareCompanyLook`). Seven accents or the company's own
   colour, made readable in light and dark; six backgrounds, corners, row height,
   and light or dark. Each person may choose light or dark.
7. **Rounded corners** (owner, 2026-12-26) are the standard: 10px on buttons
   and fields, 12px on boxes, 16px on cards, pills for counts. All come from one
   scale now; some fifty sizes were written in place and ignored it.

8. **Looks and rules** (owner, 2026-12-26), one Customize form for each record
   page and list, and the assistant's own draft of the same member
   (`addPresentationRevision`): how wide a field is; the order, width and hiding
   of line columns; what a button is for, its picture and its place; and what is
   coloured, greyed out (with the reason) or hidden while a condition holds.
9. **Drop-downs** (owner, 2026-12-26). Buttons that do not all fit stand under a
   name of the company's, or in a "…" on the page, on a row or line, and on the
   edit form. A row shows two buttons and folds the rest. A field may open the
   pop-up of a button. The assistant keeps one or two buttons in sight and puts
   the others in a drop-down unless the request says otherwise.
10. **Small things line up** (owner, 2026-12-26). Units, "Clear", statuses and
   figures stand on the line of what they are about; "* Required", zero counts and
   empty fields take less room. A field's name stands above or beside it, for the
   company or for one page. `measure-alignment.ts` measures all of this.
11. **An emptied box is empty** (owner, 2026-12-26). Emptying a box and saving clears
   it; a required one asks for a value. "Clear" is gone (ADR-0053, amended).

Decision — a look changes what people see, never what they may do; the server's
own checks stand, and the form, the assistant and the approver's text say so.
Decision — places are the page's own parts, never pixels; one page has one main
button; a line is coloured, never hidden, so its amounts add up in sight.
Decision — ADR-0036 gains behaviours 8 (dragging) and 9 (how a page is shown);
ADR-0086 is amended: a drop prefills, never saves.
Decision — new readers 248 to 253, so an older runtime refuses these designs.
Decision — staff may not open `declareCompanyLook` until it is ruled on.
Decision — any button that opens a task may stand on a row, a form or behind a
field; a link to another record stays on the page that names it.
Owed — AI cases P06 and P07 score the drop-down default; no live run was made.
Left out — a logo picture (it needs file storage and its own checks), a running
total while typing (the server computes money), and free days shown under a date.

## Test it yourself

Customize: “Company look”, “Arrange a form”, a report's chart, a list's looks,
a timeline and a board. Then drag a bar and a card, and press Display on a list.

```sh
node --import tsx --test test/unit/{timeline-chart,report-chart,list-display-state,layout-show-when,declare-company-look-customize,page-look}.test.ts
```

## Evidence

The tests above, and `test/postgres/{board-policy,first-page-clicks,presentation-list}.test.ts`. Full CI runs on
the pull request.

Measured at `152faf628` on the laptop, one at a time, all green: presentation-list, board-policy, first-page-clicks,
timeline-view-tenant-shared, form-fill, calendar-view, report-company-reader-invoice-report, dispatch-day (in two runs), and
board-held-money: 996 s there against its own 900 s limit, so it was run from a copy with a longer one; its CI estimate is 515 s, and the
other files also ran 2 to 3 times over their estimates. One isolated compile takes 4.6 to 5.4 s at base and at head alike; a whole go-live
was not timed at base.

Main was merged in at `135f330ca4` (18 conflicts, nearly all additions on both sides). Owed: P06 and P07 against a live model.
