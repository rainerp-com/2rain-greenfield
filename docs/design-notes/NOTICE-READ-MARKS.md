# Marking a notice as read: the one thing that waits for the owner

FIND-AND-NOTICE-1 built the notices without it, and lands without it. Nothing below is built. "Marked read" has to be kept somewhere for each person. That takes two new database functions, a change of one table, and the owner's yes: the lane's brief says that a new grant is the owner's decision.

**What the owner would say yes to:** the login that serves the pages may run two new functions which work with more rights than that login has. One reads and one writes "this person has seen this record in this view", for whoever is signed in. Nobody gets a new right to any record, and nobody sees another person's marks.

**What would be granted:** `EXECUTE` on two functions to `north_star_runtime`. No table right, no role, no permission of a person, nothing for the worker.

| Function | It can only |
|---|---|
| `platform.notice_marks(company)` | read the marks of the person who is signed in, in one company |
| `platform.notice_mark(company, view, record, changed)` | write one mark of the person who is signed in, in one company |

**What both check, each time, before anything else:**
- The tenant, the environment and the person are taken from the signed-in session, never from the caller.
- The person is an active member of the company that is named: `north_star_internal.inbox_member`, as for the two older channels (0066, 0144). Otherwise nothing is read or written.

**It is not a new kind of right.** The serving login can already mark a person's own entries of the two older channels as read (`platform.personal_inbox_mark`, `platform.schedule_inbox_mark`). This is the same for a third. The difference: there an entry stands before it is marked; here the mark is the entry.

**What it changes in the database:** one migration on `platform.personal_inbox`, which has row security and no grant to anybody.
- A third channel, `view/v1`. The check `personal_inbox_channel_shape` allows two channels only, and must be widened.
- New columns, empty for the older channels: the view, the type and ID of the record, and the time of the change that was read. One unique index: one row for a person, company, view and record.
- No text and no value of a record is kept.

**How many rows one person can write.** The view and the record come from the caller, so the function must limit them: the view must be one of the running release that tells (`tells`), a second mark of the same record changes its row and adds none, and one person has at most 5,000 marks in one company; past that a mark is refused and the notice stays new. Whether the person may read the record is not asked there: a mark tells nothing, and the list asks each time it is opened.

**What it does on the page:** a column "New" (yes or no), a view "New" that the count on every page goes by, and an act "Mark as read" beside a row and over ticked rows (one entry of `step-catalog.ts`, so any button can have it). A record is new again when something the view goes by changes: it comes to the stage a second time, or its day is moved. The mark keeps the TIME of that change, which is what "Last changed" reads today (`notice-read.ts`, `lastChanged`); there is no number of a change. The count would then read that time for each notice, so its cost must be measured again.

**Until then** the number on every page is what the person is told about now. A record leaves by itself when it is dealt with.
