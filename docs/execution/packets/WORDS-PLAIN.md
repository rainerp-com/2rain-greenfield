# WORDS-PLAIN — whoever is refused reads why, and what helps
1. Where the program says no, it now says why and what helps. Before, it often blamed the wrong thing, showed a code, or said nothing.
2. **An example.** You take goods from the shelf while an earlier movement of the same goods still waits for the books. You read "Enter the actual unit cost …", though the cost was there. Now: *"Part 8: “…” still waits for the books, so what these goods cost is not booked yet and they cannot leave. Ask whoever looks after the application to release it into the books. Typing a cost here does not help."*
3. **One thing is refused that went through before:** a record is not archived while somebody is clocked in on it. You read who it is, if you may see the time of that record; else only that somebody is.
4. Nothing that was refused goes through now, and nobody gets a right.
5. **For you to know:** a company without a time zone cannot get its first one by the owner's button. The button changes the one there is. So the sentences send people to whoever looks after the application; four of them said "an owner sets one in Settings", and there is no such page.
6. **And:** goods that wait for the books can be released by nobody on a page. That needs a button of its own one day; it is not built here.

Status: CODE FINAL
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
Migration **0512** on BATCH-307 adds two private functions. The first checks clocks by company, type and ID. The second finds a supplied line by its draft and company under the declared line type. No login can call either. The archive guard takes the locked company. Its caller role stays the same.
- **Through the archive's own question (READ), so asked now:** the button, a list, the assistant, a workflow, an import that is taken back, own code (it proposes the same act), a count's lines that are taken out, a finished piece that goes back. A merge asked before and still does. Calling off and finishing asked before (`record-finish.ts`).
- **Without an archive:** lines that a bill lets go; asked in `open_item_supply_lines` now. **Left:** the lines of a payment that is taken off its papers (`open-item-capability-executor.ts:6137`, not mine).
- A clock that its person forgot holds the record too, as at a merge. The sentence then says that somebody who may correct time ends it, where the company has that.
- Nothing deletes a record. Clocking out is never refused, also on a record archived earlier.

## 3: the class
- `test/architecture/refusal-words.test.ts`, widened: every code of the database and the services goes through each layer of a press (posting of stock, writing a record, the door of every press) and must still be said. **The cause was one:** two layers replaced the refusal and dropped its name. They carry the name now (`carriedRefusal`), never the text behind it. The test found two more by itself: closed books, and every sentence about another currency.
- **Closed list:** 429 codes (411, and 18 that came with BATCH-307) still show their code beside "give this reference to whoever looks after the application" (`refusal-codes-shown.baseline.json`). A new one is red, and one that is worded must come off.

## What ran on 8f7ef28ed, before the review
- PostgreSQL 16 in the sandbox: 54 files that name what is touched or stand beside it; 53 green. `inventory-backup-restore` is red here and on cdc865f746 alike. An older test of `line-host` relied on the hole of point 2 and is changed, as are one each in `time-clock` and `time-rules`. The ten changed files ran on cdc865f746 too: that is the column "Before".
- Both type checks, eslint, prettier, `regen-shared --check`, `check-expected-red.sh`; both controls red for their reason and restored; 107 unit and integration files that name a touched module. One red, on cdc865f746 as well: `link-set-later`, which misses `workflow-answers.ts` in its list of doors.
- **Not run:** the whole unit suite (over an hour here, stopped); `check-records.sh` (it needs older history than this clone has). In a browser only the hand-over (h); the others through the gateway and the code that writes the page.

## From the landing on
A person notices: the sentences above, and that Archive waits for a running clock. They read who is clocked in, if they may see that, and what to do if that person forgot or has left; the same where finished goods are taken out of stock again. No company has to do anything.

## Left for others
- `posting-rule-step.ts:116`: neither RULE-ACCOUNT-1 (7251fe003) nor BOOKS-WORDS-1 (b54c3ed8a) words `bank.entryMatched`, `bank.entryFinished` and `bank.entryFinishedReopen` there, so taking a rule back still says "The posting rule refused this step (bank.entryMatched)" (READ). RULE-ACCOUNT-1 words `ledger.originClaimRequired`.

## WORDS-PLAIN-CURE (after the review at 8cacb365e8: REVISE, two musts); code at 768be4137
- **Must 1, pressed:** the way that the sentence names, to the archived record, for somebody who left (`clock-of-who-left.test.ts`). Where the type has "Correct time": "If they forgot or no longer can, somebody who may correct time ends that clock."
- **Must 2, pressed:** the undo of a finish names who is clocked in, or says "somebody" without the right to see that time, with the same way out (`made-unit-clocked.test.ts`).
- **The list of codes** is compared with the one of main at the commit both share, so a new code cannot hide behind one that came off. It compares from the day the list is on main.
- **Left as it is (READ):** "or at costs in two currencies". No case was built: books and shelf read the same movements. **An older test relied on the hole of point 2 and is changed:** `has-now.test.ts` archived a hire while somebody was clocked in. It is refused first now, and goes once the clock has ended.
- **Ran:** on 768be4137 `has-now`, 14 PostgreSQL files, both controls (red and restored) and 34 unit and integration files. 27 more PostgreSQL files ran on e7cfa5d5a, before the cures of 307 were merged, and not again. All green. Both type checks and the build pass on 3888b40669, which adds to that the six test files that 307 changed last; they were not run here.
- **Red here and on 955b5576ec alike:** 8 tests of `test/architecture` (`ci-checkout`, `dependency-boundaries`, `repository-hygiene`, `test-lock-observability`: older history, a real Docker); its other 591 are green. **Not run:** the whole unit suite, a browser.

## Checking the record a clock belongs to

A clock in one company leaves the same ID in another company alone. A shared
record matches only a clock with no company. The same holds for the type of
a line that comes off a draft. Two possible targets stop the removal. A bill
whose lines were supplied under a previous rule still uses the original draft.
When the cause of a stock cost difference is unknown, the message now asks
for a check of the movements and costs. Earlier results above predate this repair.
