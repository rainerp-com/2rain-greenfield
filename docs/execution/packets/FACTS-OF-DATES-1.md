# FACTS-OF-DATES-1 — months, weeks and days between two dates in any worked-out field, and a condition on a link

Status: BUILDING
CI tier: pending full
Lane 2026-12-26, `packet/FACTS-OF-DATES-1` from `packet/BATCH-276` f40dd0efc. Batch 279. No new role, permission, account, tax rule or dependency. No question for the owner so far. Migration 0348 and the reader rungs are provisional.

## What exists and is reused
- One language for worked-out fields (`DerivedTerm`): days, hours, minutes, weekdays between two dates of the same record; numbers of the header or of a linked record. No months or weeks, no date of another record.
- The price block counts a day from the first charged moment and a month by the calendar from that day, the 31st held to a shorter month (`BillingCalendar.day`, `monthDay`). It stays the one meaning.
- Totals that read an engine when the record is read (`source: timeEntries`): own right, own company, "Hidden" and never 0. The hours of a booking come the same way.
- One condition language (`ValidationPredicate`) with one evaluator, used by a save check and by a rule before a stage. It has "is filled in" for fields only, and does not read a choice.
- A button that makes a record is offered by stages only. A company rule reads fields only.

## New
1. `calendarCount` (`months`, `weeks` or `days`; `from`, `to`): whole months by the calendar, then whole weeks of what is left, then the days left; a started day counts, as in the price block. One function, moved to `canonical-model`, asked by the price block and by the fields. Two dates, or two dates with a time in one company calendar; an end before its start leaves the field empty. Each end is of the record, its header or a linked record.
2. A total `source: booking` (role, `months | weeks | days`): from the first hand-over to the last return as they stand now, in the company's time. Read when the record is read, so a correction shows at once and nothing stored on a bill moves. Still out, or not one unbroken time: empty. No right to the bookings: "Hidden".
3. `linkFilled` in the condition language, and there also: a choice of the record against its options; the stage or a yes/no of a linked record on the left of a save check.
4. "When ..., then ..." in owner's words, one builder for four places: a save check (also "this field is required when"), a rule before a stage, a gate of a button that makes a record, an input of a company rule.

## A link this person may not read
"Filled in" and "empty" read only the record's own link, never the linked record: they answer for everybody and the sentence names nothing. Stage and yes/no read the linked record: without the right they refuse in the owner's sentence, the same whether the link is empty, or leads to any record (as X3 A5 today).

## Doors and functions that change
- Dates: `civil-calendar.ts`, `billing/calendar.ts`, `line-totals*.ts`, `derived-calculation.ts`, `derived-value.ts` (draft, apply), `formula-text.ts`, `render.ts`, the drafter; `resolveAggregatePlan` and the read beside `resolveTimeTotals`; the release check's examples; new `platform.booking_moments_for_records` (0348, runtime only).
- Links: `formula-validation*.ts` (model, compiler, runtime), `loadFormulaPaths`, `validationBindingsFor`, `linkSetBindings`; `validation-draft.ts`, `guard-move.ts`, `document-generation*.ts` and its executor, `logic-block*.ts`, `company-rule-press.ts`; Customize forms, approver's text, assistant.
- Sign-in: every new part closed (`staff-review-kinds.ts`, `staff_member_closed_part` from its last text in 0347).

## Where RENT-STOPS-1 meets this
Its "stopped" and "collected" change where a hire's time ends. Here the end is read in one place, `booking_moments_for_records`; the join changes that function and nothing else.
