Verdict: ACCEPT
4e11ca15c5b41456d7193b463490f43945722f42

Read, with git only: the difference 9d3fea4e8c..4e11ca15c5, and the code around it where it was needed. Nothing was run; "green", "red" and all times are the words of the record.

Both musts are gone, no cure brought a new fault that does harm, and booking with nobody asked is as shut as before.

## Musts

None.

## The two musts of the last read

**1. Whose an open entry is: gone.** `row-bank-beside.ts` now goes over all types of open items. A type that pays is left out of the open PAPERS alone; whose its entries are is read (`named.length`, no matter whether it pays). The reader asks for the records by their number and does not look at what is left of them, so a payment that was put on a bill in full, the usual case, has its party too. Where a person may not read a type that pays, every line of an account and currency on which such an entry stands open asks; lines of other accounts do not. The three tests are there with the figures (500.00 and 350.00 against 850.00; 1,200.00 to "Harbour Rooms" by name and by number; the person who may not read payments, on two accounts), and two controls.

**2. A kept column: gone, at the press and in the 31 days.** `readsKept` looks at all a rule goes by: its condition, the amount with its currency, the day, "done", and every column it fills in from. A rule of the list that reads a kept one makes the list "not shown to you whole", with the reason; in the 31 days there is no "may go by itself" and no note. The same is asked of the other lists of the same rows. A kept column that no rule reads stops nothing. Tested on the harbour log, each half with its control.

## The shoulds of the last read

| | Now |
|---|---|
| 1 Credits | cured: one paper less one credit, and all of a party less all its credits. A credit of another party, or one larger than the paper, says nothing |
| 2 Another own company | cured: the page says it, never which one; alone, it makes every line ask. Tested, also for who has no right there |
| 3 A line matched in part | cured: what is left is compared with the row, and said before the yes |
| 4 The note of the look | cured: after the last company is worked out, in one transaction, all or none; not with more than 500 rows, nor with none; "Look again" for live rules |
| 5 Record and head of 0416 | cured; the counts are right |
| 6 The deed comes after the asking | cured: the whole booking is tried in the run and undone, then the deed is written down, then it is booked with the full second look |
| 7 Missing tests | there, but for one that the record names itself (a design that is not live) |

## What I looked for in the cures

- **An entry somebody else holds, or money booked twice:** no. All the new code only finds more reasons to ask. `open-beside.ts` answers with a doubt and never with a booking, so neither a credit nor an allowed difference can go to a wrong side: neither is ever booked here.
- **By hand:** bill 431.50, line 430.00, 2.50 allowed: asks. 432.51 against 430.00: does not. Bill 300.00 less credit 37.00, line 263.00: asks. Customer 1,000.00 less 150.00, 850.00 comes in: asks. +850.00 open and -850.00 on the line: another way, says nothing. An allowed difference as large as the line itself is held one cent below it, so nothing is "equal" to nothing. The search for two, three and four was written anew; it is compared in 400 made-up cases with trying every set, and I found no case it misses.
- **The trial before the deed** cannot book: without the second look `make` takes the road that is rolled back (`rehearseConfirmedSteps`), under another number.
- **A look for somebody who never saw it:** the note is made when the page is ready to be sent. That it was read nobody can know, and the text says "the program says". The address `ruleRows=live` stands behind the same door as all of Customize and holds only rules of the live design with `alone`.
- **A right widened:** no. `bank_rows_open` tells two things more: what is left of the lines that were asked for, and yes or no to "another company was not looked at". No new grant, login or function; the snapshot follows. `row_make_keep`, `row_rule_alone`, `bank_line_by_rule`, `row_rule_looked` and `staff_member_closed_part` are word for word as before.
- **Shut:** `bookRowsItself` is still only handed on and called by tests; `declareRowRule` and `alone` are closed as before. The test now also shows that the database alone refuses a row that was undone.
- **"Match" and this act about the same lines:** one test asks both about six lines that the match knows something for; none is booked. The two differences left on purpose (sets of several parties; five or more of one party that are not all) are in the record and in the code. Good reasons, and the match never calls them sure either.
- **Controls:** 31 in this packet, 177 with those of others whose files were touched; each finds its text exactly once. The six new ones each break one line and redden for that. The two that were put right were red for another reason before; now for their own.
- **RULE ZERO:** held. The new code names no bank outside the bank's own host.
- **The record is true** as far as git shows it.

## Shoulds (none needs a round; 1 and 2 with the join if it is easy, 3 before anything opens)

1. **One company can take the whole page away.** `row_rule_looked` refuses where the person may not read what the rule makes. All notes go in one transaction, so with a rule that has `alone` and makes a record without accounts (a "Berth check"), and a person who sees the logs of two companies but the checks of one only, the page of ALL companies says "could not be worked out just now". Before this change it was so too. Better: such a company is told as "you may not read there what it makes", gets no note, and the others stand.
2. **"Rows and their rules" and the button at one row** still take a kept column as empty: they may say "one rule fits" where two do. Nothing is booked by that without a person who reads the entry, but the sentence should be the same as on the list (`row-make-read.ts`, `row-make.ts`; `readsKept` is there).
3. **Before a rule may go alone:** whoever holds one company of several, or a business whose companies have nothing set up between them, will never see a line go alone, because one of them is always "not looked at". That is the safe side and right for now. A company should then be able to say "there is no money between these two".

## For the joiner (it stands on batch 294; I compared with 294 at 9a8f5589ae)

**What 294 already holds.** BANK-MATCH-1 at 56c0e1d31f, the very commit this branch stands on, as 0426 to 0429; CHOICE-MEMORY-1 at b885c221c5 as 0430 and 0431; 0432 files made, 0433 outside rows. So of this branch only **one migration** is new, `0416_row_makes`: it becomes the first free number behind what you stand on, **0434** if nothing else came between, and it must come after 0429 AND 0433. The branch's own 0412 to 0415, 0417 and 0418 fall away; 294's texts hold, never this branch's (this branch has CHOICE-MEMORY-1 at the older fa38b65abe).

**Three functions that would lose somebody else's lines:**
- **`bank_lines_plan`. The most important one.** 0416 writes it whole from 0413's text. 0433 has written it whole since, with the row of a connection that names its line (`tied` in `came`, and the new `by_number`). Take 0433's text and put this packet's two changes in: the join to `row_makes` (`y`) and `OR y.row_key IS NOT NULL` in `held`. With 0416's text as it stands, a second equal payment from a connection is taken for the first one again.
- **`staff_member_closed_part`.** The last text is 0432's: FORMULAS-1's fourteen parts, BANK-MATCH-1's two, PAY-FILE-1's four. Add only `('declareRowRule','$.**.alone')`.
- **`bank_match_parts`** is changed by one line in whatever stands last; the line is in 0429 exactly once, so it goes through. If it stops, somebody wrote the function anew: look, do not force.
- `bank_line_bound`, `bank_match_undo` and `bank_lines_matched_stay` (last in 0427) and `bank_completion_review` (last in 0426) are unchanged in 294, so 0416's texts hold. Compare them once more if 294 still moves.

**Meets for the first time.** A connection now changes and withdraws lines by itself. It asks `bank_line_bound` and lets a held line wait ("held"), and this packet's text of that function also holds a line something was made of. One test at the join: a line booked by a rule, then the service says another amount: the line stays, the row waits as "held", nothing is booked anew; and the same with a line that only has a paper asked for.

**`staff_part_waits` and `onNoForm`:** not needed for `alone`, because `declareRowRule` is no kind of a ready form, so a set with it is asked part by part. 294 wrote BANK-MATCH-1's two there all the same. If you want them alike, one line more in both does no harm; then the sentence in the record that they need not name it goes.

**Numbers and lists.**
- Readers: two are this packet's own and new, `ROW_RULE_OPERATION_READER` (305 here) and `CONDITION_WORDS_OPERATION_READER` (306 here). 294 is at 316, so 317 and 318 or the next free ones. For what 294 has already (choice memory, matching, waiting for the bank) its numbers hold.
- PostgreSQL suites 873 to 877 of this branch are other tests in 294, which goes up to 891: the lane's files get new ones (`row-rule-look-back`, `row-make-beside`, `row-rule-lists`, `row-make-all`, `row-make-itself`, `row-make-kept`, `row-make-open`). `package.json`, `ci.yml`, `scripts/run-matrix.sh` and the list of producers are made anew by the script.
- The controls of other packets that name `0416_row_makes` here (24 evidence files beside this packet's own) name the new file; also those that in 294 point at 0432 for the closed parts and at 0433 for `bank_lines_plan` (BANK-LINES-1 and BANK-LINK-1), because the last text moves. Then count that every control finds its text once.
- The numbers in the comments of 0416 (0412 to 0415) become 0426 to 0429, 0432 and 0433; the kernel note, the head and the record as well.
- Both database pictures, the tables' list, CLASSIFIED and the tests' shared lists: made anew, never added up by hand.
- **The assistant's first call has only a few bytes of room** in 294. The kind `declareRowRule` comes on top: shorter purposes, never a higher limit, and it must still say what the kind is and that it is closed. Then the pins (`company-rule-pins.json`).
- About 120 files were changed on both sides. By meaning: `row-hosts.ts` stays as it is here; `standing-open-sources.ts` needs 294's `fetched` and taker beside what this side says of the list (what its rows carry); `customize-screen.ts`, `app-server.ts`, `serving-gateways.ts`, `step-engines.ts` and `customization-service.ts` need both.
- `choice-memory.ts`: 294's text; it already says that what was done in the AI's channel teaches nothing (`NO_PERSON`).
- Of BANK-MATCH-1's last read, "a record cancelled for good after its rule turned it back" is in 0429 (`none`). `happened-older-runtime-refuses` (HAPPENED-1) lost its text at 56c0e1d31f; in 294 it finds it again, so take 294's. `own-money-journal.ts` was changed on this side alone: this side's text, which takes the yes of the server's own review.
- `test/postgres/lock-rights.txt`: this packet needs no new right to a lock.

**CARD-1** holds slice 1 of this packet as `0414_row_makes`, an older text. It comes after this piece and takes the text of the join, never its own.

**Run at the join** at least: the lane's own files, `bank-match` and its others, `bank-lines`, the files of the connection's rows, `choice-memory`, and the 31 controls of this packet with those whose file moved.

## For the owner

Nothing opens. New since the last read: when somebody looks at which lines of the bank a rule would book, the system also says what is left of a line, and that another company of theirs was not looked at, without naming it. Before a rule may ever go alone, one sentence needs a yes: "A rule books in the name of the person whose run it is, only what that person may book, and nobody reads it first."
