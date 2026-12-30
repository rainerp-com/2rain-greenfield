Verdict: REVISE
6332a103bfc2d8cb8b60404afa2eaa0d84455e34

First read of the code of EXPLAIN-1. Read with git only; nothing was run. The causes, the rights and what is closed hold. Three musts: one in "Say what changed", two in "Odd entries". All three are silent: the page looks complete and is not.

## Musts

### 1. Two lists: the second currency or unit of a line is never explained, and nobody is told
**Where:** `linesOfLists`, `packages/canonical-model/src/source-explain.ts` (line 391). It takes `const [worked] = difference.amounts` and `ours.amounts[0]`, `theirs.amounts[0]`. But `composeBeside` (`source-beside-read.ts`, line 282) works out one difference for **each** currency or unit when both lists hold the same ones, and nothing asks that the currency is a column of the rows.

**How it happens:** a report of two lists, rows by supplier, limits 100 CAD and 100 USD.

| Slate | loads | slips | difference | over 100 |
|---|---|---|---|---|
| CAD | 500.00 | 490.00 | 10.00 | no |
| USD | 900.00 | 100.00 | 800.00 | **yes** |

Only CAD is asked. The report shows the difference of 800.00 USD, and under it "What changed" says that no line changed by more than the limit. The assistant is given the same. The record says "Two currencies are two lines". The option with two times is right: it goes through all of them.

**Smallest cure:** one amount for each of `difference.amounts`, with ours and theirs found by the same `per`, not by place. The drawn test for two lists in `report-explain-sql.test.ts` has rows with both currencies and stays green, because it only goes through the lines that were explained. It must also work out itself which lines are over the limit, and ask that each is there.

### 2. "Odd entries": odd things are left out without a word, also for good once "It is right" is pressed
**Where:** `statementOf`, `packages/postgres-provider/src/odd-source-read.ts`. Two places.

**(a) `together`, and `side` by group.** `odd_met` groups by the answers and the day and keeps `min(row_id), min(thing)`. Of several entries with the same new pair on one day only one is shown.
*Example:* supplier Weir stood on account 5000 five times, never on 6400. On 14 March two bills are booked on 6400: 120.00 and 9,800.00. The list shows one of them, perhaps the 120.00. The other is not shown, not counted, and is no longer new the next day. Somebody presses "It is right" on the 120.00, and the 9,800.00 was never seen by anybody.
Also, `min(row_id)` and `min(thing)` are worked out apart, so they can come from two entries (entries 1 and 10 in a database that sorts words by language: thing `1`, row `10/1`). Then the mark holds the number of another entry than the one the person read.

**(b) Every kind.** `odd_found` is `SELECT DISTINCT ON (thing) … ORDER BY thing,row_id`: of an entry with two odd findings one is shown and nothing says that there is another. After "It is right" the same one is picked again, so the other never comes up.
*Example, `twice`, alike in account, 0 days:* entry 41 has rent 1,500.00, phone 80.00 and bank 1,580.00; entry 42 has rent 1,500.00; entry 43 has phone 80.00; all on one day. There are two findings, 41 with 42 and 41 with 43. Both have 41 as their smallest entry, so one of them is lost.
*Example, `round`:* an entry with 5,000.00 on one account and 20,000.00 on another shows one line only.

That an entry stands once for a rule is the design, and good for the copied journal. That a second, different finding vanishes is not in the record, and against the order ("nothing odd is left out silently").

**Smallest cure:** (a) keep every entry of that first day, row and entry from the same row. (b) Once for each different **finding**: for `twice`, distinct by the set of entries (`alike`), so that a journal copied whole still stands there once. For the other kinds either a row for each odd line, or one row that says "and 1 more line of this entry" with all odd lines in the mark. One test each: two entries on one day, one entry with two odd lines, one entry in two pairs.

### 3. `month`: an entry whose day is changed stays "right"
**Where:** `case 'month'` in `statementOf`, and `oddMark`, same file. The mark holds the **other** day (`alike`), the entry, figure and currency. The rule's own day is not in it, and this kind has no compared columns that would hold it.

**How it happens:** a cask is filled on 28 January and sealed on 3 February. Somebody reads that and says it is right. Later the filled day is changed to 28 September. The row still says "Said to be right by …" for something nobody read, and is left out of "Worth a look". The record says "A changed row is odd again", and the review the person reads says the same.

**Smallest cure:** both days in the mark; one test that changes the rule's own day.

## Shoulds
1. **`twice` with more days than its months.** `days` may be 62 while `months` may be 1. Two entries 50 days apart vanish once the first is out of the months read. A chain longer than what is read changes its mark as days pass, or with the days the reader chose, so a "right" is lost though nothing changed. Read back the longer of the two, or refuse it in the form.
2. **What is taken back, with "only".** A row that takes back is read even if its original is outside "only" (`${back} OR (${keep})`). It can then cancel another row that is inside, with the same answers and figure, and that one is left out. Rare, but silent.
3. **A kept column can be named.** With more than 200 lines over the limit, `explainLines` answers `passedOver: false` before it has asked `askedCauses`, and "How it is made" then names the columns, also one kept from this reader. A column's name is all it tells, no figure or answer, but the record says "never its name". Ask `askedCauses` first.
4. **`?changed=alone` on a stored report whose cause column is gone** ends in an error page (`timesAtOnce`, `sourceColumn`). The ordinary page and the assistant say it in words. Ask `explainProblem` first.
5. **"It never costs the report"** holds for time only: `explainLines` catches 57014 and nothing else. Any other database error in the causes takes the whole report down.
6. **Limits, in words:** with `both` and an amount in CAD only, a line in USD is judged by percent alone. "500 cad" never meets CAD, here and in `round`. Say the first, refuse or cure the second.
7. **"Nothing stood there before"** is also said where rows stood there that came to 0.00, or had no figure, and for the other list of two. Use other words there.
8. **Two lists, one word for two records:** two suppliers with the same name are put together as one cause without a word, while the rows of the same report say "several".
9. **The review of "It is right"** does not show the figure of the entry. It is in the mark; the person should read it before the yes.
10. **The form for the mark** does not check that the chosen text can hold 64 characters; the first press would fail.
11. **A source that answers `refused` to a rule** is passed over (`continue`) without a word on the list.
12. **Figures with very long fractions** (more than 18 places, from a division) are rounded apart in line and causes, so "do not add up" can come out. Safe, but then nothing is explained.
13. **Say on the page or in the form:** a figure of 0.00 is never odd, and only days in the chosen period are looked at.
14. **The record:** "The books: … 20 rules over 100,000 rows: 1.8 to 2.0 s" was measured with 17 rules over 100,000 casks and 3 rules over a handful of posted lines. 100,000 entries of the books under odd rules were not measured. Correct the sentence, or measure it.
15. **Tests that are missing** beside those of the musts: `side` by group with two entries, the mark of `round`. The control `xp1-old-mark` proves the figure in the mark and no other part of it.

## Checked by hand
- **Limits:** over is more than, never equal, for amount and percent. Percent is of the size of the other column; nothing before leaves it to the amount; `both` and `either` are right.
- **The cider house:** June 1,700.50 + 50.00 + 210.25 - 0.01 = 1,960.74. May 1,100.00 + 60.00 + 40.00 = 1,200.00. Difference 760.74, which is 63.4 percent. Weir +650.50, Moss +210.25, rest -60.00 - 40.01 = -100.01; together 760.74. By apple, Russet 1,910.75 - 1,100.00 = +810.75.
- **They add up:** causes and rest are compared exactly with the difference; if not equal, nothing is explained and it is said. Right for turned figures, rows without a figure, sum lines, and two currencies between two **times**.
- **Same snapshot, conditions, days and answers** on both sides. A savepoint and a time limit of its own. The downloaded file holds the figures alone.
- **Which cause is chosen:** 2 to 200 answers and at least half of the summed size, as the record says.
- **Rights:** a kept column is passed over, also when only some may be seen, on either side of two lists. Odd rules rest on whole lists: who is kept to their own records gets nothing, no count and no "too many". Another company gets nothing. Who said it, when and why needs the right to that type.
- **The mark** holds company and rule, and the database keeps it unique in the company: two presses at once make one record. Archive it and the row is back.
- **The yes in `odd-right-action.ts`:** the row is read again with the person's rights; agreed are the mark, the reason and the step. The yes is for that one input and used up at once. The button is no workflow step, has no press for ticked rows and no import. The assistant makes the record by the ordinary way, with the ordinary yes. It is on the closed list.
- **The proof of the assistant:** `workedOutFrom` and `seesWhole` go by all columns and parts of both sources, so every cause is held. It is given finished figures and sentences only.
- **RULE ZERO:** kept. No engine or page names a type, an account or a page; the account stands in the books' own declaration of its source. Casks, the cider house and an invented engine without money are real proof.
- **No new function, login, right or table:** true. None of the packet's own commits touches a migration.
- **The merge fa0bb9cd20:** the five renumbered migrations (0420 to 0424) are letter for letter those of the side branch (0408 to 0411, 0413). The marks of posted lines are those of BATCH-291. A record with its lines is asked of the company's limits, its lines counted, before the plan and again before the deed. I read the lines put together by hand in `packages` and `apps` and found nothing lost.
- **Controls:** all eight take away what they name, and the declared reason fits (read, not run).

## Closed in the real sign-in, and by which line
| New | Closed by |
|---|---|
| `declareOddRule` | `STAFF_KINDS_AFTER_OWN_REVIEW`, `packages/postgres-provider/src/staff-review-kinds.ts` line 135 |
| `sayRight` | `addPopupActionRevision` with `kind=engineAction`, line 251 of the same file; and it needs a rule |
| the list "Odd entries" | no rule can be made, so there is no source; and nobody is led to a ready list while its parts are closed (`staffMakesLists`) |
| `explain` | **no line of its own**: only by `addReportRevision` with `sourceId`, line 364 |

## For the owner
- Everything here is closed. When reports over sources are opened, "Say what changed" opens **with** them, unless it gets a line of its own.
- Who may make the "checked" record can say so of their own entries too. It stays visible, with name and reason.
- "It is right" holds until something in the mark changes: the entry, its figure, currency, or a compared answer. Any other change of the entry does not bring it back.

## Could not check
Nothing was run: the speeds, the four false alarms of the exam, the eight controls, and two presses at once in a real database are read, not seen.

## For the joiner
- Main at f8fca1f721 ends at migration 0419; 0420 to 0424 follow without a gap. It holds BATCH-291 already.
- A trial merge in git gives one conflict: `apps/web/test/browser/assistant-panel.composed-application.spec.ts`.
- Reader numbers 309 (odd rules) and 310 (explain) are free on that main, whose last is 308. Look again on the day; other lanes may take them.
- With this branch come the lanes it stands on (runs, limits and proof of the assistant, questions to people, bulk changes, lines at once, books questions and exam). Each needs its own accepted read.
- Red and known, from the record: `link-set-later` (`agent-trail-action.ts` not listed; its lane must do it), `refusal-words` (`agent.noProof`, `agent.proofKept`), and the build with declarations at `assistant-endpoint.ts` `namedRecords` (TS2742). All three have to be green before joining.
- `books-source-read.ts` now asks for a plan of its own at each reading. Main's readers of the ledger through the same kind of function need the same cure.
- Files many lanes write in, where lines get lost: the closed list, the lists of kinds, `run-matrix.sh`, `ci.yml`, `package.json`, the reachability producers, the general-blocks baseline.
- The cure of must 3 changes the mark of `month`, and that of must 2 may change others. Nothing is open yet, so no mark in use is lost; do it before opening.
