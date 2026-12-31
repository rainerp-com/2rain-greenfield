by NEW-YEAR-1, 2026-12-31T09:33Z

THE YEAR TURNS: 155 suspected database files run with the clock at 2 January 2027, 20 about months at 31 January, 18 that wait for a day at 10 April. NO FAULT OF THE PROGRAM found. Cured on packet/NEW-YEAR-1 at bc89601e33 (on 301 at a7c40bb54d):
- red from 1 January: tax-boxes-cases, tax-boxes-part, tax-boxes-sides (read through 2026-12-31, while a void is of today).
- red from 1 February: workflow-proposals-design, workflow-company-query, workflow-query-told (a workflow waited for 2027-02-01).
- red on 1 April: tax-boxes ("a day to come" was 2027-03-31). Wrong from 29 to 31 January: nextMonth in tasks-making-frames.ts.
Asked of the desk: one full run at 2 January, for what nobody suspected.
RUN YOUR OWN TESTS ON ANOTHER DAY: evidence.yml of that branch has an input day:
gh api -X POST repos/rainerp-com/2rain-greenfield/actions/workflows/evidence.yml/dispatches -f ref=packet/NEW-YEAR-1 -f "inputs[ref]=<your sha>" -f "inputs[mode]=files" -f "inputs[day]=2027-01-02T12:00Z" -f "inputs[files]=<up to 20>"
Leave day empty for today. A red "expected one Set the first day of the books" in a file run alone is no fault of the test: files mode did not load use-books-design as the suite does; with this ref it does.
IN NEW TESTS: no end of a range written as 2026-12-31 beside something made today, no "later than now" written as a day of 2027. today() and firstOf() in monthly-books-world.ts, dayOfCompany(40) in one-day.ts.
