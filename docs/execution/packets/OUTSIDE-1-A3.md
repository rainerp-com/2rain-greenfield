# OUTSIDE-1-A3 — "Needs a valid paper": at least one record of a type names it, in time

Status: BUILT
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
- **A2, silent if forgotten:** `restsOfWhen` (`step-needs.ts`) reads `known` and `lines` of a condition alone. It has to add the reads of `when.namers` (`linkedHasReads` of each) and their fields and links; else the page tells a person who may not read permits whether there is a valid one, by a line that stands there or not. One test with "has none" and such a reader.
- **A4, A7:** meet in one line of each shared list. Reader number 310 and migration 0421 are taken by A2, A4 and A6 too: renumber. The migration changes both functions in place, in the form of A6, so nothing has to be written again; `last-function-text.ts` is A6's, to the letter.

## Proof
- `test/postgres/linked-has.test.ts` (17 cases): the five of the row, each red for its own reason: another customer's, another company's of the same customer, a day before (and the very day, and none), taken back while the action runs, without a link one that names another record. Beside them archived, withdrawn, the record itself, a moment at 22:30 that is the next day by UTC, a warning, has and has none, a reader without the right, both locks of the database, the count for whoever writes it.
- `linked-has-clicks.test.ts`: both rules said by clicking in Chromium, approved, put live, pressed on three records. `booking-edges-exchange-return.test.ts`, one case more: after an exchange the certificate of the first machine is not enough. `test/unit/linked-has.test.ts` (11): offers, compiled shape, refusals, words, forms, assistant, closed.
- Controls, all run red and restored: `lh-other-customer`, `lh-other-record`, `lh-other-company`, `lh-a-day-short`, `lh-taken-back`, `lh-left-out-is-held`, `lh-unknown-is-asked`, `lh-told`, `lh-now-the-other-one`, `lh-closed`, `lh-closed-in-a-set`, `lh-row-in-the-database`, `lh-set-in-the-database`. All 9,043 control texts name live text.
- **Green in the sandbox:** both type projects, the build with its declarations, eslint and prettier of the changed files, new document names, `regen-shared --check`, language coverage, all control texts; 73 unit files that touch rules on actions, conditions, the assistant, stored designs and closed parts, and `test/compiler`; 30 PostgreSQL files, among them all of A1, facts, guards, bookings after an exchange, bills, credit, signing, approvals in steps, ticked rows, migrations, both kinds of grants and trust-substrate; `test/architecture` whole. Not run: the other unit files, integration, the agent's: those are the full run's. Red here and not by this: what wants a real Docker (seven tests of `dependency-boundaries`, one of `repository-hygiene`, one of `tenant-completeness`), a user who is not root (two of `test-lock-observability`), the whole history (two of `ci-checkout`, `check-records`), the pinned Node and an idle machine (three of `test/compiler`, red on the base too).
- Two lists of the architecture checks learned the piece: `linked-has-forms.ts` stands beside the other forms of Customize that may write markup (`surface-runtime-seam.ts`), and the two controls on the migration are pinned as looked at by hand.
- **Time, before and after:** the page of Customize for this company 300 and 334 ms, 504 and 509 KB; a press 39 ms with nothing asked, 45 ms where one of 40 permits is needed, 51 ms where a note is asked only when there is none.

## Limits
- After doubles are merged, a finished record that still names the old one does not count, also for "asked only when there is one"; the approver reads it. `noOther` has the same gap (review, should 2).
- The search for designs in which two actions wait for each other for good does not know this kind: "send needs an accepted permit" beside "accept a permit needs a sent hire" is not refused in Customize; both presses then say what is missing.
- A paper is known by its record type, link, stage and date, not by a field of it ("kind is Insurance"): use a type or a link of its own.
- Not asked: a date held against today, a record whose LINE names it, the machine on a line of this record.
- The form for "asked only when" has two rows for it; more are said by the assistant.
- No test has a workflow, the clock or many records press such an action; they go through the same place as a person's press.

## Filed
- Found on the way, older than this piece: "asked only when" offers a moment ("Back at") in its rows, and a design that uses it there is refused (`CANON_DATE_TIME_CONSUMER_UNSUPPORTED`, `date-time-field.ts`). Refused, never wrong; that is A1's.

## Test it yourself
In Customize as the demo manager, "Rule on an action", "an action on … needs a record that names it": choose the record, tick a stage, choose both dates, approve, and press the action on a record with a good paper and on one whose paper ends a day too early.
