# DOOR-2, slice 3: how many a day, the stop, what an app did, the word on a draft

Status: CODE FINAL DOOR-2 AGAIN (S3-1 of `claude/review-DOOR-2-code` cured, and 1,000 a day to start with; section 6). Branch `packet/DOOR-1`, on slice 2. Migration `0404_program_door.sql`. Critical: rights.
CI tier: pull request

## For the owner: every new right of this slice
Nothing is open, as in slice 2. No new login and no new right for the part that answers.

| New or changed | Who may run it | In plain words |
|---|---|---|
| `program_app_role_put`: one more answer | the pages, for the owner alone | "How many changes a day may it make by itself?" A new app starts with 1,000, which you can change or empty. **Empty means no limit: up to about 170,000 changes a day from one key** (120 calls a minute); the page of your yes says "No limit". More than you signed waits for your passkey; fewer holds at once. |
| `program_did_read` | the reading half of the pages | What each app did by itself, also after it ended: the newest first, as many days back as the list asks, 90 at most. It answers the owner alone. |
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
The last 7 days; Customize says another number, up to 90. Of more than 50,000 changes the newest are there, and the page, a file, a card and the assistant say that the older ones are not shown. One row for each change: when, which app, what it did, the record, what it wrote. Undo stands beside each row and over ticked ones, at most 50 at a time. It is the person who undoes, through the ordinary actions of the type and with their own right, so it stands in the history as theirs: a new record is put away (and can be restored), a change gets the values back from before. **What somebody worked on since is left as it is, and that is said.**

## 4. The word on a draft
"Made by the app Yard Planner. Nobody has checked it." It stands on the page of the record, and among the words before the yes to a move, in every place that asks for one (its own page, the board, ticked rows, an approval, the assistant). It goes when anybody else changes the record or moves it on. Where an app wrote last in a record of a person: "Last changed by the app Yard Planner. Nobody has checked that."

## 5. Tried (`program-app-told.test.ts`, 4 steps, by real go-lives, HTTP and the pages)
The number: reached, one more, sent again, fewer, more, none. The list and Undo of a change, of a new record, and of one that a person worked on. The word before a move, and gone after a person's change. The burst at exactly five times and one above, the count on the first page, Pause, and the next call refused.
**Not tried:** Undo over many ticked rows with real apps (the same half as for one row).

## Gates, with counts (Node 22.22.2, PostgreSQL 16 in the sandbox)
- On PostgreSQL: `program-app-told` 4 steps (new), `program-app-do` 13, `program-door` 24, `program-app-acts` 4, `program-app-rights` 8, `program-app-fields` 8, `program-apps` 11, `role-choices-role` 1: all pass.
- Units: `step-buttons` 80, `company-rule` 18, `source-lists` 13, `find-and-notice` 14, `ticked-button-customize` 12, `expected-red-live-target` 13: pass.
- **Five controls, each red and restored:** past the number; more a day holds at once; Undo over a person's work; a draft that says nothing; a burst that is silent.
- **Found by a pin:** a ready list with a button over ticked rows got new IDs at every look, so the same offer was never the same. The button has fixed IDs now, like the one beside a row.
- Types, eslint, prettier, `regen-shared --check`, `check-expected-red`: green. The full run is GitHub's.

## 6. The cure of the second read
- **S3-1.** The source `did` uses the block `reaches` on "When". The period goes to `program_did_read`, which cuts by its own index before it reads a history, and gives at most 50,001 rows. **The list block got wider for everybody:** an engine may give the newest rows of more than its limit (`onlyNewest`), and then the list says so beside the rows; before, it could only refuse.
- **Found while trying it with 60,000 changes:** the list took 8 s, because the names of all fields were looked up anew for each row. Now once: 0.6 s for 50,000 rows, 0.14 s of it in the database (4 cores).
- **1,000 a day** stands in the form of an app that nobody signed for yet, and in `program_app_role_put` where no number is named. Whoever empties it finds it empty afterwards.
- **What to know:** of a day with more than 50,000 changes of all apps, the older ones are not on the list; each stands on the page of its record, with its history, and can be put away there. Not touched: shoulds 2 to 6 of the read.
- **Run on the files with slice 4 merged in:** `program-app-told` 5 steps (new: 60,000 changes; the list opens, says what it leaves out, and Undo works on a row of it and on one it no longer shows), `program-app-do` 13, `program-app-ask` 14, `program-app-acts` 4, `program-apps` 10 (with the 1,000 in the form, and empty once emptied). Units: `app-alone`, `company-rule`, `program-door`. Before that merge, and not again: `step-buttons` 80, `step-catalog`, `source-lists`, `engine-sources`, `ticked-button-customize`, `general-blocks`, `expected-red-live-target`. Types, eslint, prettier, `regen-shared --check`: green; the schema snapshot is written anew.
- **Controls:** `door-2-an-app-ticks-the-box` and `door-2-a-new-record-was-something`: red and restored. `door-2-the-list-shuts`: its step turned red, but the runner did not accept it, because the 60,000 rows stayed behind and a later step (the burst) failed too. The test now takes them away however the step goes (14fde7141a).
- **Run since:** that control, red and restored (30 December, on f2427d5b1d).

## 7. After the read of bccdf71e3a
- **A colleague's line.** The read says "adding a line is not checking", so "Nobody has checked it" stays on the draft. What the first read asked for is kept as well: a part of the draft is the colleague's now, so Undo leaves it and says that somebody worked on it. d679ffb9f0 took the word away too; that half is not taken over. `program_unchecked` gives both answers (`untouched` is new).
- **The owner's yes** says: "What it writes in a draft can decide who has to approve it later, where a field of the draft decides that."
- **An index** finds an act by its line in the trail (`connection_acts_told`).
