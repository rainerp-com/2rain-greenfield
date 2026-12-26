# FACTS-OF-DATES-1 — months, weeks and days between two dates in any worked-out field, and a condition on a link

Status: BUILDING (code written; gates running)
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
TESTS_AND_CONTROLS

## Gates
GATES

## Filed
- `test/helpers/expected-red.mjs` accepts no single entry, so a long manifest starts again from its first one.
