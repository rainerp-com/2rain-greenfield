# OUTSIDE-1-A3 — "Needs a valid paper": at least one record of a type names it, in time

Status: BUILDING
CI tier: pull request
Branch `packet/OUTSIDE-1-A3` from packet/OUTSIDE-1-A1 at eb97c080cb. Design: `OUTSIDE-1-SITE.md`, sections 9, 16 (row A3) and 17. Critical: rights and company separation, for an action goes on by what another record says.

## FOR THE OWNER
- **New rights, logins, tables and settings: none. New functions in the database: none.** Two functions that are there, `staff_member_closed_part` and `staff_part_waits`, get one line more each, so that the database keeps this closed too, alone and inside a set (migration 0421, number provisional; the design said "no migration", but those lists stand in the database as well). They give nobody anything, and the picture of the database differs in those two texts alone.
- **What it does:** an action can need at least one record of another type that names the customer, the machine or the person of this record, or this record itself: "Hand over only with an accepted permit of the customer that is valid until the return". And "asked only when" can go by the same: "a photo only when the customer has no valid permit".
- **What stays closed:** all of it, in the real sign-in, by the word `linkedHas` under `guardMove`, in the worker (`STAFF_PARTS_CLOSED`, `onNoForm`) and in the database, alone and in a set. No name opens it; that waits for a review of its own. Beside "asked only when" it is closed by `askedWhen` as well.

**RULE ZERO.** Which blocks make this, and can a company build the same in Customize without us? The rule on an action (`guardMove`), with one kind more; yes, on every record type of a company that has actions, by clicking or by the assistant. No new kind of change, page or button. Nothing names a type; the tests stand on Quimby, Vendle, Permit, Member and Lesson, the last one a course a person followed and no paper at all.

## Before code
- **Looked at first:** `linkedIn` asks the ONE record a link names for its stage; `linkedHereIn` asks EVERY record that links here. Neither can say "at least one", look behind a link, or compare a day, and an older design must keep their answers, so a kind of its own stands beside them.
- **Reused:** what links to a type (`linkedHereOf`, widened by one option: a type every company shares may be named too), the record's own links (`oneLinksOf`), its days (`listConditionValues`), the company's day of a moment (`companyDays`, `storedConditionColumn`), the unit after an exchange (`unitNow`), who may be told a name (`names.told`).
- **New, each in a file of its own:** `linked-has-schema.ts`, `linked-has.ts`, `linked-has-draft.ts`, `linked-has.ts` of the provider, `linked-has-forms.ts`. In each shared list one line.
- **Not built:** a question about a date of today, about a field of the paper, or about a line that names it (Limits). Lists of staff ask no facts today, so they do not ask this one either.

## Rules
- **One counts** when it names the very record the link leads to (after an exchange the one it leads to now), is of the same company as the record, is in one of the stages, is not archived and, where a date is asked, its date is on or after the date of this record; an empty one is no. A record never counts for itself. All of it is one statement.
- **Under the lock of the step:** the one that is found is held until the action is done, so nobody takes it back meanwhile. The action never waits for it: one that somebody is changing at this moment is passed over, and is it the only one, the person reads "Try again". The same holds for one because of which a thing is NOT asked.
- **"Has none" is the `not` of "has".** What cannot be told (no link, a linked record that is archived, an empty date on the record itself, the only one being changed) is asked, whichever way it is put.
- **The refusal** says what is missing, in the company's own words, the same to everybody. Which ones there are, and that one ends too early, is told only to a person who may read them, never the date itself.
- Without a link on the record the action is refused and says which one is empty.
- Not inside a question about one line, not in a list, report, approval or part of a page: the schema refuses it there.

## For the joiner
- **A2:** the one function its reader must call is `linkedHasFact` (`postgres-provider/src/linked-has.ts`), as the entry `linkedHas` of `RECORD_FACT_ANSWERS`. There `condition.otherwise === 'refuse'` becomes `holdsStill(asked)`; `NEED_KINDS` gets `linkedHas: {}` (only the company answers it); `rulesAsked` wants `releaseId` in `AskedOf` and gets no `holds` from a page. The type check asks for each of these but the first.
- **A4, A7:** meet in one line of each shared list. Reader number 310 and migration 0421 are taken by A2, A4 and A6 too: renumber. The migration changes both functions in place, in the form of A6, so nothing has to be written again; `last-function-text.ts` is A6's, to the letter.
