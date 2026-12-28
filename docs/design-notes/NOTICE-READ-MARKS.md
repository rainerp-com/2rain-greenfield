# Marking a notice as read: the one thing that waits for the owner

FIND-AND-NOTICE-1 built the notices without it. "Marked read" has to be kept somewhere for each person, and the serving login can write in no place that belongs to a person's notices. That takes two new database functions which that login may run. The lane's brief says: a new grant is the owner's decision.

**What would be granted:** `EXECUTE` on two functions to `north_star_runtime`. No table right, no role, no permission of a person, nothing for the worker.

| Function | It can only |
|---|---|
| `platform.notice_marks(company)` | read the marks of the person who is signed in, in one company |
| `platform.notice_mark(company, view, record, change)` | write one mark of the person who is signed in |

**Where:** `platform.personal_inbox` (0066, 0144), as a third channel `view/v1`; it has row security and no grant to anybody. A row says: this person, this view, this record, the number of the last change that the view went by, read when. No text and no value of the record.

**What it does on the page:** a column "New" (yes or no), a view "New" that the count on every page goes by, and an act "Mark as read" beside a row and over ticked rows (one entry of `step-catalog.ts`, so any button can have it). A record is new again when something the view goes by changes: it comes to the stage a second time, or its day is moved. The number of that change is already read today for "Last changed" (`notice-read.ts`, `lastChanged`).

**Until then** the number on every page is what the person is told about now. A record leaves by itself when it is dealt with.
