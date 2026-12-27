Verdict: REVISE
8d7b06a1546161952c61c3f01e6e83e6ac845289

Design read of `docs/execution/packets/SMART-LIST-1.md` and of the contract commit bbedd49c96b2e02fc8467c3b33373da8637fbf32 (`engine-sources.ts`, `engine-source-reads.ts`), against the code of the base and HAND-MADE-SCREENS.md. Reading only; nothing was run or timed.
Right and to be kept: one block for every type, four catalogues and no fifth, no reader names an engine, one predicate for page, count, card and CSV in `listSharedRecords`, conditions that are refused when they are not applied. The contract STANDS as the way; it needs points 1 to 5 as additions before BOOKS-REPORT-1, RECORD-PARTS-1 and TICK-ACT-1 build on it. Slice 1 (conditions on a record's own fields) may go on at once, with points 6 and 7.

## Blocking: the contract

**1. It cannot be asked for less than a whole company.** `source(at, sourceId, partIds)` takes no record and no row; `figure` takes `recordIds` only when it is `known: 'shown'`, "without it every record is meant".
Examples: the part "Time" on ONE job would work out every time entry of the company, and past `limits.rows` the job page says "too many"; "days late" on one order works out up to 20,000 orders at each opening (`step-late-read.ts`, `RECORDS`); the statement of one customer and one account's ledger lines have the same trouble; an act on a ticked row has no way to read just that row again.
Cure: one optional `only` for both reads: `recordIds` (figure, any `known`), and for a source `rowIds` or values of columns the source declares it can be narrowed by (`narrowedBy: columnId[]`: its record, party, account). `limits.rows` counts after that and after the day or period. A figure that is read with `only` answers the same as without; one test for all registered engines says so.

**2. The rights cannot say what three of the listed screens rest on.** `rests` knows only reads (queries, fields), and the reader "asks for no right".
Examples: "Links to send again" (your own slice 4) shows only records whose paper this person may SEND, judged for each record (`contact_links_ended`, `document-attachments.ts:364`); approvals are for who may DECIDE; My time and My result are only the person's own.
Cure: `rests` may also name `operationIds` (asked in the row's company), and a source may say `rows: 'mine'` (the reader takes the person from the trusted session, never from a request) or `judged: true` (the engine leaves out, row by row, what this person may not have, in the statement itself, so that count and page agree). What is left out is told only as the engine tells it today.

**3. "One read answers for ONE company" is too narrow.** My time spans the person's companies (`time-clock.ts`, `companyId` for each row); "All companies together" needs one snapshot over 2 to 50 of them (`ledger_companies_together`), and what is taken out BETWEEN them cannot come from one-company reads added up.
Cure: `companies`, one or more, each with its own `today`; a source says whether it takes several. With several, every row carries its company, the rights are asked in each, and one that may not be read refuses the whole or is left out as the source declares, never named.

**4. A row an act stands on** (note 10). `standsFor` says an action acts on the RECORD. Correct time acts on the entry, not on its job; a journal that repeats has a plan, not a record of the type.
Cure: say it in the file: an act stands on `{ row: sourceId, rowId }`; `standsFor` only opens a page. A row may give a `version` (text) that changes when the row does, for the yes to compare.

**5. The catalogue is walked again for every question.** `engineFiguresOf(revision, typeId)` runs every provider over the whole design, sorts and checks everything, then keeps one type. Asked for each view, condition and column at a change, that is the fault of 26a51e276e again (133 s against 90 s).
Cure: one function that gives all figures and sources with an index by ID and by type; a change asks it once for each design it looks at and hands it on. No memory that outlives a change being applied (22a3e4c8a3 says why). The test counts how often a provider is asked: 100 types, 8 views each, once.

## Blocking: the filter

**6. Whose day?** The design reads "the company's day once for a page". A list may show several companies at once: `nonEmptySet` scopes, `legal_entity = ANY(...)` (`appendLegalEntityReadScopePredicate`).
Example: one list with the repair shop and the rental company two hours behind. At the shop's midnight the rental row of 06-30 reads as late, or the shop's does not, whichever day was taken.
Cure: the day of each row's own company, joined in the statement from the companies of the scope, all taken from one instant; a page two and a tab count use the same instant (put it into the cursor). Test: both companies in one list, both sides of both midnights.

**7. Hidden values.** The base is good: a hidden field leaves the query before anything is filtered, sorted or counted (`semantic-query-gateway.ts:2021`), and a view that names one is not offered. The new parts have to go through the same gate, and the design does not say so:
   - every condition of a view AND of `viewCounts`, every sort, total and card is in the `compared` list of `authorizeSharedListFields`; a figure is hidden when any query, field or operation of its `rests`, or of a figure or currency beside it, is;
   - a request that names one by hand is refused, with the same words as a figure that does not exist;
   - an engine lists in `rests` everything its answer gives away: "days late" that is told only while something is left to pay tells who has paid.
   Test: the technician without amounts asks by hand for "amount left more than 100", for the sort, the total and the tab count: four refusals, no difference to be seen between a paid and an unpaid record.

**8. Honest counts where a figure has no answer.** Not said: what a condition does with an amount in another currency, with a record without a value, and with `tooMany`.
Examples: "left more than 0 CAD" silently passes over an invoice of USD 900.00; one tab whose figure is `tooMany` takes the whole list away, because the tab counts are in the same statement; a list of eight views works out eight engines at every opening.
Cure: a money condition names its currency, and the list says "2 are in another currency and are not compared"; an empty value meets only "empty"; the total of a money column is given for each currency (`list_sum` today adds the column blindly); `tooMany` or out of time leaves that tab without a number and in words, the other tabs and the list stand; figures of tabs are worked out within one shared time limit, and the open view first.

## Owed in the record (no second round)
- RULE ZERO 11: a made-up record type, named nowhere in the code, with a figure and a source of an engine that only the test registers; built by clicking. The record names only the repair shop and the rental company.
- Note 6: say which slices bring My time, approvals and "Issued, not sent" (the last is a figure `yesNo`; `notSentPlan` and its private wire go).
- "Charge so far" is `shown` only (25 rows, 2 s): "Ready to bill" cannot filter by it. Say which `every` figure or source it uses, and that "at least N, not all looked at" stays honest where the page looks at 200 (`READY_LOOK`).

## Can it carry what "could follow"? (after points 1 to 5)
Lists: yes, all three. Reports: posted lines, balances, who owes us, one party, tax, my result, all companies: yes; an opening balance is a column of a source that speaks of a period. Record parts: figures, small tables and one sentence: yes. Rows for an act: yes, with point 4. Not by this catalogue, and rightly: anything with a press.

## Filed
- `collected` throws for all engines when one declaration is wrong: right in a test, but at run time only that entry should be missing.
- `linked-view-filter.ts` is in `packages/canonical-model/src`; the record does not say so.
- Questions 1 and 2 of the record: both answers are right.
