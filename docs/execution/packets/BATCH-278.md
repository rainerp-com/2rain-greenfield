# BATCH-278 — LINK-SET-LATER-S3 and LOST-SAYS-1 joined on top of batch 277

Status: BUILDING (both pieces joined; the quick checks are running)
CI tier: pending full
Branch `packet/BATCH-278` from `packet/BATCH-277` `f86d54c5e`, its later heads merged up to `0242b9823`. Integrator lane: no new feature. Critical: money, stock, bookings, permissions.

## Pieces
| Piece | Joined | Migration, reader | For the owner |
|---|---|---|---|
| LINK-SET-LATER-S3 | `c6d93a6bc`, BUILT (accepted at `cce70b7be`, the owed cure C2 in it) | 0353, operation 261 | The customer of a saved order, or another link, can be changed on its own page. The page first says what else changes, such as prices and lines, and refuses while something billed, paid, sent or shipped still stands on it. |
| LOST-SAYS-1 | `40f5ae2ff`, BUILT (all points accepted at `5ab1c7c55` but one; its cure `fb5778677` is read with this join) | 0354, none | A list of steps says what really happened: the true reason of a refusal, who was first and when, in the company's own day. A loss can always be taken back, and the page names beforehand what stays as it is. |

The join itself adds migration 0355 (`lock_records_allocations`): locks only, no table, no right for a person.

## The notes for LINK-SET-LATER-S3, answered
1. **Rights.** `contact_version_allowed` in 0353 is 0349's text, names of linked records included, plus the line for papers of a former customer. `batch-278-paper-later` holds both: a name without its right does not go out, before and after the change, and the old customer's paper is not opened.
2. **Lines.** `linesFollowing` stays, with every link that changed, each line once, and only lines of the record. 277's loop is gone; its control `b277-followed-customer` follows the text.
3. **Papers.** The three places where a paper prints a linked name are ruled `confirm`, asking `sent` and `signed`. An order with such a paper goes from 102.00 to 108.00 (same test; unit `link-later`).
4. **Readers.** 261, above 277's 260.
5. **Credit limit.** Nothing of 277 or of LOST-SAYS-1 stands between the figure read before the first write and the question at the end.
6. **Locks**, side by side with ADR-0094 point 9 and LOST-SAYS-1's table: keys and turns, charges, diaries, company and series, drafts, rows. Two places differed and are put in that order:
   - a button that makes a record held its source and then wanted the company; a list has them the other way round. It takes the company first now (`batch-278-list-makes`).
   - the issue of held money held the job and then wanted the customer's turn; a list has the turn first. It takes the turn first now. A change of the customer never waits for that turn (`lock-order`, `link-later-money`).

## The notes for LOST-SAYS-1, answered
1. **Locks.** Its side is kept: the diaries stand inside `lockStepKeys`, before the company; 277's loop after it is gone, and `keysOfTakeBack` is this piece's.
2. **Kinds.** Two machines of one kind were taken one after the other, each with the kind. Both kinds of list ask for all their things in one statement now, by key (0355, `lockDiaries`). `batch-278-list-diaries` runs it beside a real hand-over and a return, with two sessions.
3. **A link changed since.** The undo names the record that was moved then (`lost-says`, "BATCH-278: the visit that press called off …"). While a step goes by a link, that link cannot be changed at all (unit `link-later`).
4. **The make button** is in one order with lists, see above.
5. **Numbers.** 0354; the schema picture is made again on a `C.utf8` cluster, the overload with `released uuid` first.
6. **`storedSteps`:** its query text is unchanged by the join, and `g16-linked-reads-s2` holds it.
7. **For the join review:** `press-steps.ts`, `refuseOtherSteps` and `whatStays`. A move that is gone from the list no longer refuses the undo of a loss; the record is named from what the press stored. Gone hand-overs and gone steps with a receipt still refuse.

**Found beside the notes:** LINK-SET-LATER-S3 had given its new part the ID of an older one (`link.later`), so its pairs were never tried; it is `link.changes` now, and it goes together with every other part in both orders. The printed list of what to fetch (277) and the choice of its records now tell their times in the company's zone too, as LOST-SAYS-1's other pages do. The pins of "customer B" (`company-rule-pins.json`) were taken again: only the new kind of change and its place in the set differ, offers and schemas without it are 277's to the byte.

## The general rule: does a compile check become stricter for something that could be live?
- LINK-SET-LATER-S3: one new refusal, `laterLinkProblem`. It needs a link that "may be changed later", which is new here, so no older design is refused. A paper with a linked name would have been a reason to refuse; ruled above.
- LOST-SAYS-1: no compile check changes.

## Migrations, readers, shards
0353 to 0355; operation reader 261, no page reader. Shards 729 to 734 are new, two files moved, three jobs of 245, 245 and 244.

## Controls to run on GitHub
44, two of them the join's own (`BATCH-278.expected-red.json`). None takes a new file above ten minutes alone; those of `lost-says*`, `paper-names-issued` and `customer-link-views` come near it.
- **New:** `b278-diaries-one-by-one`, `b278-make-holds-its-source-first`; the 19 of LINK-SET-LATER-S3 and the 9 of LOST-SAYS-1, all entries of their two files.
- **Another file only (0353):** `paper-names-undisclosed`, `papers-linked-figure-undisclosed`, `x14-field-disclosure`.
- **Another text, same claim:** `b277-followed-customer`, `step-edges-diaries-first`, `start-costs-the-save`, `start-cleared-link-keeps`, `lsl-c5-required`, `papers-linked-part-offered`, `taken-notes-in-refusal`, `lu1b-undo-forgets-the-rent-alone`, `lu1b-repeated-press-called-changed`, `lu1b-changed-steps-unseen`, `lu2-who-was-first-under-own-read`.
- Red here for their reason and restored so far: the two new ones, `ls1-the-diary-before-the-unit`, `ls1-charges-before-diaries`, `ls1-the-unit-before-the-company`, `paper-names-undisclosed`, `papers-linked-figure-undisclosed`.
- **For batch 277:** eight entries of its own file declare `ERR_ASSERTION` as the reason. The runner compares the message, which does not hold that word, so it will call them "a different reason"; the one this join touches is put right.

## Gates on the joined tree
Types, eslint and prettier on touched files, `regen-shared --check`, 8,105 control texts: green. The rest is running.

## Filed
- An action that archives a line and also has steps takes the line's own diary after those of its list (as before): its coverage has to come first there.
- A link that a paper uses to list other records (`linkedTable`), and a link that another record starts from, stay closed for "May be changed later": nobody has ruled on them. The page says so.

## Test it yourself
1. Customize, Orders: "May be changed later" for Customer. Publish, open an order of 12 pieces at 8.50 and press "Change customer": the page says 102.00 to 108.00 before you confirm.
2. Print a paper with the customer's name first, then change the customer: his link does not open the old paper any more, and a new one names the new customer.
3. Report a machine lost in two windows: the second one reads who did it. Take the report back: the page names what stays as it is.
