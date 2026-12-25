# FIRST-PAGE-1 — a first page for each role, and what is late

Status: BUILDING (code final, round 3; the last gates and controls are running)
CI tier: pending full
Branch `packet/FIRST-PAGE-1` from `packet/BATCH-270` b07ff7aaa. Critical by content: rights. No migration, permission, grant, role, account, tax rule, dependency or AI exception. Surface readers 227 and 228 and shards 488, 489 and 490 are provisional: the join of batch 271 gives 232, 233 and 500 to 502 (review, round 2).

## What a company gets
1. **A first page for a role** (`declareFirstPage`; Customize, "The first page of a role"): up to twelve parts in the company's own order. A part is a number of records or a sum of a list or a saved view, the first five rows of a list, a report, a button that makes a record, or Late. The owner's own role has one too. The names on the page are those of the lists and reports. A list that is one only through its first view (Counter sales, Expected receipts, Buying worklist) is offered by its views alone; for any other list the number is all its records.
2. **When a stage is late** (`declareStepDeadline`; "When a stage is late"): one stage of a record type the company built must be done by a date of the record, or so many days after the stage began: calendar days, or working days with the weekdays ticked and, if named, a record type of the company that lists its closed days.
3. **Late** (`/?late`, in the account menu, and as a part of a page): the oldest first with the day it was due and how long; due today apart; what cannot be told is said with the reason.

## How it works
- Cards and lists go through the code Today uses (`launcherMetrics`, `launcherTiles`), so a figure is asked with the person's own right, company and records. Late is read as "Due again" is: when somebody looks, in one read-only snapshot. No job, no message, nothing stored about lateness.
- The page is found by the roles held in that company. Two pages: both are named at the top; the last one chosen opens until the program restarts, and one without a part to show gives way to the other. The company is the one chosen last, else the main one.
- A stage began with the latest change that brought the record into it. A record no change moved began when it was made, but only in the stage the design names for a new record; in another one it reads "not known".
- **The calendar has no holidays** (0073), so the closed days are records of the company's own type and the weekdays stand in the rule: an office and a round can count differently.

## Claims
1. A part the person may not see is not there, not even by its name; a page without a part left opens Today. The page gives nobody a right.
2. A role kept to its own records gets only those in Late, in the SQL. A date hidden from the role, or closed days it may not open, leave that rule out; the page and its card say that not all is shown, not what. A name hidden from the role is not told by Late either.
3. Whoever holds no role with a page opens Today as before. A design without the two choices compiles to the same bytes (customer B's release pins are unmoved).
4. A list, view, date, stage or role that a page or a rule still needs cannot be taken away; the sentence says what to do first.
5. Both kinds are closed in the real sign-in (the list that waits for a review of its own); an older program refuses such a release.
6. A part that could not be read is said, without its name, and takes nothing with it. Whoever has no company to open is told that.
7. RULE J: any stage can have a day; none is held to be the last by its shape.

## Amounts (2 working days, Monday to Friday; December 2026), all run on PostgreSQL
| Began | Closed | Due | Reads |
|---|---|---|---|
| Mon 7 | none | Wed 9 | Wed: due today; Thu 10: 1 day late |
| Mon 7 | Tue 8 | Thu 10 | Thu: due today; Fri 11: 1 day late |
| Thu 10 | none | Mon 14 | Sat 12: not late; Tue 15: 1 day late |
| Sat 5 | none | Tue 8 | Sat 12: 4 days late |

How long is counted in calendar days. A date a person typed is that date, also on a closed day.
**The bound:** one read looks at 20,000 records over all stages together and takes at most 5 seconds, the questions about rights as well; past either it says that there is too much, never a part as the whole. 200 rows of each part are shown and the rest is counted. Measured: 10,000 open records 372 to 397 ms (up to 967 ms beside other work); twelve stages of 10,000 each are refused in words after 297 ms.

## Undo
Take the page or the rule off, or roll the release back: no record is touched. Correcting a date, a closed day or a stage corrects the answer at once.

## Company B (`company-rule-pins.json`)
Release, prompt and approver's text: the same bytes. Moved are three digests of what Customize can offer. Without the two new kinds the offers and the schemas give the old digests exactly; in the third text only the two names stand in the list of kinds. New for B in Customize: the choice of both kinds and the parts a page can be made of; round 2 took six of those parts away (number and list of the three narrowed lists) and added none.

## Controls (`test/evidence/FIRST-PAGE-1.expected-red.json`, 22)
Running on this code; five are red and restored so far, the rest were on round 2.

## Gates (cloud sandbox, Node 22.22.2, PostgreSQL 16, the machine's Chromium)
Typecheck, eslint, prettier, `regen-shared --check`, `expected-red validate` clean; `first-page` 9 of 10 (the tenth named a role wrongly, corrected); the full unit lists, `first-page-clicks` and `step-late` run again on this code.

## Decisions, one line each
- Closed days count only for whoever may open their list: with a part of them the day would be wrong.
- Late gives the page's connection back before it reads: waiting for a second one while holding the first could stop the program.
- The page is no surface of its own but the page at `/`; the address names the role, and a role not held is ignored.

## Limits and findings
- **Found in READ-SCOPE-1, not changed here:** a role kept to its own records loses a field as soon as any other role that sees all records hides it, also for somebody who does not hold that other role (`fieldsHiddenFromRoles`, runtime/role-reads.ts). It shows too little, never too much; here it would leave such a technician without Late.
- A stage entered by a writer that names no stage in its change (the draft step of a slip) reads "not known when it began". Sums exist only where a list declares them: a type the company built has none yet. Lines of a record have no day of their own. The choice between two pages is not kept over a restart.
- A sum of a field hidden from a role is refused in code, but no design can make one today (only a company's own field can be hidden, and none has a sum), so it has no control. That Counter sales counts only its own is shown by what is offered, and on PostgreSQL by the view "Urgent" of Jobs (1 of 2), not with sales orders.
- Where a type got its stages later, a record no action moved counts from the day it was made; the approver reads that. Older than this lane: saved views "before today" turn at midnight UTC; "Due again" picks its title without asking whether it is hidden from the role (a later piece).
- Not built: hours, reminders, one calendar for bookings and Late, free text and charts on the page, a page for one person.

## Test it yourself (ten minutes)
1. Customize, "When a stage is late": your job type, stage Open, 2 days, tick Monday to Friday, Draft change, Approve, Activate now.
2. "The first page of a role": Technician: Late, List: Jobs, Button: new jobs. Publish it the same way.
3. Open `/` as somebody with that role, on a phone too. Press Late.
4. Give the person a second role with a page: both names stand at the top. Take the right to jobs away: those parts are gone.
