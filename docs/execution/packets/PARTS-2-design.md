One of your companies can have a part and another not. One item can be followed by batch, and the next only counted. And a part can end while something of it is still open.
Example: Noor has two companies, Tidewater and Harbour Kites, and lends kite stands in Tidewater. In Harbour nobody reads the word "lend", on no page and in no list, and an address that somebody sends there opens nothing.
In May she stops lending. Two stands are still out. From that minute nobody can lend a new one; "Take back" goes on working. When the second stand is back, the buttons are gone by themselves.
Rose candle is followed by batch in Tidewater from Monday. Harbour sells the same candle and is never asked for a batch. What Tidewater sold on Friday stays as it was written.
Nothing that was typed is lost, and nothing changes for you until you choose it.
With one company you notice nothing.
We tried it on a real database, with two companies, one shared item and a record type that our program does not know. It worked, also when somebody lends in the very second in which you stop it.
We also found a dead end that nobody had seen: goods cannot go from a company that only counts to one that follows by batch, with a number or without. The work that begins batches (slice 4) has to cure it first.
Who may do it: the owner, with one yes, as for batches and expiry dates today. We need no new right.
**You have to decide nothing now.** One question can wait: may somebody who runs one company add parts for that company alone? Until you say yes, only the owner does.

# PARTS-2: a part for one own company or one item, from a day on, and with an ending. The design

Status: DESIGN. The code beside it is a trial, marked so, not to be joined: `0498_trial_part_rows.sql`, `parts-trial.ts`, `part-rows-trial.ts`, a few lines in the interpreter, the stock kernel and the query gateway
CI tier: pull request
Base 1339c72dd3 (PARTS-1's corrected design on BATCH-304). RUN = run in the trial on PostgreSQL 16; READ = I opened that line; NOT CHECKED is said. Invented names. The table for the choices: `PARTS-2-choices.md`.
**RULE ZERO.** Which blocks make this? None is added. The register of parts gets five words, the database one table and one question; the gateways that every block goes through ask it. No engine, page or compiler step names a part, a box or a trade; an engine asks a *question* ("how is this followed?"), and a part answers it. A company builds with it by the change kind that is there. The proof stands on a made-up type, "Kite loan".

## 1. What of WHOLE.md still holds

| WHOLE says | Now |
|---|---|
| A.4: one table, one question, no row is not there | Holds. Only for a part that the design names as "by company" (section 2): before that it is there for all, as today, and no byte changes |
| A.4: rows for a declaration (`thing` = a rule, an approval) | **Falls away.** What a company declared ends by CHANGE-1 (section 6). A row is of a company, or of an item in it |
| A.4: a lock for each company, for the whole customer all in order | **Falls away.** Every fresh write shares the row of the live version already (`hold_business_write_fence`, `0111:23`); whoever changes a part takes that row alone, as a go-live does. No second lock, no order to keep. RUN |
| A.4: the database answers `there`, `ending`, `away` | It answers what the row says. "Ending and nothing open" is worked out by the reader: `open` is a list of the program (`engine-sources.ts`), which no database function can read |
| A.4: "the query gateway cuts the companies a person reads for" | An ordinary list is of exactly one company (55 of 55 scopes say `exactlyOne`, READ). So the page asks once for each company, and the part is asked once for all of them. RUN |
| A.5: an item can be `ending` | **Changed.** For an item, ending is a day from which it is followed in no way: restated once, like a beginning. No item is ever half ended |
| A.5: going back past the adding of a part is refused | **Changed.** A step back is never refused (`0480`, rule 2). What a part consists of is kept beside the rows, so an older version is cut the same way (section 7) |
| A.6: fifteen readers of the field, `surface-runtime.ts:4514` | 16 files (section 5). The page is `engine-answers/numbers.ts:270` now; `record-merge-stock.ts` was missing; no SQL reads the field. Wrong: "a move asks on arrival" |
| A.6: the history is compared "from that day on" | A day is too coarse: on the day itself goods were moved before and after. The row carries the moment it was written, behind the lock. RUN |
| A.10: `company_set_up` writes the rows | Its function is built (`packet/COMPANY-2`, `0472`), with "a line for each engine". Parts get one line there |
| PARTS-1 section 7: `parseMutationInput` asks `part_state` | It cannot: it is no `async`, and it runs before the transaction (`#executeOperation`, READ). It is handed an answer that was read, and the fence compares its number (section 3) |
| Credit limit as own company | Holds; the value stays one for both, on the shared customer |

## 2. What is stored

**In the register, five words more on `EnginePart`:** `width` (`design`, `company`, `item`), `finishes` (its acts that END something; one that is not named STARTS something, so a forgotten act is closed, never left open), `open` (a source of `engine-sources.ts`: what is open, by name and number), `answers` (`{ question, is }`, for a part of an item), `stops` (the conditions that are its own, section 4). The register refuses `open` without `finishes`, and `answers` on a part that is not of an item. A box takes `and` (another part has to be there too) and `or` (one of two is enough): three sorts of box need it (the choices, second table).

**In the design:** the entry of PARTS-1 in `partsAway` gets `width`. With `company` or `item` it means: *away, but where a row says otherwise.* Its boxes stay in the release. No entry: there for every company, as today, and not one byte differs. So the first change that says "only for Tidewater" writes the entry, and its go-live writes the rows.

**`platform.part_rows`:** customer, environment, company, part, item (or none), state (`chosen`, `begun`, `ending`), from which day, question and answer, the moment from which it counts, who, change number. Rows are only added; the newest counts. No login may read or write it but by the functions.

**`platform.part_things`:** for each such part what it consists of: its acts and those that finish, reads, pages, boxes with their filler, conditions. Written by the switch out of the release itself, never by the program; the newest counts. This is what the gateways look a press up in, so a version from before the entry is cut the same.

**The one question,** `part_state(companies, parts, item)`: `there`, `ending`, `away`, and the number of the newest change. 0.2 ms (RUN, a thousand times on a small table). No answer, an error, a part that nobody knows: refused, never "there" (RUN: the list was refused).

**Who may write a row.** No new right, three doors:
1. *A go-live* writes `begun` or `chosen` for the companies that the approved change names, in the transaction of the switch, beside `beginCreditLimits` (`release-activation-service.ts:1026`), by the login of that function.
2. *The owner's seat* (`stock_tracking_owner`, asked by 0244 and 0306 for the same thing today) begins or ends a part for one company, with one yes and no new version. RUN: a colleague with every right is refused.
3. *Making an item,* or editing one that never moved: the answer in the box "Tracking" writes the row of that item, in that write, for the companies that have the part. That is the right of today (`ITEM_TRACKING_FIXED_INVARIANT`), and afterwards no reader looks at the field.

## 3. Who asks it, once a request and never once a row

**A press.** Behind the fence, in the transaction of the act, for the company of the record (a new one: the company it is made in). Away: "This belongs to “Lending”, which this company does not have." Ending: an act that is not in `finishes` is refused. RUN for a create and a stage, on the made-up type.
**A value for a box.** Before the transaction the request reads the states once; `parseMutationInput` is handed them and does what PARTS-1 does (the filler in a new record, another value refused by name). Behind the fence the number is compared: another one, and the press is done again from the start, as when a version moved. So nothing is parsed twice, and nothing slips in between. RUN: the refusal by name. NOT RUN: the filler and the comparison.
**A box on a type that all companies share** (item, customer). A write there has no company. The box is there when one company in which this person has a role has the part.

| Reader | Where it asks | Per company or item |
|---|---|---|
| Form, page | the answer of the request, beside `#withheldFields` (`semantic-query-gateway.ts:2615`): the one place where the fields of a read are decided. A box that is away is not named as withheld | company of the record; shared: any of theirs |
| List, filter, search, own page, an app that reads | before the read's scope is given out (`:2849`). The list is not there in that company. RUN | company |
| **A page over two companies** of which one has the part | asks for each; the one without gives no rows and says so in one line: "Harbour Kites does not have Lending." RUN: 41 loans of the first, one statement for the request | company |
| Report, figure, workflow list, paper with lines of an engine | one door in front of `engineSourceReader` (`engine-source-reads.ts:401`; 20 calls in 11 files today) | company |
| File, import, workflow, own code, assistant's press | the operation gateway, as a press; an import reads the states once a job and compares at each row's fence | company |
| Button | the check that decides which buttons are drawn (`#previewEligibility`, `semantic-operation-gateway.ts:5494`); the press asks again | company |
| Menu, first page, words of the assistant | places and words whose every company is away are left out; the assistant is told of what is there in the company it works in | any of theirs |
| Paper that is printed | what was issued prints as it was; a new one follows the form | company |
| An outside program | the press and the read as above; its writer in the database (`program_act_write`) asks `part_state` itself | company |
| An item's box or list by number | `item_followed`, for all items of the page in one statement | item in a company |

**The fence is not the only way in.** 92 functions of the database share the version's row by themselves (`time_apply`, `worklog_apply`; counted by a script), and some acts share nothing, only a lock of their own (`stock_hold_set`, `0416:80`). A closed list `part-doors.ts` names every function that writes for a person: *asks behind the fence*, *asks in SQL*, or *of no part*. A test reads the migrations and is red for one that is on no list. **Until a function asks, a part with its act cannot be given a width.**

## 4. A condition that belongs to a part

Credit limit, sales tax by the design, the mark of a department: `stops` names the condition, and the engine asks `part_state` in its own transaction before it reads the column. Three places read the limit straight from the customer: `credit-limit-fact.ts:63`, `credit-read-model.ts:168`, `receivables-capability-executor.ts:123`. A part that is away or ending stops nobody; what was typed stays. The yes says it first: "12 customers have a limit, 3 are on hold." A test for each: the engine answers alike with the part away and with the box empty. Later question 1 of the owner ("a limit that is put away stops nobody") holds back opening this, not building it.

## 5. An answer for each item, from a day on

`item_followed(company, items, day)` answers `none`, `batch` or `number`; it is the stock engine's own short word for the general `thing_answers(company, 'stock.followed', items, day)`. No row: `none`. Two parts that answer one question for one item cannot both stand (RUN). The unit an item is counted in is the same with the question `stock.counted_in`.

**What the day means.** *The start is an act on the day itself;* a day that is still to come is a reminder, never a row: a row for tomorrow would stop today's posting (RUN: it did). A posting dated before the start is refused for that item from then on (RUN). What lay there is restated by RESTATE-1, in one transaction with the row; the trial took it off by quantity and put it on by batch in ordinary postings.
**The kernel** asks behind the lock of the item's row, where it reads the field today (`assertPostingMasters`). Its look at history compares only movements of that company, recorded after the row (`enforceTrackingHistory` takes any movement of any company today, so the first batch in Tidewater would have stopped Harbour). The row's moment is never earlier than the newest movement of the item there, so a clock that steps back stops nobody. RUN: 10 pieces before the day, then a start; 1 without a number refused, 4 of L-1 taken; in Harbour the same item goes on by quantity and refuses a number. 21 tests of tracked stock and 6 of moves between companies are green with the changed kernel.
**The dead end, RUN.** One line of a move carries one number for both companies (`company-moves.ts:78`). Counting to following: refused without a number by the one, with a number by the other; back the same. *Cure, in slice 4:* a line has the number it leaves under and the number it arrives under, each asked by its own company; the stored lines, their digest and Take back carry both.
**A return** of goods that left before the day asks which batch they come in as, "Batch not known" is an answer.
**The readers, all to ask it, none the field:** `inventory-posting-service`, `inventory-write-invariants`, `document-stock-custody`, `fulfillment-lifecycle`, `incoming-numbers`, `opened-records`, `record-merge-carry`, `record-merge-stock`, `direct-delivery`, `line-put-back`, `line-stock-draft` (twice), `line-stock-hold`, `press-steps`, `stock-numbers-read`, `stock-tracking-screens`, and in the pages `engine-answers/numbers`. A test finds any other file that names the field. *A merge* of two items that are followed in two ways in one company is refused by name.

**The two older tables.** 0306 (`lotExpiry`, `pickList`): each newest row that says "on" becomes `begun`, with its person and moment; the functions `stock_parts_on`, `stock_part_set` keep their names and read the new table, so the six migrations and two files that use them do not change. 0244: a company that has it gets `begun` for batches and numbers, and each item with a mode gets its row there, counting from the beginning. Item rows need the release's own names of columns, so the first switch writes them, not the migration. The one-way rule of 0244 falls (later question 4 of the owner); until that yes nothing offers the end. Then both tables go.

## 6. The ending, and CHANGE-1

**One yes:** the plan asks `open` and names each thing. The yes takes the version's row alone, counts again, and writes `ending`; another number than the one that was read, and it asks anew. No new version.
**Then:** nothing new starts, what is open ends by its own buttons, and a page that finds `open` empty shows the part no more. That is asked once a request, only while a row says `ending`, and as "is there one?". When no company has the part, the next change leaves it out of the design. Putting away is never refused because something is open. RUN: one loan out, "Lend" refused, "Take back" saved, the other company begins the same part meanwhile, added again and all of it stands there.
**Together with CHANGE-1, by one line: who says that the thing is there?**

| | A company or an item has it: a **row** | A company **declared** it: a change (an approval, a price rule, stock by a line) |
|---|---|---|
| Ends by | `ending` in `part_rows` | `declareLiveChange` with `ends`: the same change with only its way back |
| Gives way | CHANGE-1: it sends `declareEnginePart` to the part's own two ways, and never writes a row | PARTS-2: no row for a declaration, no `finishes` for the 73 declared parts |
| Shared, written once | what is open, counted: a part whose things `under_way` (`0480`) counts names that sort as its `open`; CHANGE-1 slice 7 adds sorts there, and PARTS-2 reads them. The two sentences "nothing new begins" and "what is open can still be finished" | the same |

A part of the whole customer with something open ends the same way: its entry becomes "by company" and each company gets `ending`. So there is one ending for parts and one for declarations, and nothing has both.

## 7. The hard moments

- **A second company.** `company_set_up` gets one line: for each part by company it writes nothing, or `begun` for those that were ticked in the form. Nothing ticked: not there. In a customer without entries it has what the others have, as today; the form says so and leads to "only for these companies".
- **An archived company** keeps its rows; brought back it has what it had. **A merge of companies** does not exist. **A merge of items:** section 5.
- **An upgrade** writes no entry and no row, but the carry-over of section 5. A new part of ours by company comes with its entry and no row: it waits under "Add a part". The comparison of PARTS-1 slice 4 is made for each company.
- **Going back a version.** Never refused. Rows and `part_things` stay, so a company that has ended a part does not get it back, and one that never had it does not see it. RUN for a step back over another change; a step back over the entry itself: NOT RUN.
- **Two people in the same moment.** RUN, both ways: a press that is under way makes the ending wait, two seconds, then "Somebody is saving right now, press again"; a press that comes while the yes is being written waits, and is refused by the sentence. Without the lock that test falls (RUN: the late loan was saved). The ending takes nothing after the version's row, and a posting takes its stock first, so nobody waits in a circle (READ, `inventory-posting-service.ts:2250, 2302`).
- **What it costs others:** for that moment every write of the customer waits, in all its companies, as at a go-live. Under many presses at once: NOT CHECKED.
- **A long import or a bill run** goes on between two records and stops at the next one that would start something, with the sentence.
- **`chosen`:** a part with a start act (BOOKS-START-1) is there as "Finish adding" alone until that act is done.

## 8. The slices

Hours are of one build lane with its gates; the measure is PARTS-1's table (5 to 14 a slice). The names and signatures of section 2 are fixed here, so 2, 3 and 4 need not wait for 1 to be finished: each begins on them, and joins after 1.

| # | Slice, files | Tests | Controls (expected red) | Hours |
|---|---|---|---|---|
| 1 | ROWS. A migration: `part_rows`, `part_things`, `part_state`, `part_alone`, `part_row_add`, `thing_answers`, 0306 carried over; new `part-rows.ts`; `tenant-completeness.manifest.json`, `0486`'s list of what is erased | rows of two customers and two companies; oldest and newest; each state to each; carry-over of 0306, on, off, on again | *Companies apart:* a row of one never answers for the other, nor for another customer. *Permission:* a colleague, a robot, the login itself write none. *Migration:* a date and a pick list work as before | 7 |
| 2 | PRESS. New `part-press.ts`, `part-doors.ts`; one line in `module-runtime-interpreter.ts` (in the write, not in the parse), `write-fence.ts`, `semantic-operation-gateway.ts` (`#previewEligibility`), the SQL doors that share nothing (**a migration**) | each door on the made-up type; ending; two people, both ways; a retry of the same key; import, workflow, app | *Stock and money:* an act that starts, in the second of the ending, is not saved. *Companies apart:* the press of the company without | 10 |
| 3 | READS. `semantic-query-gateway.ts`, `engine-source-reads.ts` and its callers, `surface-runtime.ts` (menu, pages, the line "does not have"), new `part-reads.ts`, `agent` discovery | list, page over two companies, report, search, file, assistant, app; the number of statements with 1 row and 200 is the same | *Companies apart:* a box, list and figure of one never told in the other. *Permission:* a read of the states that fails refuses | 10 |
| 4 | FOLLOWED. New `item-followed.ts`; the 16 readers of section 5; `company-moves.ts` with **a migration** for two numbers a line; 0244 carried over by the switch | one item in two companies: receipt, slip, return, count, hold, booking, merge, move both ways and back, before and after the day | *Stock:* a line without a number after the day; a number where nobody follows; a posting dated before; a move leaves the sum the same. *Migration:* each item with a mode is followed as before | 14 |
| 5 | STATEMENT. `engine-parts.ts`, `parts-away*.ts`, the compiler step that writes `part_things`' source, `app-alone.ts`, `reversibility.ts` | the same bytes without an entry; `and`, `or`; each wrong registration refused | none | 6 |
| 6 | BEGIN, END. `engine-part-plan.ts`, `declare-engine-part.ts`, `release-activation-service.ts`, `customize-screen.ts`, `company_set_up`'s line, the boxes in `parseMutationInput`, the upgrade for each company | the yes and its numbers; a second company; a step back over the entry; an upgrade; `chosen` | *Money, stock:* another thing opened between reading and yes asks anew. *Permission:* only the companies named get a row. *Companies apart:* a new company has no row | 12 |
| 7 | CONDITIONS. The three readers of the limit, tax by company, the mark of a department | away and empty answer alike; ended and added again | *Money:* while it is there, over the limit is refused in the company that has it, and only there | 7 |

**At once, before PARTS-1 slices 2 and 3:** 1, 2, 3 and 4, on files of their own; four lanes. Meeting places: 2 and PARTS-1 slice 2 both touch the interpreter, one line there and the parse here; 2 and 3 each write one gateway. **5** after PARTS-1 slice 1. **6** after 1, 2, 5 and PARTS-1 slices 2 to 4 and COMPANY-2. **7** after 1 and 2. The longest way is 1, 2, 6. RESTATE-1 and COST-DAY-1 need 1 and 4 alone, not the rest: that shortens the longest path of the plan.
**Critical, one full run and one read:** 1, 2, 3, 4, 6, 7. **Closed until opened:** no part has a width until one is registered so, and beginning or ending waits for the installer's word, as 0306 does.

## 9. What the trial proved and taught

`part-rows-trial.test.ts` (made-up type, two own companies) and `part-day-trial.test.ts` (the shipped kernel, one shared item): both green. Red on purpose: `part_alone` without its lock. Both type checks green. In the trial the test says what a part consists of; `part_things` is not built.
- "Once a request" needs one answer kept for the request: the first try asked once for each read.
- An item in `ending` still took a new batch in, for the arrival is an act of another part. Hence no ending for an item, only a day.
- **Files left red by the trial, not run:** the snapshot of the database, the manifest of tables, the lists of migrations. The trial is not to be joined.

## 10. NOT CHECKED

A phone; the real sign-in; a real model of the assistant. Papers, reports, own code, search and an outside program with a part away in one company. A second customer in one database. Many presses at once against an ending. What the 92 functions and the acts without a fence each need: the list is slice 2's first work. The carry-over of 0244 on a real design. Stock in the books, and holds, with an item followed in one company alone. The hours. `scripts/check-records.sh` could not run: it asks for commits that this shallow copy does not have; these two documents claim no code.
