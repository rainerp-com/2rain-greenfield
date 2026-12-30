# OUTSIDE-1-A1 — "Asked only when ...", on any step of any record

Status: BUILT
CI tier: pull request
Branch `packet/OUTSIDE-1-A1` from main f8fca1f721. Design: `OUTSIDE-1-SITE.md`, sections 9, 16 (row A1) and 17. Critical: signing and money, for a thing an action asks can now be left out.

## FOR THE OWNER
- **New rights, logins, tables and settings: none. New functions in the database: none.** One function that is there, `staff_member_closed_part`, gets one line more, so that the database keeps this closed too (migration 0420, number provisional; the design said "no migration", but the list of what is closed stands in the database as well). It gives nobody anything, and the picture of the database differs in that one text alone.
- **What it does:** whatever an action asks before it goes on (a photo, a signature, a reason, a linked record, a paid bill) can be asked only of some records: "a note only when the total is over 1,000", "the customer only when a machine on a line is worth more than 50,000". Up to twelve things stand on one action, before it was four.
- **What stays closed:** all of it, in the real sign-in, by the word `askedWhen` under `guardMove`, in the worker (`STAFF_PARTS_CLOSED`) and in the database, also where rules on an action are open. No name opens it; that waits for a review of its own. A set of a ready form and a check of a save cannot hold it at all.

**RULE ZERO.** Which blocks make this, and can a company build the same in Customize without us? The rule on an action (`guardMove`), widened by one member; yes, on every record type with actions, by the form or by the assistant. No new kind of change, page or button. Nothing names a type; the tests stand on Zibbet (stages and lines), Quillon (no lines), Plonk and Gadget.

## One reader for both
- **Reused:** the one language of conditions (`condition.ts`), its evaluator, words, refusals and form rows; and of APPROVAL-STEPS-1 the list of what a record can be asked by and the reader from the database. Both moved out of the approval into `record-known.ts` and `record-known-read.ts`; the steps of an approval and "asked only when" call the same functions (`offeredValues`, `knownTruth`, `readKnown`). There is no second reader. Approvals keep their shape, bytes and answers.
- **New in the language:** `someLine`, "on at least one line of ... this holds", all of it on that same line. Only a rule on an action takes it; a list, a report and an approval refuse it at the schema.
- **It can go by** the record's own fields, its links, the fields and stage of the record a link names, its totals, each line (also an amount in the currency its record names), and the record a line names. Never by the record's own stage: refused in words.
- **Where it stands:** `askedWhen` beside a condition of the action, or on the guard rule (signature, file, "when, then", linked stage). A design without it keeps every byte. Reader rung 309 (provisional).

## Rules
- **What cannot be told is asked:** an empty value, another currency, a linked record that is archived. Only what plainly does not hold leaves the thing out.
- **It is judged after the action wrote its own values**, under the record's lock, and once more when the steps of the action are done, if it was left out before. What a guard rule refuses is kept until then.
- The same rule said again with another condition only changes of which records it is asked; `null` asks it of every record again. The approver reads what it was and what it is.
- Not together with "stays so afterwards" or "at every save": those hold for every record, and are refused in words.
- A bill that must be paid is asked the same way when the thing goes out. A credit limit is asked so at the action; work that is agreed already is held to the limit at every later change, whatever the condition says.
- Who lets a record through does it with a reason, whatever the condition says.
- **A condition that is never so switches a rule off unseen** (section 17): the draft and the review say "Of the last 100 ... it would be asked of 12", counted by the same reader, and warn at 0. Somebody signed in is not told the count, for it could tell a figure they may not read.

## Proof
- `test/unit/asked-when.test.ts` (12), one more in `bills-paid-customize`; `test/postgres/asked-when.test.ts` (10 cases); `asked-when-clicks.test.ts`: said by clicking in Chromium, approved, put live, two presses.
- Controls, all run red and restored: `aw-asked-of-everybody`, `aw-asked-of-nobody`, `aw-any-line` (the three of the row), `aw-unknown-asks`, `aw-guard-kept`, `aw-own-steps`, `aw-line-taken-off`, `aw-closed`.
- Five older controls whose text moved name it where it stands now, run red and restored: `be-guard-only-on-the-page`, `facts-old-bytes`, `facts-condition-lost-in-the-release`, `x3-guard-skipped-on-move`, `x30-adr-locked-source`. Those that broke the list of closed parts in 0415 break it in 0420 now; they were not run again, the text is the same.
- `test/postgres/asked-when-paid.test.ts`: a bill that is asked only for some, at the action and at the hand-over.
- **Green in the sandbox:** both type projects, the build with its declarations, lint and prettier of the changed files, `regen-shared --check`, all control texts, language coverage; some 150 unit, compiler and integration files that touch rules on actions, conditions, approvals, the assistant or the closed parts (the whole suites are left to the full run); 31 PostgreSQL files, among them migrations, grants, trust-substrate, all of the approvals in steps, guards, bookings, bills, credit and ticked rows; architecture whole. Red here and not by this: `tenant-completeness`, `repository-hygiene`, `dependency-boundaries` (the same on the base) and `test-lock-observability` want a real Docker, `ci-checkout` and `check-records` the whole history. Two files of long designs passed their limit of 90 seconds beside others and are green alone, no slower than on the base.
- **Found on the way and cured:** a rule of a live design was not recognised when of which records was said anew, for its parts stand in another order there (found by the time measurement, now in the unit test).
- **Time, before and after:** the page of Customize for this company 250 and 276 ms, 492 and 497 KB; a press with two such rules 32 ms with 3 lines and 30 ms with 30, without the conditions 31 and 35 ms.

## Limits
- A signature that is asked only of some goes the way of the file, which is tried on PostgreSQL; no test of its own signs a paper.
- The refusal says what is missing, not why it is asked of this record. That is A2, "What this step still needs".
- A rule that waits for records that link here still counts as proof that those belong to the record, also where it is asked only of some; what a stage of billing rests on does not count it any more.
- The steps of an approval do not go by a single line yet; they go by totals of lines, as before.
- An amount of a linked record in a currency of its own is offered here, not in approvals.
- The search for designs in which two actions wait for each other takes such a rule as always asked: stricter, and safe.

## Test it yourself
In Customize as the demo manager, "Rule on an action", choose "Asked of: only some records", say a condition on the next page, read the count, approve, and press the action on two records.
