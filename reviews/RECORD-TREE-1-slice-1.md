Verdict: REVISE
b790f19c46224e62eb79d0457e11b4e8d06cd6b7

Slice 1 of RECORD-TREE-1 against 79638c8f4d, read by git only. No suite was run. RULE ZERO holds: no type is named in the code, the types of the tests are made up, and a company makes a tree in Customize. The guard, its keys and the function of 0447 are right as far as reading shows. One must is left, small: the second half of must 3 of the design's second read.

## Must

1. **The limit of time is for each tree, not for the check, and nothing proves it** (`record-tree-swap.ts:88-110`). Must 3 asked for one limit "for all its statements together", with an owed control: a check that outlasts it, the old release stays live, people can save again.
   - The 5 seconds are set once as `statement_timeout`, which starts again with every statement. The loop sends one for each changed tree. A design may have 16 trees (`MAX_RECORD_TREES`), and going back and forward again checks all of them. So the live pointer can be held, and every save of the company wait, for up to 80 seconds. The record (contract 8) and the refusal both say 5.
   - No test reaches the refusal for time (`TOO_LONG`), the setting back of the old limit, or a save after it. `RECORD-TREE-1.expected-red.json` has no control for it, and "Owed controls" and "NOT VERIFIED" in the record do not name it.

   Cure: one end time for the whole check; before each tree set what is left of it, and refuse when nothing is left. A test in which the check outlasts the limit (the limit handed in, or a table held locked by another connection while the switch asks): the switch is refused in words, the old release is live, a save goes through. A control that takes the limit away and turns that test red.

## Shoulds

1. **No PostgreSQL test has a record that all companies share.** Shared above, company below is the new half of the contract (must 2 of the second read). It has its own key (`holdTree`, "every company") and its own steps in the walk and in 0447. Only the compile rules are tested; the rest was "tried by hand". Add: two companies under one shared record, a loop among shared ones, a shared record that moves while a company puts something under it, and the same at the switch. The control "each reading and adding up only its own" belongs to slice 2, where the first reading walk is.
2. **The list of writers that contract 3 and 9 promise for slice 1 is not there, and "Not yet" does not say so.** `test/architecture/record-table-writes.test.ts` already turns red for a new statement, but its reasons are about limits, not links of a tree. Let it also ask, for each writer of the interpreter, whether it asks `requireTreePlace` or why not (a move of stage writes no link), and say for the engines that they change no link. I found no writer today that passes the guard by.
3. **`updateRecord` asks the tree also while a release is verified;** the other three writers do not (`linksJudged`). Verification fills every link of its made-up records, so a link that starts by itself there could be refused for "two places" and hold back a good design. The test design with such a link went live, so I saw no case; pass the mode, or say why it cannot happen.
4. **`doctrine-coverage.md` line 208** still says "Unowned" and "ancestor path" (a should of the second read).

## At the join
- Reader 324 is taken on packet/BATCH-303 (`ROLE_APPS_OPERATION_READER`), and its migrations go up to 0462. Both numbers here are provisional and must move. 0447 only creates a new function, so its order against others does not matter.

## The musts of the design that touch this slice
- First read, 2 (place of the check): cured. It is asked after the statement in all four writers, on what is stored.
- First read, 3 (names and counts): cured for what is built. The refusals name the tree and kinds of place, no record and no number.
- First read, 4 (a move that slips in): cured, with a test on two connections: the switch waits for the pointer and then sees the loop.
- First read, 5, and second read, 2 (built-in and shared types): cured in the code; see should 1 for the proof.
- Second read, 3 (time limit): half cured, the must above.
- Second read, should 1 (which switches): cured, it compares with the live release and only changed trees pay.
- The rules for roles are slice 6 and are not built.

## Checked and right
- Two at once: the key is taken before the row where a link is chosen, each check is a new statement under READ COMMITTED, and a new record and a move wait for each other. Where the key comes late, PostgreSQL ends one and the write is tried again.
- 0447: `two`, `deep` and `loop` are told apart rightly, also for the same ID in two companies; names are quoted; tenant and environment come from the trusted settings.
- The seven controls name reasons that their tests would show. Closed: the kind stands in `STAFF_KINDS_AFTER_OWN_REVIEW`.

## For the owner
- New in the database, complete against the migration: one function, `record_tree_fault`. It says whether records that are there already fit a tree, with one word and no name. Two logins of the program may call it. No table, login, role, right or clock.
- Nothing is opened.
