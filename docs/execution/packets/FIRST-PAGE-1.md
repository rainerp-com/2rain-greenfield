# FIRST-PAGE-1 — a first page for each role, and what is late

Status: BUILDING (design; the build follows without waiting)
CI tier: pending full
Branch `packet/FIRST-PAGE-1` from `packet/BATCH-270` b07ff7aaa. No migration, permission, grant, role, account, tax rule or AI exception is planned.

## Exists
- Cards on Today: `launcher.metrics` (`schemas.ts:2424`, `launcherMetrics` in `surface-launcher.ts:94`), one set of 8 for everybody, Today only (`surface-launcher.ts:75` canonical). A count or a sum is asked through the list's own query with the person's rights. Today's tiles are in the platform's package.
- REPORTS-HOME (unmerged, October) built Today and two report lists; Today came to main another way. Nothing in it is by role. MENU-VISIBILITY-1 (stopped, unmerged) hides lists from the menu for everybody; not needed here and not taken.
- "Due again" (SERVICE-DUE-1, `due-again-read.ts`): something recurring, worked out when somebody looks. Its page and rights are the pattern for Late; its rule (an interval since it was last done) is another one.
- When a stage began: the change documents, as `enteredAt` in `docgen-time.ts:206` reads them. The company's day: `business_calendar_read` (0073): zone and day boundary. **It has no working days and no closed days.** Working days exist only for a booked machine or person (`BookingResourcePlan`).
- Roles: `staffRoles` in the release, memberships in the live policy; `roleReads` (READ-SCOPE-1) hides fields and keeps a role to its own records.

## Smallest version
1. **`declareFirstPage`** (one role, up to 12 parts in the company's order; no parts takes it off). A part is: a card (records of a list or its saved view, or a sum that list declares), a list (its first five rows), a report, a button that makes a record, or Late. Chosen from what the design has; the words on the page are the live names of the parts, nothing is typed twice.
2. **`declareStepDeadline`** (one record type the company built, one stage): by a date field, or a number of days after the stage began. Days are calendar days, or working days: the company ticks the weekdays and may name a record type of its own that lists closed days (from, and to if it has one). No stage chosen twice; `remove` takes it off. Every stage can be chosen: none is held to be the last by its shape.
3. **Late**: `/?late`, by company: Late, oldest first, with the day it was due and how long; Due today apart; what cannot be told ("no date filled in") is said, never shown as on time. The Late card shows both figures and leads there.

## Who sees and does what
- The page is found by the roles a person holds in that company. Two pages: both are named at the top, one press changes, the browser remembers it. No page, or no open part on it: today's page. Today stays in the menu.
- Each part is asked with the person's own rights when the page opens: list, sum, report and button by the right of that list, report or action; without it the part is not there, not even its name. The page gives nobody a right.
- Late asks the right to the whole list of the type, and of the closed days it counts with. A role kept to its own records gets only those, in the SQL. A date hidden from the role leaves that rule out. What is left out is not told on the card; the Late page says that something is not shown.

## Every door
Customize form and the assistant (one schema), the approver's text, compile (refuses a part or a stage that is gone, in words), an older runtime (a new surface reader), platform update (replayed), the real sign-in (both kinds in the list that waits for a review of its own, so closed). No job, no message, nothing stored about lateness.

## Amounts (2 working days, Monday to Friday; December 2026)
| Began | Closed | Due | Reads |
|---|---|---|---|
| Mon 7 | none | Wed 9 | Wed: due today; Thu 10: 1 day late |
| Mon 7 | Tue 8 | Thu 10 | Thu: due today; Fri 11: 1 day late |
| Thu 10 | none | Mon 14 | Sat 12: not late; Tue 15: 1 day late |
| Sat 5 | none | Tue 8 | the first working day after it is day 1 |
How long is counted in calendar days since the due day. A date typed by a person is that date, also on a closed day. Leaving a stage ends it; coming back begins it again.

## Undo
Take the page or the rule off, or roll the release back: records are never touched. Correcting the date, the closed days or the stage corrects the answer at once.

## Stays out
Lines of a record, hours, reminders, one calendar for bookings and Late together, free text and charts on the page, a page for one person.
