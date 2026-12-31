# CALENDAR-SET-1: a business sets its time zone and the start of its day

Status: BUILDING
CI tier: pull request
Branch `packet/CALENDAR-SET-1` from `packet/BATCH-296` a9c5e3fc58. Critical: dates of money and stock, rights, one migration.

**What was missing.** 0073 keeps the calendar in versions, each from a day on; only the program that sets up a database could write the first one, and it wrote one fixed city for everybody. Bookings, days off, reports and typed times read a frozen copy of that first version, so a second one was refused.

**RULE ZERO.** No page and no list of ours: one act of the catalogue (`setCalendar`), which a company puts behind a button of its own on the page of its company, as "Add an AI limit". It knows no page, trade or record type.

**What is new.** The button's entry and its engine half (`calendar-action.ts`); migration 0447 (provisional).
**What is not built.** A calendar for one company alone (stock and bookings go by that of the business); first weekday; first month of the year; the zone of a price rule, which is the rule's own.
