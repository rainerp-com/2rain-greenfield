# BULK-1: one change to many records, said once

Status: CODE FINAL, 29 December 2026: accepted at 15c6ae57c9; the one step after it is done and waits for its read. In the local demo only; behind the real sign-in it is closed.
CI tier: pull request

**Which blocks make this, and can a company build it without us?** One general job for any record type. The AI and a company's own button on a list describe it in the same words; it names an operation of the design, so it works on a type that was made this morning. The button is the one that exists (`tickedRows`): Customize adds, changes and takes it off.

## The read of 29 December (REVISE at e4f332c5e), and what became of each point

| | Cure | Test that was red |
|---|---|---|
| **B1** lines changed after the yes | the preview keeps one digest of all the yes was given to (lines and what belongs to them, the amount, the whole input of the review). It is compared in the transaction that writes, where every write takes its fence, with the record held so that no line can come. For every operation that goes one by one | `bulk-rest`: a bill of 900.00 and a line of 4,000.00, a line changed, taken off, another name; on a type a company made a tax, a discount, a customer; a line in the last moment. `bulk-agent`: purchase order, sales order, a stock document |
| **B2** done twice | "Go on with the rest" makes a job of exactly what was not done, read as it is now, with a yes of its own, once. Beside it "Put back what was done". The AI hears the same two ways | the design changes on the way: 140 prices, each raised once; asked again: refused |
| **B3** undo beside a piece | undo and rest refuse with the sentence while a record is held or was sent; no piece begins after a stop; a later undo takes what an earlier one did not get to | stop and undo in the middle of a piece; an undo stopped halfway |
| **S1** a publish in between | such a record waits for the next turn, none is lost | together and one by one |
| **S2** begun, told as failed | after the yes a fault is "it runs on"; after a restart the job is looked up by its key | a broken wait; an answer that was lost |
| **S3** words where jobs are closed | the AI is told only where they are open; there a plan has at most twelve steps again, as before | the words, both ways |

**The two rulings.** An owner sees which jobs run on the page of the company (whose, what kind of record, how many, how far, no value) and stops one: a part and a button from the general blocks, as the limits of the AI. Values are kept as long as a job can be put back, at most 90 days after it ended: one day after it was put back whole or when nothing of it can be put back, seven days for one that was only looked at. Then they go, a day's page of reasons with them; the counts stay.

**What I chose.** The rest leaves out what was *left as it is*: somebody else changed it, perhaps to the same end. It takes along what was refused, because nothing was done to it. A record that is no longer in the list is named, not dropped. An undo job compares no lines: it puts back fields of the record, at the revision that the job left. An invoice whose review refuses already at the preview stays in the job, and its turn says why, as before.

**The notes for the lane** (after the cures, in a merge commit of its own): AI-BASE-1 at `056a7c1d44`. One job is one deed of the sum, whole, before it starts, stopped or not; the card says "began", and that a rest counts again. A yes answers only the limits its card showed, also while the job runs. Tests in `agent-limits-amount`. Its two open faults (F1, F2) are not cured here. The brief of this run said not to merge another packet; the later notes asked for it.

## The second read (REVISE at 6792cf46cc), and what became of each point

| | Cure | Test |
|---|---|---|
| **N1** ten slips over one part: the first one posted, the others told "it was changed" | the two digests of the company's whole book of costs are left out of what is compared; all else is compared as before, in the transaction that writes. A slip that the kernel refuses because its neighbour was posted in between is reviewed again, and from then on one fewer goes beside it. After ten times it says that other goods kept being booked | `document-stock-valued`: ten slips done, an eleventh that got a line left and named; a neighbour posted between review and write |
| **N2** the rest did not say what it leaves out | the page and the AI say it with the number: "3 that were left as they are stay so and are not in it" | `bulk-rest`, `bulk-change` |
| **N3** a paused job kept its values for ever | the worker's function stops a job that was paused for 90 days without a break; then its time runs. The page of a paused job says so | `bulk-rest`: not on day 89, on day 90, a new pause counts anew |
| Small: a writer that tries again after a deadlock | both ask `whileItStillRests` again; the stock slip also when it goes again because a linked record changed | `document-stock-valued`, both writers; a control |
| Small: the owner's table | the chat and the history of a record are named | |
| Small: a line that belongs to a line | **nothing was built, because there is none.** No release can hold one: `normalize.ts` refuses it (`CANON_RELATION_PARENT_TOPOLOGY_INVALID`), and Customize says "A line table cannot have its own line table". A lock for it could never run or be tested. Whoever allows such lines one day lets their writer hold the record too | |

## The two small steps after the third read (ACCEPT at 8cfc6830b5)

**1. One by one, in the order of the moment that is posted by.** The stock engine refuses a slip dated before one of the same part that was already posted. So a job goes by that moment, then by id.

- **Where the moment comes from:** the operation's own declaration (`postsBy`): the role `effectiveAt` or `date` of a posted document, or the document date of an item that is issued. No type and no field is named. Any other operation declares none and stays in the order of the ids. For the shipped count and stock movement see the last step below.
- **Fixed when the job is gathered**, as a number of its own beside each record. The order of the ids stays for all that is shown. The server reads the date itself, because who may post a slip may not always see it; the number is in no answer. What cannot be hidden: whoever watches a running job sees which records are done first.
- **Where three go beside each other:** only records of the *same* moment do. The next moment begins when all of the earlier one have ended. When two do the same job at once (a page and the worker), the database gives nothing out while a record of an earlier moment is with somebody else. If an answer was lost, nothing later goes until it is known, two minutes at most.
- **The rest** is gathered anew and has the same order. **Undo** goes the other way round; no operation that posts can be undone by a job today, so that is tested on the database function alone.
- A record without the date goes last. One that is refused for another reason does not hold up those after it.

| Real PostgreSQL, stock with costs | Before | After |
|---|---|---|
| 20 slips of one part on 20 days, worst order of ids | 1 done, 19 refused | 20 done, in the order of their days |
| 200 slips of 40 parts on 5 days, worst order of ids | 40 done, 160 refused, 11 s | 200 done, 44 s |
| the same 200, where the ids happen to be in the right order | 200 done, 35 and 38 s | 200 done, 41 s |

So it is about a tenth slower than three beside each other with luck: slips stood in each other's way before too, by the company's one book of costs. Invoices of many days: measured in the last step below.

**2. The two true reasons.** A slip whose review cannot be read is tried once and says "Its review could not be read, so nothing was done to it: it has no lines, or it is no longer in the state for this." A running job of somebody who no longer works in the company is paused by the worker's function with that reason, so its 90 days run; the owner's list says it, and whoever comes back goes on where it was.

**Tests:** `document-stock-valued` (twenty slips; the review that cannot be read), `bulk-rest` (bills by their day, the rest, two at once, a lost answer, no day, one day beside each other; undo; somebody who left), `bulk-change` (the declaration). Seen red: the twenty slips before the cure; two at once with the condition of the database taken out; both reasons with their cure taken out. The 200 slips were measured by hand and are no test.

**What ran:** whole files on real PostgreSQL: `document-stock-valued` 8, `bulk-rest` 15, `bulk-jobs` 16 (3,000 records: 7.9 ms each; one by one 19 ms, as before), `bulk-agent` 12, `bulk-list` 4; unit `bulk-change` 9. Types of the whole project, eslint and prettier on touched files, `regen-shared --check`, `check-expected-red`; the database picture was made anew. Not run: the controls, the other files.

## The one step after the fourth read (ACCEPT at 15c6ae57c9)

**1. The shipped stock operations say by which moment they post.** The stock engine has one list of its own operations (`inventory-legacy-routes.json`, read by the compiler, the runtime and the database side). Each that books by a date now names it there (`postsBy`); every posting engine can, and the job asks the engines, no type. A movement (adjustment, transfer): its date and time. A count: the moment it was counted.

- **Not in the design itself, and why:** a company's own document says it in the operation, with a role. The same key on a shipped operation would change the design and every fingerprint of it, need a new reader number, and meet BUILT-IN-OUT-1, which replaces that design. In the engine's list it also holds at once for designs that are published already.
- **The built-in receipt and shipment** are left as they are: they go away with BUILT-IN-OUT-1.
- **An operation without a date of its own:** of what the design ships with after that packet, none that books something is left without one (a unit test lists all three that book: movement, count, journal draft). So no sentence was added to the review of a job; there is no case in which anybody could read it.

**2. By hand and as a test, on the shipped operations, the last day with the lowest id** (`bulk-stock-days`):

| Twenty of one item on twenty days | Before | After |
|---|---|---|
| transfers of one piece, to and fro, in the books | 1 done, 19 refused | 20 done; 1 on hand, CAD 33.33, the account the same, and 0.00 after it is taken |
| counts of one shelf, nothing missing, outside the books | not run | 20 done; 20 on hand, CAD 200.00 |
| counts of one shelf, one of 20 missing, all read before any was posted, outside the books | **20 done, 0 on hand: the one piece was taken off twenty times** (18 and 19 times in other runs, because three go beside each other) | 1 done, 19 on hand, CAD 190.00; 19 say "review the count again" |

The last row is a fault that nobody was told of, so it has a control.

**3. 500 invoices of a company's own type**, one line each: on 30 days 39.0 s; on one day 36.7 and 39.3 s. No slower: those of one day still go three beside each other. Measured by hand, no test.

**4. From the read:** the sentence of a review that cannot be read (above); "no longer works in this company" is asked again when it is shown, so it is gone once the person is back (`bulk-rest`); an index on what is `begun`. For the second, one more function that nobody can call, `bulk_job_left`; the worker's function asks it too, in place of its own copy.

**What ran**, whole files on real PostgreSQL, all green: `bulk-stock-days` 2, `bulk-rest` 15, `bulk-jobs` 16 (3,000 records: 5.6 ms each), `bulk-agent` 12, `document-stock-valued` with `count-books-together` 16, `transfer-in-books` with `bulk-list` 11. Unit, compiler and architecture files that touch it: 64. Types of the whole project, eslint and prettier on touched files, `regen-shared --check`, `check-expected-red`, `check:schema` with the picture made anew. The new control was seen red and put back by the official runner. Not run: the other ten controls, the other files; `check-records.sh` cannot run here, because this clone has no older history. BUILT-IN-OUT-1 is not merged here; its design was read.

**Limits**
- **Between two jobs there is no order.** Receipts of 1 to 5 May are posted first; an issue of 2 May in a second job is then refused, and named.
- **Two counts of one shelf in two jobs, or by hand, the later one first: the difference is booked twice, without a word, in a company that does not keep its stock in the books** (until COUNT-ORDER-1). For example Tuesday's count is posted, then Monday's, one piece missing in both: two pieces are taken off. Inside one job it cannot happen. In the books a count is posted on the day of the yes, not on the moment it was counted.
- **Adjustments and counts of a company that keeps its stock in the books cannot be posted by a job**: each is refused with "Nobody has read yet what this would book", since a person reads its figures first. That was so before and is not a matter of order. Transfers can.

## For the owner: everything new in the database (migration `0408_bulk_jobs.sql`)

**Joined: the list that counts now is "FOR THE OWNER" in [AI-JOIN-1](AI-JOIN-1.md); this one stays as it was read.**

Two new tables. No login can read or write them directly. No new login, role, permission or right on a table.

| Table | What is really in it |
|---|---|
| `bulk_jobs` | one row for each job: whose, which company, the operation, the search and filters, the ticked records, the new values or the sum they come from, how far it is, why it waits, and what an AI said when it began |
| `bulk_job_records` | one row for each record: its name, the revision seen, its place in the order of posting (a number, no date), old values, new values, a digest of its lines and amount, what became of it and why. Nobody but that person can read it, the owner neither. **The values go when the job can no longer be put back, at most 90 days after it ended.** A job that stays paused is stopped after 90 days, and then its time begins to run |

**Two other places keep values as they always do:** a chat with the AI keeps its five examples, with old and new values, as long as the chat is there; and the history of each record keeps the old and the new value of every change.

Fourteen functions can be called, thirteen by the pages and one by the worker. An AI employee, an automation and a robot are refused in all of them:

| Function | In plain words |
|---|---|
| `bulk_job_make`, `bulk_job_gather`, `bulk_job_show` | puts a job together, also the rest of a stopped one; it changes nothing yet |
| `bulk_job_turn` | the one yes (the same yes twice counts once), pause, go on, stop |
| `bulk_job_take`, `bulk_job_mark` | gives out the next records, **since the third read** in the order of posting, and writes down what became of them |
| `bulk_job_undo` | makes the job that puts another one back; it refuses while the last piece is ending |
| `bulk_job_look`, `bulk_jobs_mine`, `bulk_job_rows`, `bulk_job_reasons` | how far it is, my jobs, examples and what was not done, counted reasons |
| **new:** `bulk_jobs_company` | for an owner of the business alone: which jobs run in the company, whose, with what operation, how many and how far. No value, no search, no record. **Changed after the fourth read:** that its person left is told only while it is so |
| **new:** `bulk_job_company_stop` | for an owner of the business alone: stops one of them. What was done stays done |
| `bulk_jobs_due` (worker only) | which jobs run, whose, in which company; not what they do. **Changed after the second read:** each time it also stops one job that was paused for 90 days, and empties one job whose time is over. **Changed after the third read:** and it pauses the jobs of whoever no longer works in the company |

They write down a job, they never change a business record: that is done by the ordinary door, as that person. Taking the right away pauses the job. Four more functions can be called by nobody: `bulk_job_of` (whose job is it), `bulk_job_left` (**new after the fourth read:** whether its person no longer works there), `bulk_job_said`, `bulk_job_kept` (what was meant and done never changes, also for the installer, until its time is over; **changed after the second read:** it also sets the 90 days when a job is paused). The number was 0400; since AI-JOIN-1 it is 0408.

## WHAT OTHERS MAY USE

`runtime.bulkJobs` (`packages/postgres-provider/src/bulk-jobs.ts`), `null` outside the local demo.

| Call | What it does |
|---|---|
| `prepare(view, company, description)` | finds the records, works out each new value, keeps all of it, changes nothing. Gives the number, five examples, what is left out and why, the amounts together |
| `begin(view, company, jobId, key, deed?)` | the one yes. The same key again begins nothing. `deed`: an AI begins it, and what it says of it; without one the history says a person did it |
| `advance(view, company, jobId, milliseconds)` | does the next pieces, as this person. Safe by several at once and after a break. The worker does it too |
| `turn(..., 'pause' \| 'goOn' \| 'stop')`, `undo`, `rest`, `look`, `mine`, `records`, `reasons`, `ofCompany` | the buttons, how far it is, the lists of what was not done; what an owner is told |

Two more that others may use: `whileItStillRests` (`write-fence.ts`), a condition of a yes that is asked in the transaction that writes, whichever writer opens it; `linesSeen` (`lines-seen.ts`), whether anything about the lines of a record changed.

A **description** (`packages/canonical-model/src/bulk-change.ts`) is `{operationId, queryId, list, recordIds?, change, arguments?}`. `list` is the request of the list itself, so every filter a list has works. `change` is `{fieldId: {"set": value}}` or `{"work": expression}`, in the expression language of calculated fields.

- **More formulas:** a term that `parseTerm` and `evaluateDerivedField` (`line-totals.ts`) know works here at once. Nothing is to be added here. A value of a linked record is refused: a list has only the record's own values.
- **Excel in:** other values for each row are no job of this kind. For speed use `withRecordWriterChildRequest(view, run, 'once')`: it halves the time of a row and asks the rights again before each. Use `writableBulkValue` where a value that was read is written again. To go through a whole list use `afterRecordId` in the list request, not pages.

## Rules I chose

1. **What was shown is what is done.** The records are fixed at the preview, each with its revision. One that anybody changed since, for whatever reason, is left as it is and named, also when it would still fit the filter. One that no longer fits because of its own values has changed. One that no longer fits because of something else (a linked record, a new day) is done: it was shown.
2. **Many together** only for a plain edit of a record's own fields: no yes, no money, no stock, no status. Up to 50 in one transaction, at most a second long, two beside each other. All else goes one by one, three beside each other (of one moment, where the operation posts by one), each under its own key. What the many do not take goes one by one too, so the ordinary door says why.
3. **Rights** are read from the database again before every record, not only for each piece. Ten refusals in a row pause the job: the right is gone.
4. **The AI's limits** are asked with "many at once", the kind of the operation and all amounts together, which is one deed of the sum of its chat. In two currencies, or where neither the operation nor its review says an amount, a limit above an amount asks: too often, never too seldom. A job begun by a person's own button asks no limit of the AI and is not in the sum. **A limit set while the job runs stops the rest of it**: it is asked before every piece, after a pause and after a restart. One for "when nobody is there" is asked when the job begins. A limit on a type holds for its lines.
5. **What the yes was given to is looked at again** at each record's turn, in the transaction that writes. What changed is left as it is and named.
6. **Undo** is for changed fields. It is a job of its own, with its own preview. A status, an archive or a booking is not put back by it. It can be begun again for what it did not get to.
7. **The cap of twelve steps is gone** where jobs are open. A plan may have as many as the work needs.

## What I kept and what I changed in the work I took over

Kept: the two tables, the way pieces are taken and marked in the transaction that changes them, the AI's words for a selection, the worker. Changed, each found by a test or by reading:

- **Undo failed for every amount.** A price is read as `100.000000000000000000` and that form cannot be written. Old values, copied values and moments are now kept in the form in which they are written; tested with every kind of field a company can make.
- `10` over `10.00` counted as a change. It is none.
- The history said "the AI" also when a person pressed. The job now knows who began it.
- A leftover handed the program's database connections to everybody who had the runtime. Taken out, with the measuring script.
- It was open behind the real sign-in. It is closed there now, like the kept chats, until its own review.
- 35 ms a record, now about 7: see Speed. A list was read by page number, so 30,000 records would have taken many minutes only to look.
- Records that Undo cannot put back were left out in silence. They are named.

## Speed

Measured in the cloud sandbox (4 cores), real PostgreSQL and the real gateway:

| | Aim | Quiet machine | Four test files at once |
|---|---|---|---|
| 1,000 ordinary changes | under 10 s | **7.5 s** | about 17 s |
| 3,000 ordinary changes | | 23 to 29 s | 50 s |
| preview of 3,000 | under 3 s | **1.3 s** | 1.5 s |
| one by one, a status | | 16 to 21 ms each | 32 ms each |

**Where the time went.** At first 34 ms a record: 17 of them ten questions about rights, asked one at a time. Now the rights of a record are read once, and only if the version of the policy moved since the record before. The list of queries was written out anew for each record (1.7 ms); now once. Two pieces run beside each other, because the program mostly waits. **Where it goes now:** 23 statements for each record, 11 ms in all: the change itself, its history, its event, its receipt and the checks of who is asking. Fewer would mean writing many records in one statement, past the ordinary door, so I stopped here.

## The button on a list

Under a list with a company's button over ticked rows, the bar has the same button once more: "Reprice: all 140 that match". It asks what the button asks, once for all: becomes, up or down by a percent or an amount, a date later or earlier. Then the number, examples with old and new values, what is left out and why, one yes; then how far it is, with Look again, Pause, Stop and Put it back; where it ended early, "Go on with the rest" and "Put back what was done". This person's jobs of the last day stand under the list.

**Only for buttons that change fields and are done row by row.** A button that says "all rows or none" cannot be kept for any number. A button that moves a status warns on its page of things the engine does not know yet (money held, work not billed), so all that match would be a weaker check: it stays with the ticked rows. The AI can do a status for many: a record with a warning is left out, with the words.

## Tests

On real PostgreSQL and the real gateway, with types a company made, a scripted model and invented names.

- `test/postgres/bulk-jobs.test.ts`: **both doors leave the same behind**, compared row by row over every table of the database, for a built-in type and a company's own (the only thing more is one line of the batch writer for each transaction); 3,000 records; the whole process killed at eight moments of the many together and at three of the one by one, nothing twice; two jobs over the same records; one that cannot does not stop the others; pause, go on, stop; undo with some changed since; a right taken away while it runs, and between two records of one transaction; the AI's limits set while it runs, asked again after a pause and by another process; amounts added up and looked at again; every kind of field; only what this person sees; another company untouched.
- `test/postgres/bulk-agent.test.ts`: the AI's whole way: as many calls of the model for 3 records as for 60; undo by one word; a limit that asks, with number and examples, answered no and yes; orders released; invoices issued, one of them impossible, and not a second time; three claims that together are above a limit though none is; a limit on a type and its lines; fifteen steps in one plan; the worker goes on alone.
- `test/postgres/bulk-list.test.ts`: the button by clicking, in a browser.
- `test/unit/bulk-change.test.ts`: the values and the AI's words.
- `test/postgres/bulk-rest.test.ts` (new): the cures B1 to B3 and S1, the two rulings, on the running application with a bill and two more types a company made; the owner's list and button by their pages.
- **Controls** (`test/evidence/BULK-1.expected-red.json`), eleven; the eleventh is of the last step. The tenth is of the second read: a slip written again after a deadlock is asked again. Of the nine, four are new: lines changed since the yes; the rest holds only what was not done; undo beside a piece; an owner alone. Two were pointed at the new code: a limit after the start, an amount changed by a line. The six new or changed ones, and "what was sent is not sent again", were seen red for their own reason and put back by the official runner; the other two stand on lines that did not change.

**What ran on the merged tree.** Types of the whole project; eslint and prettier on touched files; `regen-shared --check`; `check-expected-red`; the database picture made anew. PostgreSQL: `bulk-rest` 11, `bulk-agent` 11, `agent-limits-amount` 18, `agent-run-worker` 25, `agent-run-store` 11, `ai-limits-button` 4, `bulk-jobs` 15 (there with 300 records in place of 3,000). On the cures before the merge: `bulk-jobs` with 3,000 and `bulk-list` 3. `test/agent` 111; all 54 files of architecture; the 327 unit, integration and compiler files that touch what changed. Not run: the other unit files and the browser specs.

**What ran after the second read** (whole files, real PostgreSQL): `document-stock-valued` 6, `bulk-rest` 12, `bulk-agent` 12, `bulk-jobs` 16 with 3,000 records, `bulk-list` 4, `direct-delivery-doors` 11; unit `bulk-change`, `direct-delivery`, `agent-run-rights` 28. Types of the whole project (a first run named three lines of two passkey helpers that nobody touched here; two later runs were clean), eslint and prettier on touched files, `check:schema`, `regen-shared --check`, `check-expected-red`. The new control was seen red and put back by the official runner. Taken out by hand, each cure of N1 turned both slip tests red. Not run: `document-stock-issue`, the files of the stock count, the other nine controls, architecture.

**Red on the way, and mended.** The pin of what a customer is offered (`company-rule`): red since the two acts for the limits came with AI-BASE-1. Compared with main as a whole: three buttons and two parts are new, nothing else differs, so it was taken again. The shards had a gap at 851 since that lane renumbered; the new file stands there. Two types in `agent-run-store.test.ts` of AI-BASE-1. The two budgets for compile time refuse to measure beside other work; alone they are green.

**Cannot run here.** No Docker: `dependency-boundaries` (the three tests of the matrix guard) and `repository-hygiene` ("matrix lock and legacy-process waits"). The sandbox is root: `test-lock-observability` ("cannot record its lease").

## Test it yourself (local demo, `pnpm dev`)

1. Customize, "Add a button", a list of yours, "over the ticked rows"; "Change fields", "The others are done: each row by itself", ask for a price once.
2. Open the list, search for something, tick one row. Beside your button stands the same one for "all … that match". Press it, choose "goes up by, in percent", 5.
3. Read the number and the examples, confirm, then "Put it back".
4. The page of your company, as its owner: "Changes to many records" shows what runs. Customize puts the button "Stop this change" there.
5. Tell the assistant: "raise the price of all parts with BOLT in their name by five percent", then "undo that".

## Not proven, and what is left

- **All that match for a status**, see above: the warnings of the page have to move into the engine first. This is the next step.
- **Copying another field** is in the engine and the AI's words, not in the form of the button.
- **An AI employee** cannot begin a job: the database takes a person's own job only.
- **A step of a workflow** cannot use it yet, for the same reason: it has no person present.
- **Behind the real sign-in** it is closed. While nobody is signed in nothing says as whom it acts.
- **No real AI** used the words; only a scripted one did.
- **The page of the rest by clicking in a browser**: its buttons were pressed by their forms, over HTTP.
- **S4 to S10 of the read** are not cured here, but for S4 (no line can come between the look and the write), S5 (what a missing right refused is in the rest) and S6 (what a dead server left is looked up at undo and rest).
- A server that dies while it does one record by itself: another one looks that record up after two minutes.
- `fresh-tenant-full-replay-schema.snapshot.json` is made when it lands, after the number is final.
- **Reading an amount that is worked out from lines** takes one read for each record, because no list has it: a preview of thousands of such documents takes longer than the figures above. Not measured.
- **It holds AI-BASE-1 up to `056a7c1d44`.** When its F1 comes, the added kind of money goes through `kindsOf`, and a job gets it in `#factsOf` as every deed.
- **Shards and the migration number** are provisional.
