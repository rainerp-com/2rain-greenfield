# FACTS-OF-DATES-1 — months, weeks and days between two dates in any worked-out field, and a condition on a link

Status: CODE FINAL again after the review; the difference from 3b8c2ea82 waits to be read
CI tier: pending full
Lane 2026-12-26, `packet/FACTS-OF-DATES-1` from `packet/BATCH-276` f40dd0efc. Batch 279. No new role, permission, account, tax rule or dependency. No question for the owner. Migrations 0348 and 0349 and the reader rungs (operation 256, 257; query 256) are provisional.

## What an owner can do now
1. **Months, weeks and days in a formula**: `months([Out], [Back]) * 160 + then_weeks([Out], [Back]) * 40 + then_days([Out], [Back]) * 8`. Whole months by the calendar, then whole weeks of what is left, then the days left; a started day counts. One function (`civil-calendar.ts`), which the price block now asks too. Each date is of the record, its header or a linked record. The second before the first: empty.
2. **The time of a booking** as values of the record that books: from the first hand-over to the last return as they stand now, in the company's time. 3 June to 20 July is 1, 2 and 3: 264 hours allowed; 280 used are 16 over. A corrected return moves it at the next read; an issued invoice stays.
3. **"When …, then …"**: a choice has one of these options, a link or a field is filled in or empty, the record behind a link is in one of these stages, a yes/no is on (its own, or of the linked record). Told in the owner's words, beside the field and the link, before anything is saved. In four places:
   - before a save (also "required only when"), the same in the form, an import and for the assistant;
   - before an action (`guardMove` `whenThen`);
   - when a button is there: any button that makes something, also one already live, up to three facts; the page leaves it out and a press is refused, whoever presses;
   - an input of a company rule: yes while the link is filled in (`inputs[].link: "filled"`).

## Decisions
- **An empty link has no stage and no yes/no**, so "the job is Open" is then not so, never unknown.
- **A link this person may not read.** "Filled in" and "empty" are of the record itself and answer for everybody, naming nothing. Stage and yes/no read the linked record: without the right a save or an action is refused, the same whether the link is empty or leads to any record, and nothing of it is told.
- A booking still out, or with a gap in its use, has no time yet: empty, with the reason. Without the bookings' right: "Hidden".
- The release check makes examples of these rules: a linked record is brought into the wanted stage by its own actions that wait for nothing. If there are none, the rule is refused when it is drafted, and the sentence says to put it before an action instead.
- Closed in the real sign-in until a review of its own: all of it (`STAFF_PARTS_CLOSED`, 0349 the one last text). A design without the parts keeps its reader floors.

## Limits
- A date of a linked record is read when this record is saved; a later change there shows at the next save.
- Time that was stopped or did not work is not taken out of a booking's time; the approver reads so.
- A link is chosen when a record is made. A quote for ourselves can therefore not be turned into one for a customer afterwards; the rule refuses it and says why.
- A button asks its own record only, never the linked one. A page states at most four links; a button beyond that is offered and refuses at the press.
- A company rule's question about a link is typed in the calculation form (as its other inputs); the assistant writes no company rule, as before.

## Where RENT-STOPS-1 meets this
Its "stopped" and "collected" change where a hire's time ends. Here the end is read in one place, `platform.booking_moments_for_records` (0348); the join changes that function and nothing else.

## Test it yourself (invented names)
1. Customize, on Hires: "Time of a booking", names Months out, Weeks out, Days out, allowance 160, 40, 8. Hand a generator out on 3 June and take it back on 20 July: Hours allowed says 264.
2. Customize, "Add validation" on Quotes, "When …, then …": When “For” is “Customer”, then “Customer” is filled in. New quote: the sentence stands beside Customer; save without one and it is refused.
3. The second rule: When “For” is “Ourselves”, then “Customer” is empty.
4. "When a button is there" on Quotes · Make work: only while “For” is “Customer” and “Customer” is filled in. Open a quote with nothing chosen: no button.

## Tests and controls
- New: `facts-of-dates-count`, `facts-of-dates-design`, `when-then-design` (unit); `facts-of-dates`, `when-then`, `when-then-rule` (PostgreSQL). Two trades each: a generator hire and a workshop's visits for the dates; quotes for a customer or for ourselves, a workshop's visits for a job, and a hire's company rule for the links.
- Controls, all eight red and restored: `fod-started-day`, `fod-press-for-many-asks-too` (money), `fod-bookings-right`, `fod-links-closed-in-sign-in`, `fod-condition-waits` (permissions), `fod-other-company` (company separation), `fod-still-out` (bookings), `fod-button-asks-again` (money and stock).
- Older controls: 22 of the sign-in point at 0349, the one last text. Four repaired because their text moved: `ext-link-loses-currency`, `mt-open-in-worker`, `x7-absent-withheld`, `x7-mixed-type-refused`. Run red and restored: these four and 12 of the 22. The other 10 have PostgreSQL tests and were only validated: `clock-fix-credit-waits-in-sql`, `su-closed-in-sql`, `batch-268-price-kind-open-in-sql`, `aba-closed-database`, `link-days-closed-in-sql`, `rc-closed-in-sql`, `sg275-ready-list-open-in-sql`, `role-choices-wait-in-sql`, `b272-income-months-open-in-sql`, `prepaid-open-in-sql`. None deleted.
- Pins that changed on purpose: the words a design without the part reads (`company-rule-pins.json`; its release is the same byte for byte), the reader rungs, the closed parts, the block pairs "rule and button" and "booking and calculation" (silent before, now together).

## Gates
- Types, ESLint and Prettier on every touched file, `regen-shared --check`, `expected-red validate`: clean.
- Unit: all 525 files, 7,254 tests. They ran over several of the last commits; what a later commit touched ran again after it.
- Compiler and integration: 51 of 51 files; the speed budget alone on an idle machine, 1.3 s and 0.8 s of 5 s.
- Architecture: 44 of 47 files whole. Five tests cannot pass in this sandbox: `dependency-boundaries` 17, 18 and 19 and `repository-hygiene` 9 (a real Docker), and `test-lock-observability` 8 (a user who is not root).
- PostgreSQL: 24 files, 186 tests: the three new ones and 21 neighbours (validation, guarded moves, links set later, company rules, buttons that raise and bill, totals of time and of what was made, linked reads, import, formulas, sign-in). The three new ones again on the last code.
- Database snapshot: right for 349 migrations on a `C.utf8` cluster; this sandbox's own en_US puts six `attest_booking_approval` rows elsewhere, as in batch 276.
- Not run: the other PostgreSQL files, the browser specs, the production build, language coverage (it reads the evidence of a full run; the decision file is there).

## Review of 3b8c2ea82: REVISE, both points cured
- **B1, money.** A press that makes one for every linked record now asks the condition of that record's own button too, in the press and in its preview, by the one reading `conditionHolds` that the button itself asks. Three sections of 450.00, 450.00 and 1,200.00, the third waiting for something: two are made, the third is left out by name with the owner's sentence. Test in `sections-one-bill-rules`, control `fod-press-for-many-asks-too`.
- **B2.** "Not visible to you" on a link counts as filled in on the page, for everybody, and tells nothing more. Unit test in `when-then-design`.
- Two small points done as well: a link asked for itself carries the mark of a closed part on an action too; the approver reads that the same date twice is 0 days.

## Filed
- A button pressed by a "record follows" rule: its stage is checked when the design is drafted, its condition only at the press, which then refuses the person's whole action. "Ready to bill" and the preview of an undo do not know the condition; the press refuses.
- The press for many looks at own buttons that copy lines, for the stage and the condition alike; an own button without lines does not hold it back, as before.
- A press sent again after its record changed is refused by the condition, as by the stage.
- No test counts between dates with a time that are read through a link.
- For the join: 0349 must stay the last text of both closing functions, with every row of the other packets; numbers 0348, 0349 and readers 256, 257 are taken elsewhere.
- `test/helpers/expected-red.mjs` accepts no single entry, so a long manifest starts again from its first one.
