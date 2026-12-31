# OUTSIDE-1-A8 — one component draws the pages for people outside

Status: CODE FINAL (the one must and the five shoulds of the read are cured; the second read comes next)
CI tier: pull request
Branch `packet/OUTSIDE-1-A8` from `packet/BATCH-289` 5345c15e1d.
**RULE ZERO. Which blocks make this, and can a company build the same without us?** "Outside page", "Show outside" and "Look", as Customize has them; no new block, page, engine or kind of change. The shared part knows kinds of parts and kinds of fields only.

## FOR THE OWNER
No new right, login, address, process or migration. No bill changes. Everything for people outside stays closed.

## Done
- **The shared part**, `apps/web/src/outside-parts.ts`: draws a page from words, look and language. No band, script, form or reader. A test walks its imports and compares them with a closed list. `outside-page.ts` keeps the band for staff and puts it around the page.
- **What is not known.** `outsideText` turns an answer into words; the preview builds the same kind of answer (`outsideAnswerOf` in `field-value-format.ts`). An unknown choice, stage or unit is left out with its label; in a table its cell stays empty. The band names it.
- **Words** in one closed list for each language (`outside-words.ts`), English now. **The look** the company declared is that of the page and of the preview. Pictures are named by their record, targets are 44 points, the keyboard reaches all.
- **Price rules changed after billing:** the refusal names no amount, day or number for who may not read the invoices or their lines.
- **BATCH-289.md:** the last line of the owner's list, and the line about the company's own pages.

## The read at 55e74965cb, cured
- **M1, the preview showed better words than the reader has.** (1) `outsideAnswerOf` gives a date with a time as `dateTime` with its moment, and a text that a form offers as a choice as it is kept. (2) `outsideText` always says the time and UTC of a `dateTime`; the midnight rule is gone. (3) The field where a price rule keeps its prices is found by the billing rules, is not offered under "Show outside" for a record, a line or a link, and a view that shows it is refused. (4) Under Known, and in the conditions of C1.
- **Shoulds.** (1) An amount whose currency a page of staff is not given is left out, and the band says so. (2, 3) A value that is left out keeps its place: no other moves under its heading or becomes the name of the record, which is then called "Without a name" and still leads to its lines. (4) "Not shown to you", "Left out for people outside", "More than one is kept" and why a picture is not there stand in the band. (5) A control for the unit.

**One thing differs from the order.** A company's own date with a time cannot be in a view today: the design is refused (`CANON_DATE_TIME_CONSUMER_UNSUPPORTED`), so it cannot be compared on the database. Instead: a unit test holds that refusal and that such a value is answered by its moment alone; and on the database a built-in date-time at that same moment (17:00 in Edmonton, 10 December), one that its form keeps as a day alone, and a text offered as a choice are compared with `outside_record`. To allow such a view was not asked and not done.

## Conditions of OUTSIDE-1-C1 (it has a migration)
- The reader gives the zone or the local time of a date-time, and says which date-times are only a day. Until then the site shows UTC, and staff see that in the preview. Before that no view may show a company's own date-time.
- The reader says which chosen value it left out (its label and kind without a value; `outsideText` knows that). Today it leaves out the whole entry, so the site would name a record by its second value, and move the second of two equal labels to the first, where the preview does not.

## Ran and passed on this text (sandbox, Node 22.22.2, PostgreSQL 16)
- `outside-preview` 31, `outside-customer-preview` 3, `outside-lines-preview` 4, `outside-door-clicks` 1, `outside-door` 33, `outside-former-costs` 4, `outside-lines` 16, `outside-parts` 8, `outside-pictures` 17, `outside-customer` 36, `outside-visitor` 25, `outside-whole` 11.
- 31 unit files that load the touched files or make such a view, 529 cases; both parts of the types; lint and prettier of the changed files; new document names; `regen-shared --check`; `check-expected-red.sh`; language coverage by `preflight-language-coverage.ts`; eight architecture files but for the four cases below.
- **Controls, each red for its own reason and back:** `a8-midnight-is-a-day-alone`, `a8-unknown-unit-prints-its-code`, `a8-unknown-choice-prints-its-id`. `a8-charged-before-without-the-right` was not run again: its file did not change.

## Red
- Four architecture cases, which stop at "docker ps failed" in this sandbox, as before: three "matrix pre-lock guard / refuses to start" in `dependency-boundaries`, one "matrix lock and legacy-process waits" in `repository-hygiene`.
- **Once by chance:** in the first of five runs of `outside-lines-preview` one `outside_record` ran into the two seconds of the visitor's login. It takes about 20 ms (measured, 10 calls) and did not come back. The cause is not known.

## Not run
Left to GitHub: all else, also the billing files of the refusal, whose program text did not change.

## Known, not changed
- "Show outside" still offers a company's own date with a time, and saving such a view is refused.
- After a price rule is taken off, or where a button copies its field into another, the design no longer says what that text is, and it is offered as any other.
- An amount whose currency the preview is not given may go out with it; the band says that people outside may read it.
- A currency of three capital letters that this release does not list is shown, in the preview as by the reader. To leave it out needs a migration.
- A stage cannot be chosen as a field of a view today; its case is proved by a unit test, not on the database.
- A look with a screen reader by a person.

## Next
The second read, then C1 of `OUTSIDE-1-SITE.md` with the conditions above.
