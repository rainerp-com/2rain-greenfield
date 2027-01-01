# WORDS-PLAIN — whoever is refused reads why, and what helps
1. Where the program says no, it now says why and what helps. Before, it often blamed the wrong thing, showed a code, or said nothing.
2. **An example.** You take goods from the shelf while an earlier movement of the same goods still waits for the books. You read "Enter the actual unit cost …", though the cost was there. Now: *"Part 8: “…” still waits for the books, so what these goods cost is not booked yet and they cannot leave. Ask whoever looks after the application to release it into the books. Typing a cost here does not help."*
3. **One thing is refused that went through before:** a record is not archived while somebody is clocked in on it. You read who it is, if you may see the time of that record; else only that somebody is.
4. Nothing that was refused goes through now, and nobody gets a right.
5. **For you to know:** a company without a time zone cannot get its first one by the owner's button. The button changes the one there is. So the sentences send people to whoever looks after the application; four of them said "an owner sets one in Settings", and there is no such page.
6. **And:** goods that wait for the books can be released by nobody on a page. That needs a button of its own one day; it is not built here.

Status: STOPPED (handed over in the middle of WORDS-PLAIN-CURE; see the section at the end)
CI tier: pull request
Branch `packet/WORDS-PLAIN` from `packet/BATCH-304` at cdc865f746. **RULE ZERO. Which blocks make this, and can a company build the same in Customize without us?** No page, block, button, right or design part is added; refusals are the platform the blocks run on. No sentence names a trade or a record type of ours.

## Each by a press, before (on cdc865f746) and after
| | Press | Before | After |
|---|---|---|---|
| a | Take goods; some of that item wait | "Enter the actual unit cost and one known currency for every line before receiving into the books." | as above: the item, the document by the name the reader may see, who releases it |
| b | An arrival dated before the books | "An internal check stopped this … reference: INVENTORY_POSTING_STORAGE_REJECTED." | "That day is before the day this company's books start, so its stock cannot move then. … Choose the day the books start, or a later one." |
| c | No time zone: the credit button | "The semantic operation could not be completed safely." | "This company has no time zone yet, so nobody can say which day and hour it is there. Nothing was changed. Ask whoever looks after the application to set it, then try again." |
| | the same: a slip is taken | "The semantic operation could not be completed safely." | the same sentence |
| | the same: an hour is booked | "This booking is not this record's, or it can no longer be found. …" | the same sentence |
| | the same: a button that stamps the moment | "A field has a value it cannot take. Check what you typed or chose." | the same sentence, behind the button's name |
| d | Put back into a place whose stock is offered | "INVENTORY_DOCUMENT_RETURN_PLACE: Stock in this place is offered again. …" | the words alone |
| e | A button that makes a line, with empty boxes | "this record leaves something empty that the new line is made from." | "“Makes” and “How many” are empty on this record, and the line that it makes is filled from them. …" |
| f | One paper for each linked record, none there | "there is nothing to make. No linked record is in a chosen stage without one." | "… It looks for each “Phase” linked to this record that is Approved and has no “Job” yet. There is none here." |
| | the same, and some are hidden | "there is nothing to make." and an empty end | "… There are some that you may not see, and nothing can be made for those now. Ask somebody who may see them." |
| g | A workflow fills in "arguments" | "Workflow uses forbidden syntax: arguments" | "Line 2 of the workflow fills in “arguments”. What an action asks for is filled in by the person who says yes to it, never by a workflow. …" |
| h | Hand over before the booked hour | "… can be handed over only during its booked hours, once the booking is confirmed." | "… is booked from 2026-12-30 09:00, so it cannot be handed over before that. … change the hours of the booking first …" The hour only where the page read the booking for this person |
| i | A deposit of an entry that is not there | "An amount cannot be read …" (`bank.amountInvalid`) | "That is no entry of this company. Check its number." |
| | An account called "Bank, main street" | the name was cut at the comma | the whole name; also in five sentences like it (unit test, not pressed) |
| 2 | Archive while a clock runs | "It went." | "Ben Okafor is still clocked in on this record. That person clocks out first. If they no longer can, whoever may change the application adds “Correct time” for these records in Customize, and whoever is then named for it ends that clock. Then it can be archived. Nothing was changed." or "Somebody is …" |

## 2: every way a record leaves
Migration **0512**, provisional, on BATCH-307 at b8caa12979. One new function inside the database, `require_clocks_stopped`: "go on" or "somebody is clocked in"; no login may call it. Four functions are changed in place, one phrase each: `require_record_archivable`, `open_item_supply_lines`, and for 1a and 1i `stock_ship_relief_average` and `bank_resolve`.
- **Through the archive's own question (READ), so asked now:** the button, a list, the assistant, a workflow, an import that is taken back, own code (it proposes the same act), a count's lines that are taken out, a finished piece that goes back. A merge asked before and still does. Calling off and finishing asked before (`record-finish.ts`).
- **Without an archive:** lines that a bill lets go; asked in `open_item_supply_lines` now (unit test on the text). **Left:** the lines of a payment that is taken off its papers (`open-item-capability-executor.ts:6137`, not mine).
- A clock that its person forgot holds the record too, as at a merge. The sentence then says that somebody who may correct time ends it, where the company has that.
- Nothing deletes a record. Clocking out is never refused, also on a record archived earlier.

## 3: the class
- `test/architecture/refusal-words.test.ts`, widened: every code of the database and the services goes through each layer of a press (posting of stock, writing a record, the door of every press) and must still be said. **The cause was one:** two layers replaced the refusal and dropped its name. They carry the name now (`carriedRefusal`), never the text behind it. The test found two more by itself: closed books, and every sentence about another currency.
- **Closed list:** 429 codes (411, and 18 that came with BATCH-307) still show their code beside "give this reference to whoever looks after the application" (`refusal-codes-shown.baseline.json`). A new one is red, and one that is worded must come off.

## What ran
- PostgreSQL 16 in the sandbox: 54 files that name what is touched or stand beside it; 53 green. `inventory-backup-restore` is red here and on cdc865f746 alike. An older test of `line-host` relied on the hole of point 2 and is changed, as are one each in `time-clock` and `time-rules`. The ten changed files ran on cdc865f746 too: that is the column "Before".
- Both type checks, eslint, prettier, `regen-shared --check`, `check-expected-red.sh`; both controls red for their reason and restored; 107 unit and integration files that name a touched module. One red, on cdc865f746 as well: `link-set-later`, which misses `workflow-answers.ts` in its list of doors.
- `test/architecture`: 60 of 64 files green. Red here and on cdc865f746 alike: `ci-checkout` (short history), `dependency-boundaries`, `repository-hygiene`, `test-lock-observability` (they want a real Docker or another user).
- **Not run:** the whole unit suite (over an hour here, stopped); `check-records.sh` (it needs older history than this clone has). In a browser only the hand-over (h); the others through the gateway and the code that writes the page.

## From the landing on
A person notices: the sentences above, and that Archive waits for a running clock. No company has to do anything.

## Left for others
- `posting-rule-step.ts:116`: neither RULE-ACCOUNT-1 (7251fe003) nor BOOKS-WORDS-1 (b54c3ed8a) words `bank.entryMatched`, `bank.entryFinished` and `bank.entryFinishedReopen` there, so taking a rule back still says "The posting rule refused this step (bank.entryMatched)" (READ). RULE-ACCOUNT-1 words `ledger.originClaimRequired`.

## WORDS-PLAIN-CURE, stopped on 1 January on the owner's word; code at e7cfa5d5a
- **Done, each pressed on PostgreSQL:** must 1 (`clock-of-who-left.test.ts`: the way the sentence names, to the archived record); must 2 (`made-unit-clocked.test.ts`: the name, or "somebody" without the right to see the time). The list of codes is compared with main's, once main has one.
- **Left as it is (READ):** "or at costs in two currencies". No case was built: books and shelf read the same movements.
- **Green:** eslint, prettier, `regen-shared --check`, `check-expected-red.sh`, `refusal-words` of `test/architecture`; 27 of the 28 PostgreSQL files that ended. Both type checks and the build passed on 2b172198e, not on e7cfa5d5a.
- **RED, not cured:** `has-now.test.ts`, "an archived hire lets go of what its step took, and never stops a clock": it archives while Ana is clocked in, which point 2 refuses now. Not run on the base.
- **Not run:** 14 PostgreSQL files of 42 chosen (stopped; `time-clock`, whose sentences changed, and `time-rules` among them), the rest of `test/architecture`, the unit files, both controls since the migration moved. The naming check against main names two words of BATCH-307 (`step-back-text.ts`, `menu-suggestion.ts`), cured on `packet/BATCH-307-cure`, which is not merged here.
