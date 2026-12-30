# OUTSIDE-1-A1 — "Asked only when ...", on any step of any record

Status: BUILT
CI tier: pull request
Branch `packet/OUTSIDE-1-A1` from main f8fca1f721. Design: `OUTSIDE-1-SITE.md`, sections 9, 16 (row A1) and 17. Critical: signing and money, for a thing an action asks can now be left out.

## FOR THE OWNER
- **New rights, logins, tables and settings: none. New functions in the database: none.** Two functions that are there, `staff_member_closed_part` and `staff_part_waits`, get one line more each, so that the database keeps this closed too, alone and inside a set (migration 0420, number provisional; the design said "no migration", but the lists of what is closed stand in the database as well). They give nobody anything, and the picture of the database differs in those two texts alone.
- **What it does:** whatever an action asks before it goes on (a photo, a signature, a reason, a linked record, a paid bill) can be asked only of some records: "a note only when the total is over 1,000", "the customer only when a machine on a line is worth more than 50,000". Up to twelve things stand on one action, before it was four.
- **What stays closed:** all of it, in the real sign-in, by the word `askedWhen` under `guardMove`, in the worker (`STAFF_PARTS_CLOSED`) and in the database, also where rules on an action are open. No name opens it; that waits for a review of its own. A set of a ready form cannot hold it: its reader refuses it, and so do both locks, the worker's (`onNoForm`) and the database's (`staff_part_waits`). A check of a save cannot hold it at all.

**RULE ZERO.** Which blocks make this, and can a company build the same in Customize without us? The rule on an action (`guardMove`), widened by one member; yes, on every record type with actions, by the form or by the assistant. No new kind of change, page or button. Nothing names a type; the tests stand on Zibbet (stages and lines), Quillon (no lines), Plonk and Gadget.

## One reader for both
- **Reused:** the one language of conditions (`condition.ts`), its evaluator, words, refusals and form rows; and of APPROVAL-STEPS-1 the list of what a record can be asked by and the reader from the database. Both moved out of the approval into `record-known.ts` and `record-known-read.ts`; the steps of an approval and "asked only when" call the same functions (`offeredValues`, `knownTruth`, `readKnown`). There is no second reader. Approvals keep their shape, bytes and answers.
- **New in the language:** `someLine`, "on at least one line of ... this holds", all of it on that same line. Only a rule on an action takes it; a list, a report and an approval refuse it at the schema.
- **It can go by** the record's own fields, its links, the fields and stage of the record a link names, its totals, each line (also an amount in the currency its record names), and the record a line names. Never by the record's own stage: refused in words.
- **Where it stands:** `askedWhen` beside a condition of the action, or on the guard rule (signature, file, "when, then", linked stage). A design without it keeps every byte. Reader rung 309 (provisional).

## A rule of some takes nothing from the others (the read at 1674b1d40a, three musts)
- **Running clocks:** "nobody is clocked in", asked only of some, no longer sends our own check away for the rest (`record-finish.ts`).
- **"Nothing has it", asked only of some,** stands beside the older "not booked", which goes on being asked of every record, whether the new one refuses or warns. Of every record it takes the older one's place, as before.
- **Closed inside a set too:** see above.
- **Looked at, each place where a rule being there changes what another one or a check of ours does:** `record-finish.ts` (cured); `record-hold.ts` `sendsWhereLaterIsBooked`, our own word on who waits for a thing, had the same fault (cured); `billed-stands.ts`, what stays behind a bill (cured, below). Right as they are: `credit-limit-kept.ts` (`asks`: the action's own condition decides whether the limit is asked there, which is what the owner said; every later change is held to it); `credit-limit-draft.ts` and `bills-paid-draft.ts` (an action that asks already is left alone, and a second time is refused); `going-out.ts` (asks by the same reader); `record-above.ts` (Limits); `record-wait-ring.ts`, the waiting pairs in `record-hold.ts` and `signed-terms.ts` (taken as always asked: stricter); `stock-beside-move.ts`, `previewMoveStop`, `previewUnpaid`, `warnsBeforeMove`, `namingReads` (they only choose what is said or read); `record-stays.ts`, `linked-record-facts.ts` (a rule that stays or looks at saves cannot be asked of some); `starter-parts.ts` (whether a ready part counts as there: it adds no check); `bills-paid.ts` and `credit-limit.ts` (a warning, which alone lets one through, cannot be asked of some); `kept-records.ts` (which links may end when a record is archived: an archived one cannot be told, so it is asked); `given-text.ts`, `taken-titles.ts`, `tick-actions.ts` and the reader numbers in `move-condition.ts` (they go by the kind alone, and stop or say no less).

## Rules
- **What cannot be told is asked:** an empty value, another currency, a linked record that is archived. Only what plainly does not hold leaves the thing out.
- **It is judged after the action wrote its own values**, under the record's lock, and once more when the steps of the action are done, if it was left out before. What a guard rule refuses is kept until then.
- The same rule said again with another condition only changes of which records it is asked; `null` asks it of every record again. The approver reads what it was and what it is.
- Not together with "stays so afterwards" or "at every save": those hold for every record, and are refused in words.
- A bill that must be paid is asked the same way when the thing goes out. A credit limit is asked so at the action; work that is agreed already is held to the limit at every later change, whatever the condition says, and the rule's own sentence says so.
- What a stage was reached with stays behind its bill where the rule asks for it (`billed-stands.ts`), judged by the same reader on the record as it stands; what cannot be told counts as asked. Work of a record it is not asked of may be called off.
- Where an action into the same stage was added or taken off after the rule was made, of which records it is asked cannot be said there: refused in words.
- Who lets a record through does it with a reason, whatever the condition says.
- **A condition that is never so switches a rule off unseen** (section 17): the draft and the review say "Of the last 100 ... it would be asked of 12", counted by the same reader, and warn at 0. Somebody signed in is not told the count, for it could tell a figure they may not read.

## Proof
- After the read: `test/postgres/asked-when-kept.test.ts` (clocks at CAD 500 and 1,500; work behind a bill at 5,000, 500 and no amount), `asked-when-booked.test.ts` (pumps of 20,000 and 60,000), `asked-when-signed.test.ts` (a paper signed only above 1,000), and in `asked-when.test.ts` three records with one yes and both locks of the database. Controls, run red and restored: `aw-clock-of-the-others`, `aw-who-waits-of-the-others`, `aw-older-rule-stays`, `aw-behind-a-bill`, `aw-closed-in-a-set`, `aw-row-in-the-database`, `aw-set-in-the-database`; the eight older ones again, of which `aw-guard-kept` now also names "a file only of some", which it had left out, and the new test of many records. Beside them `sh-warning-replaces-refusal` (its text moved), `rc-closed-in-sign-in` and `su-closed-in-sign-in`.
- `test/unit/asked-when.test.ts` (13), one more in `bills-paid-customize`; `test/postgres/asked-when.test.ts` (10 cases); `asked-when-clicks.test.ts`: said by clicking in Chromium, approved, put live, two presses.
- Controls, all run red and restored: `aw-asked-of-everybody`, `aw-asked-of-nobody`, `aw-any-line` (the three of the row), `aw-unknown-asks`, `aw-guard-kept`, `aw-own-steps`, `aw-line-taken-off`, `aw-closed`.
- Five older controls whose text moved name it where it stands now, run red and restored: `be-guard-only-on-the-page`, `facts-old-bytes`, `facts-condition-lost-in-the-release`, `x3-guard-skipped-on-move`, `x30-adr-locked-source`. Those that broke the list of closed parts in 0415 break it in 0420 now; they were not run again, the text is the same.
- `test/postgres/asked-when-paid.test.ts`: a bill that is asked only for some, at the action and at the hand-over.
- **Green in the sandbox:** both type projects, the build with its declarations, lint and prettier of the changed files, `regen-shared --check`, all control texts, language coverage; some 150 unit, compiler and integration files that touch rules on actions, conditions, approvals, the assistant or the closed parts (the whole suites are left to the full run); 31 PostgreSQL files, among them migrations, grants, trust-substrate, all of the approvals in steps, guards, bookings, bills, credit and ticked rows; architecture whole. Red here and not by this: `tenant-completeness`, `repository-hygiene`, `dependency-boundaries` (the same on the base) and `test-lock-observability` want a real Docker, `ci-checkout` and `check-records` the whole history. Two files of long designs passed their limit of 90 seconds beside others and are green alone, no slower than on the base.
- **Run after the read, green in the sandbox:** both type projects, eslint, prettier, preflight, `regen-shared --check`, all control texts, language coverage; 57 unit files that touch the changed ones; 32 PostgreSQL files (the six of this piece, selling, clocks, billed work, going out, signing, the closed parts and sets, migrations, grants, trust-substrate). `test/architecture` whole, but for the same three that want a real Docker: the same tests are red on 1674b1d40a in `dependency-boundaries` and `repository-hygiene`; `test-lock-observability` ran out of its time.
- **Found on the way and cured:** a rule of a live design was not recognised when of which records was said anew, for its parts stand in another order there (found by the time measurement, now in the unit test).
- **Time, before and after:** the page of Customize for this company 250 and 276 ms, 492 and 497 KB; a press with two such rules 32 ms with 3 lines and 30 ms with 30, without the conditions 31 and 35 ms.

## Limits
- The hint on the page before the press does not know a value the action itself will write, so it may say less than the press, which judges rightly. That is A2's.
- No test has a workflow or the clock press an action with such a rule; they go through the same place as a person's press.
- The refusal says what is missing, not why it is asked of this record. That is A2, "What this step still needs".
- A rule that waits for records that link here still counts as proof that those belong to the record, also where it is asked only of some.
- The steps of an approval do not go by a single line yet; they go by totals of lines, as before.
- An amount of a linked record in a currency of its own is offered here, not in approvals.
- The search for designs in which two actions wait for each other takes such a rule as always asked: stricter, and safe.

## Test it yourself
In Customize as the demo manager, "Rule on an action", choose "Asked of: only some records", say a condition on the next page, read the count, approve, and press the action on two records.
