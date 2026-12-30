# DOOR-2, slice 3: how many a day, the stop, what an app did, the word on a draft

Status: CODE FINAL AGAIN, with the cures of the read (section 6). Branch `packet/DOOR-1`, on slice 2. Migration `0404_program_door.sql`. Critical: rights.
CI tier: pull request

## For the owner: every new right of this slice
Nothing is open, as in slice 2. No new login and no new right for the part that answers.

| New or changed | Who may run it | In plain words |
|---|---|---|
| `program_app_role_put`: one more answer | the pages, for the owner alone | "How many changes a day may it make by itself?" It starts with 1,000. **Empty means no limit: that is up to about 170,000 changes a day from one key**, and the page of your yes says so. More than you signed waits for your passkey; fewer holds at once. |
| `program_did_read` | the reading half of the pages | What each app did by itself, 90 days back at most, also after it ended: the newest 50,000 of the days you ask for. It answers the owner alone. |
| `program_did_count` | the same | How many that are, so that the list can say how many it leaves out. The owner alone. |
| `program_unusual_read` | the same | Apps that do far more today than usual. For the owner and whoever manages connections. |
| `program_unchecked` | the same | The name of the app that made a record or wrote in it last, for the word on its page. |
| table `connection_act_days` | nobody directly | How many changes each app made on each day. |

## RULE ZERO: which blocks make this, and can a company build the same without us?
Two more engine sources, listed by ordinary lists, and two more acts of the step catalog. A company makes, moves and leaves out all of it in Customize. **One block got wider for everybody:** the count that stands on every page used to look at the first list that calls; now each source that calls has its own, and a further one shows only while it has something to say.

## 1. How many a day
- Asked where the owner chooses the role, and told on the page of the passkey with what it was until now: "At most 40 a day", or "No limit: as many a day as it likes". It is part of what is signed.
- Counted in the day of the company, under a lock, so two calls at once never pass it together. An act that is refused, undone or sent again is not counted. Beyond it the app reads: "This app did as many changes today as the owner allows by itself." The list of refused calls counts it.

## 2. A burst, and the stop
- **Told on every page of the owner**, with the way to the list "Apps that do far more than usual": how many today, how many on an ordinary day, and **Pause** beside it. It stands there while an app made more than 50 changes today and more than five times as many as on its ordinary day (the middle one of the last four weeks). Both numbers are said on the list. A new app has no ordinary day yet, so for it 50 is enough.
- Nothing is stopped by itself: with no limit chosen, the app goes on until somebody pauses it.
- Pause, "Turn off" and "End its keys" stop doing as they stop reading. An act under way ends whole or not at all.

## 3. What apps did, with Undo
One row for each change: when, which app, what it did, the record, what it wrote. Undo stands beside each row and over ticked ones, at most 50 at a time. It is the person who undoes, through the ordinary actions of the type and with their own right, so it stands in the history as theirs: a new record is put away (and can be restored), a change gets the values back from before. **Left as it is, and that is said: a new record on which somebody worked since, and a change where somebody changed the same field since.** After a flood that is 50 at a time.

## 4. The word on a draft
"Made by the app Yard Planner. Nobody has checked it." It stands on the page of the record, and among the words before the yes to a move, in every place that asks for one (its own page, the board, ticked rows, an approval, the assistant). It goes when anybody else changes the record or moves it on. Where an app wrote last in a record of a person: "Last changed by the app Yard Planner. Nobody has checked that."

## 5. Tried (`program-app-told.test.ts`, 4 steps, by real go-lives, HTTP and the pages)
The number: reached, one more, sent again, fewer, more, none. The list and Undo of a change, of a new record, and of one that a person worked on. The word before a move, and gone after a person's change. The burst at exactly five times and one above, the count on the first page, Pause, and the next call refused.
**Not tried:** Undo over many ticked rows with real apps (the same half as for one row); a list with tens of thousands of changes.

## 6. The cures of the read (`claude/review-DOOR-2-code`)
- **S3-1.** The list goes back 7 days, and says another number up to 90 (the block `reaches`). The database cuts at the newest 50,000. Above the list stands: "The newest 50,000 changes stand here. 25 older ones of these days do not." It no longer refuses to open, and Undo works on its rows. Tried with 50,010 changes more.
- **The block got one line wider for everybody:** a source may say in one sentence which rows it leaves out, and its list says it above them.
- **The number a day starts with 1,000**, as ruled. The owner types another one or empties it.
- **A colleague's line counts as work on the record**: the word goes, and Undo leaves the record. Asked as the writer asks it, with one function for both.
- **Undo of a change** goes by the very act that the app used, and by another of the type only when that one is gone. Not tried on a type with two.
- **Found beside it:** what an app did was looked up without an index each time a record was opened. It has two now.

## Gates, with counts (Node 22.22.2, PostgreSQL 16 in the sandbox)
- On PostgreSQL: `program-app-told` 4 steps (new), `program-app-do` 13, `program-door` 24, `program-app-acts` 4, `program-app-rights` 8, `program-app-fields` 8, `program-apps` 11, `role-choices-role` 1: all pass.
- Units: `step-buttons` 80, `company-rule` 18, `source-lists` 13, `find-and-notice` 14, `ticked-button-customize` 12, `expected-red-live-target` 13: pass.
- **Five controls, each red and restored:** past the number; more a day holds at once; Undo over a person's work; a draft that says nothing; a burst that is silent.
- **Found by a pin:** a ready list with a button over ticked rows got new IDs at every look, so the same offer was never the same. The button has fixed IDs now, like the one beside a row.
- Types, eslint, prettier, `regen-shared --check`, `check-expected-red`: green. The full run is GitHub's.
