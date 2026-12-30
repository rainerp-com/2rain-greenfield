# BILL-IN-1: a paper that arrives becomes a draft with all its lines

Status: CODE FINAL, slice D last (its second code read REVISE at cfe356769f: the one condition is in; the first at f4f42c866b: the one must and shoulds 1 to 4 are in; A, B and C are ACCEPTED at 9b5bcb8122; the design of D read REVISE at 9d266ca7f6, its five musts, rulings and shoulds are in; design read REVISE at a32f6dd7e8, its nine musts and the rulings of 2b24aa19b0 are in this text)
CI tier: pull request
Branch `packet/BILL-IN-1` from `packet/MAIL-2` a4a29c2b14, with main b4d5630f7b and `packet/LINES-AT-ONCE-1` 50067b7a0 (accepted, joined in BATCH-290) merged. Critical: outside content, money, rights, once only, two migrations (0413, 0414). Invented names only.

**A company adds this by** a workflow "when an email or a file arrives, read it into …" for any record type it names, **sees then** drafts with every line filled, what is doubtful marked, and what was refused with its reason, **and without it** nothing is read.

**RULE ZERO. Which blocks make this, and can a company build it without us?** "Fill from file", widened to lines; the workflow (`saveWorkflow`), one more call for its body; the one writer of a record with its lines (`record-with-lines.ts`); one more source in `engine-sources.ts`. Yes, on types it made itself. No page, no change kind, no second reader or writer. No code names a bill, a supplier or a tax.

## Slice D: a file that is handed in starts a workflow
**For the owner: once a company turns this on, a photo that anybody with the right to add a file puts on that kind of record goes to the AI service without a further press, and it is opened with the rights of the person whose start it is, not of the one who handed it in.** Everything stays closed: no deployment brings a reader, and where people sign in for real no such start can be set, begun or run.

**Which blocks, and can a company build it without us?** The files field with "Take photo" that every type can have; the starts of workflows, one more beside "when an email comes in"; the list of clocks; `sdk.readPaper`. Yes: it makes a type of its own ("Handed in", say) with a files field, and a workflow. No page, no new button, no second reader. No code names a type, a field or a kind of paper.

**What a person does.** They open that record on the phone, press "Take photo", save. The photo is a file of that record, checked as every file is. The workflow reads it into the type that was approved: the same draft, marks, doubts and limits as an email's, and the same waiting for a person.

| New for a login, a right or a table (no new login, role or right) | Login | In plain words |
|---|---|---|
| table `platform.file_starts` | none directly | Which file was handed in, for which workflow, and what became of it |
| `workflow_definitions`: no new column. Type and field stand in the two columns that dates use, which are already in the digest and in what is approved (tested) | - | Which type and field a file has to be put on is part of what somebody said yes to |
| a column on the run and one on `file_readings` (which may now have no email) | - | Which file began this run, and which file was read |
| a trigger on `document_versions` | none; it runs with every file that is put on a record | When a person puts a file on a record, it is noted at once which workflows begin with it. It refuses nobody's Save |
| `platform.file_start_put` | `north_star_runtime`, writes | A person says that a workflow may begin with handed-in files, or lets their own go on. Only who may set clocks and may open those files |
| `platform.file_start_next`, `platform.file_start_failed` | `north_star_workflow_worker`, writes | The next file whose turn it is, within the limits; and one whose start failed, five times at most |
| `platform.file_of_run` | `north_star_workflow_worker`, reads | Whether a run may still have the file it began with, asked anew before each step |
| `north_star_internal.file_kept_from`, `file_opened_by`, `file_by_person`, `file_starts_it`, and the checks when a start is set and when a run is made | no login may call them | Is the file still there, and may the person whose start it is still open it |
| `north_star_internal.start_lane_full` | no login may call it | Has this workflow enough under way in this company, by files or by mail |
| changed: `mail_start_next` | as today | Mail and files share one part of the starts; a workflow that is full in a company is passed over, and the others take turns |
| changed: `workflow_record_trigger_scope`, `workflow_lock_runnable_effect`, `workflow_standing` | as today | The run knows its file; the last look before a write asks for it; the list of clocks shows this start |
| changed: `paper_call`, `file_reading_begin`, `file_readings_kept`, `file_readings_read` | as today | A paper may come from a file that was handed in; its row is shown only as below |

| Question | Answer |
|---|---|
| The start | `{ kind: 'file', triggerVersion: 'v1', recordTypeId, fieldId }`. Nothing begins until somebody presses "Let it begin" on the list of clocks: the button that chooses a mailbox, with a wider name. Pausing, ending and "whose start it is" are START-1's. The list says how many files wait and of how many nothing was made |
| Who may hand in | Whoever may add a file to that field. They get no right by it, and see nothing of what is made |
| Whose rights | The person whose start it is, cut to what was approved; the robot writes. **Asked in five places**: when the start is set, at its turn, before each step, when the bytes are opened, and at the last look before the write. A right that is lost: the run stands still and says so; before its turn: "noRight", and the start stays |
| A file taken off, or its record archived | At its turn: nothing starts. After it: it is not read. Between the answer and the draft: no draft |
| What starts nothing | A paper made here; a file of an account that is not of the staff, or of a robot (so a draft that gets its own file starts nothing); a file that was there before the start |
| A type that all companies share | The compiler refuses it in words; the database asks the company at the row and again at the run |
| A sender field in the grant | Refused by the compiler: nobody sent it. So there is no mark about a sender |
| Once | One row for each file and workflow, in the transaction of the press; the run and its mark in one transaction, with a key behind them |
| The same photo twice | One draft: the same bytes for the same type in this company are "there", also when they came by email. Another photo OF the same paper has other bytes: `noOther` refuses it, or it gets the doubt "another with the same date and total" |
| Limits | One share with mail (300 starts an hour, or what a mailbox was given; 100 running; 5,000 open), of which files alone have at most 100 and 50; files are asked first. **Whose turn:** below. Papers a day count for each workflow and type; the part of the monthly limit is one for all papers |
| Who reads the list "Papers that were read" | All of a row: who may open that very file AND may see the files of the type it was read into. Everybody else only through the record that was made, with the fixed sentences |
| Known | A photo counts twice in the 100 MB of files, once on each record. HEIC is refused with the reason. Several photos are several papers. A file put on by a customer's page starts nothing |

**The code read of f4f42c866b (one must).** One busy workflow kept every other one waiting, in every company. Now a lane is a workflow AND a company. It is passed over when it has ten runs under way, when a paper of one of them waits for its day or for the month's limit, or when 500 are open. A paper that waits for the reader is one of the ten and no more (the read of cfe356769f): the service may have failed on this one file, and the next is read at once; a reader that is really away gathers ten runs. The lanes take turns: fewest starts of the last hour first, then the oldest file. The totals (50, 100, the share with mail) stay. **Mail had the same fault and is cured by the same question**; a lane there is a workflow at a mailbox, which has one company. So one workflow has ten emails under way in a company where it had a hundred; the rest wait their turn. 0067's 120 starts an hour still count for a workflow in all companies together.
**Shoulds 1 to 4 of that read.** (1) A run by a file is told only to who may stop runs or whose start it is. (2) Its picture says "A file that is handed in starts it.", and a reading says "It read a file." (for mail too). (3) Whoever's start it is may not open that very record: the run stands still and says so, no silent refusal. (4) The list of clocks counts files that started nothing by the reason, also those of a start that ended or was replaced, and when no start is left.
**Known, from that read:** should 5 (the question about the person is asked anew for each file, not once for a lane), 6 (the trigger asks about the person before it looks for a start), 7 (some refusals rest on reading, not on a test) and 8 (504 and 408 count as free; to decide with the service). Left by this cure: five lanes that all wait for a limit, with ten runs each, still fill the 50; ten papers of one workflow that the reader keeps failing on hold up that workflow in that company, no other, until they are given up (some fifteen hours). From the second read, not taken because neither is a line or two: its should 1 (runs that only wait for a limit still count in the 50 and the 100) and 2 (a start that fails every time keeps its turn until it is given up after five).

**Run for the last round (after the read of cfe356769f):** on PostgreSQL `workflow-file-starts` 18 (one new: a photo that the reader fails on waits six hours, the next one of the same workflow becomes a draft at once, and the first still counts among the ten), `workflow-mail` 11, `workflow-papers` 18; `check:schema`, both type checks, eslint and prettier on what was touched, `regen-shared --check`, the check of all controls, and three files that read the schema. One new control, `file-reader-away-holds-none`; it and `file-lane-passed-over` (which now also breaks the new test) ran red and were restored; the others were not run again. The schema snapshot was taken anew: one function. **Red before this round too:** `role-shared-tables`: `file_readings` names a record and has no answer there yet. For the join.
**Run for the round before:** on PostgreSQL `workflow-file-starts` 17 (two new), `workflow-mail` 11 (the flood now also asks that another workflow starts beside it), `workflow-papers`, `workflow-told-doors`, `workflow-query-told`, `workflow-words-kept`, `mail-received-lists`, `workflow-clock`, `workflow-clock-each`; the unit files that name a changed part; the architecture files but `test-lock-observability`; both type checks, eslint, prettier, `regen-shared --check`, `check-expected-red`, `check:schema`. Two new controls, `file-lane-passed-over` and `mail-lane-passed-over`, ran red and were restored; so were `file-share-with-mail` and MAIL-2's `mail2-over-its-share`, whose test changed because one workflow alone no longer fills the share. The other controls were not run again. Red as before: the six database shards over their time, four tests that need a real Docker.
**Not checked:** the whole suites; how long the new question takes with thousands of files; should 3 with a real rule for one's own records (the test puts the empty answer of such a read in its place).
**Next:** nothing; it waits for the look at this one condition and its test. Everything stays closed.

**The three shoulds of the read of 9b5bcb8122:** "Take photo" is off while a file is read; a longer name that does not hold ours (a street in our address) is a doubt; a call that broke off counts, unless the service was never reached or answered with an error.

**Tests of D:** `test/postgres/workflow-file-starts.test.ts` 15 (trays of reeds, which no code names; two companies); in `test/unit/workflow-papers.test.ts` the refusals of the compiler and what is free of charge. Seven controls.

**Run on the tree of D:** on PostgreSQL `workflow-file-starts` 15, `workflow-papers` 18, `paper-form-clicks` 9 (a phone's screen), `workflow-mail` 11, `mail-received-lists` 7, `workflow-clock` 43, `workflow-clock-each` 15, `document-form-staging` 28, `document-attachments` 26, `customer-link-uploads` 1, `file-off` 14; `workflow-flow` and `workflow-host`; the 122 unit, compiler and web files that name a changed part; the architecture files but `test-lock-observability`; both type checks, eslint, prettier, `regen-shared --check`, `check-expected-red`, `check:schema`. The seven new controls ran red and restored, and so did the two older ones whose line moved (the sender, the sister company); the other fourteen were not run again.
**Red here, not by D:** `company-rule` (the same two pins, `prompt` and `targets`, as at 9b5bcb8122; the two that the new start changes are taken anew); `pack-postgres-shards` and the six database shards over their time (as before D); four tests that need a real Docker; `merge-points-at`: twelve tables of MAIL-1, MAIL-2 and START-1 have no answer yet (ours have theirs). For the join.
**Decided here:** the start has no eval case (a dated exception, as the clock and mail have); "Choose the mailbox" is called "Let it begin", for it is one button for both.
**Not checked:** a phone in a hand; a real AI service; the whole suites; five thousand files at once (seventy).
**Test it yourself (3 minutes):** `test/postgres/workflow-file-starts.test.ts`, with the recipe of BLOCKS-ROUND.

## For the owner: nothing lands before your yes
**In plain words: once a company turns this on, papers that strangers send go to the AI service without anybody pressing a button.** Slice A does not do that: there a person chooses the file.

| Slice | What | Login | Does | Asks inside | In plain words |
|---|---|---|---|---|---|
| A | nothing new | - | - | - | A form with lines can be filled from a file, in the local demo only |
| B | table `platform.file_readings` | none directly | - | - | Which file was read, as what, what the AI answered, what came of it and why |
| B | `platform.file_reading_begin`, `_answered`, `_settle` | `north_star_runtime` | write | `_begin`, `_settle`: the run is under way, this is its own call, in its company, by its robot or whose start it is. **`_answered`: whoever holds the number of the call; it is not asked who it is, nor whether the run still goes on** | May the reader be asked now; what it answered, once; what became of it, once |
| B | the purpose `paper` of the monthly limit for the assistant (0279), with a share and a number a day | `north_star_runtime` | writes | what was approved with the workflow; the limit of the company | Papers that come by themselves cost money. They cannot use up what people have for their own questions |
| B | the look at a bank field and at the address of a sender: no function of its own, the program reads those tables | `north_star_module_runtime` | reads | customer, company and the field that was approved; **not whether this person may read the field** | The run learns "the same", "another" or "none" of an account number, never the number |
| B | the look for the one line of an order or arrival that fits, the same way | `north_star_module_runtime` | reads | the customer, and that record; not whether this person may read its lines. The writer asks whether the run may link to it | The draft's line finds its order line |
| B | the names of all companies of this customer, the same way | `north_star_module_runtime` | reads | the customer | A paper for a sister company makes no draft here; her name is told to nobody |
| B | one step of a workflow makes a record WITH up to 500 lines | `north_star_runtime` | writes | the right to add that type and its lines; each create proven at the approval | New in kind: until now one step made one record |
| B | the file check, for the program that runs workflows | `north_star_document_scanner` | writes | the bytes that were staged | **A second login for that program** |
| B | the question "is it here already?": no function of its own either | `north_star_module_runtime` | reads | as `noOther` today | It sees papers the run may not read, and then says only that there is one |
| B | a robot puts a file on a record (0136's functions, unchanged) | `north_star_runtime`, `north_star_document_scanner` | writes | the right to add a record of that type, and to add files to it; without it the draft is made and says so | New in kind: until now only a person did |
| B | `platform.mail_in_file` (exists, unchanged) | `north_star_runtime` | reads | `mail_may_read` for whose start it is; the step itself: only the email that began this run | A run opens the files of its one email |
| C | `north_star_internal.file_readings_read` | `north_star_module_runtime` | reads | section 5 | The list of what was read |
| C | `platform.file_readings_blank` | `north_star_workflow_worker` | writes | nothing but its age | The words of a paper go after a year |
| C | a trigger on `mail_received` | - | writes | that the words of that email were taken away | They go with the words of its email, at once |
| later | confirming a marked value; clearing the bank doubt, by name and with a reason | `north_star_runtime` | writes | the right to change that record | Somebody says "I looked at it" |

## What the merges had to decide
Migrations of START-1, MAIL-1, MAIL-2 stand at 0408 to 0412, their readers at 293 and 294 (by the scripts). `workflowTriggerDrafterLines` has main's "old start" after the clock's views: one test call follows. The pinned words of the drafter and the schema snapshot were taken anew. The migration of slice B stands at 0413 (0431 is meant; the loader refuses a gap).

## 1. Slice A, BUILT: lines in "Fill from file", a person's press
- **One core** for a press and a workflow: `readPaper` and `admitPaper` (`file-lines.ts`). Each value of a line is admitted by the rule of a field. A line that cannot be read stands empty with its reason; one that cannot be placed, and a row of a sheet nobody took, are named. A cut-off answer is a refusal, never a paper with fewer lines.
- **What a type can take** comes from its own design (`paper-record.ts`): fields, links, kinds of lines, and the figures it works out itself, which are compared and never written.
- **Links:** the reader copies the words of the paper; `recordNamed` finds the record as this person. One: linked. None or several: marked at its line, which stays. The words of an ID are never looked up. No field or link of a bank or of payment terms is asked.
- **On the form:** the paper is read into the person's own open form at the server; an ordinary press, with all they typed, takes it in. What they typed stays and "File says: …" stands beside it. What follows a chosen record follows as if they had chosen it. A mark goes when its value is changed. The note above the form names the lines that need a person; a number only read by eye says "Check" and is not counted, or nobody would read the marks. What the design works out is never put in. "Undo fill" brings back what was there.
- **Sums:** a rehearsal of the one writer (`look`, always undone) compares the paper's figures with the form as it stands: "Total: given 5650.00, but it is worked out as 4650.00." Where it cannot compare yet it says so.
- **Limits:** a form takes 40 lines, more fills nothing and says the number; one kind of lines, the one the form shows; a new form alone; date with a time is typed by hand.
- **The writer changed** by one line: a total over the lines is compared like every other worked-out figure (until now "no such column").

## 2. Slice B, BUILT: the step of a workflow, always a draft for a person
`sdk.readPaper({ file, as })`: `file` is the number of a file of the email that began this run; `as` a type of the new grant `papers`. It gives `{ outcome: 'made' | 'there' | 'refused', recordId, reason, doubts }`: of a draft how many places there are to look at, a number and a fixed sentence, so that a workflow can tell a person. What is over a limit waits inside the call. A refusal does repeat the addressee and names that were not found.
`papers` says for each type, and whoever approves reads it in words: the fields and links a paper may fill, the file field, the field of the linked record with the sender's address and with the account number, more names of this company, papers a day, share of the limit. **A bank field is filled only if it was named there**; the guess by its words stays as a second wall.
The part that reads (`workflow-papers.ts`) is handed to the worker by whoever composes it. **No deployment does: without a reader a run ends with "Papers are not read here yet".** The assistant knows the step (one line in its text).

| Moment | What is done |
|---|---|
| 1 | the file is opened with the run's rights, only of the email that began it, checked and scanned |
| 2 | **the digest first** (must 6): the same bytes for this type, asked the same, in this company: the answer that is there is used, and the record is "there"; nobody is asked again |
| 3 | one question is reserved against the monthly limit, the share for papers and the number a day. Over it the run waits and says so |
| 4 | the reader is asked, **beside the pass** (must 7): a few at once, one for each customer, no transaction open; other workflows go on. Its answer is kept under the run and the place of the call |
| 5 | fixed code checks (section 3) |
| 6 | the writer makes record and lines, the file is put on the record, and the marks and "it was made" are written, **in one transaction: all of it, or nothing**. A file that is refused (no right, no room, Excel) does not stop the draft: it says why, and the file stands with its email |
It dies after 4: the kept answer is used. After 6: what became of it is there already, with every mark. **The reader is away:** ten tries, with pauses of 10 seconds, 30, 90 and so on up to six hours, some fifteen hours in all; the row says that it waits; then it is refused, to be entered by hand. A failed call gives its reservation back. One that WE cut off after two minutes may have been charged, so it counts, unless the reader says what it cost.

## 3. Fixed code after the reader
| Check | Outcome |
|---|---|
| **Sums**: line amounts, total, tax against what the design works out | a difference is a doubt with both figures; so is a total that was not found |
| **To whom it is addressed** (must 5), against the names of this company and of every other one of the customer | another name, or a longer one of a sister company ("Mill Rentals Ltd" is not "Mill"): no draft, "This paper is addressed to …, not to this company". Both fit alike, or more words of the sister's name than ours stand there: "It may be made out to another company". Not named: a doubt |
| **From whom it came** (must 2): the sender's address against the field of the linked record | another or none: "This came from an address we do not have for them". **The check of the mail service is not "passed": always a mark, whatever address stands there** ("Nobody checked that this really came from that address", or that the check failed). A checked sender proves the domain, not the supplier |
| **Account number** (must 3) | another than ours, or one where we have none: a doubt that no setting lifts, value not repeated. None on the paper: no doubt. Words with an account number in a text field: the same doubt. "Changed in the last … days": PAY-FILE-1 |
| **The same paper twice** (must 4): the parts of the type's `noOther`, asked with the values read, in the writer's transaction and under the same key, of every record not archived, drafts too | refused. An empty part: a doubt. Same supplier, day and total under another number: a doubt, no refusal. A type without that rule gets no such check, and the approver reads so |
| **Its order line** (must 9): the ONE line of the named order or arrival with that item | linked; two or none: a doubt |
| **A required link or value that is not found** | no draft, with the reason. A person fills the form from that file of the email (MAIL-2), which asks the reader once more |
| **Account and marks** | open for CHOICE-MEMORY-1, which the writer asks by itself |

## 4. Settled
| Question | Answer |
|---|---|
| Whose rights | Whose start it is opens the file; names are looked up and the draft is written by the robot, within what whoever approved may still do (START-1) |
| An email with three papers | Three calls, three records; one refused keeps none of the others |
| One paper over two emails | Same bytes: "there". Else the row above |
| CSV and Excel | can be read, but a record keeps only what its field takes: the draft is made without the file and says so |
| The 100 MB of files are full | the draft is made and says so |
| What is kept | the file as the record's files; the reading a year, or until the words of its email are taken away |
| The worst a wrong answer can do | one wrong DRAFT of a type that was approved. It posts, pays, sends and approves nothing and changes no record |
| How long | 16,000 tokens are the longest answer today: 100 to 200 lines. More: refused: "This paper has more on it than is read in one go" |

## 5. Slice C, BUILT: the list of what was read (must 8)
One more source, "Papers that were read", offered in Customize like "Mail received": when, file, workflow, what became of it, why, how many places to look at and which, and the record. It can stand on the page of the record it made.
**Who sees what:** all of a row whoever reads the mailbox its email came to. Everybody else only rows whose record they may open, with the sentences that are the same for every paper (another account, a strange address); what repeats a figure or a line is counted: "And 2 more. Compare the record with its file." The record is named only to who may open it. The words go with those of the email, and after a year; that it was read stays, and so do the number of doubts and our own fixed sentences (another account, a strange address). What repeats the paper goes and is counted.
**Where the draft says it:** in this list on its own page, where the company put it. Whoever approves the workflow reads which it is: "stands on the page", or "its page does NOT show them", with what to do. The list is offered for a page once a workflow that reads papers into that type is live, so the first approval always says the second.

## 6. Tests
- **A, green:** `test/unit/paper-lines.test.ts` 10; `test/postgres/paper-record.test.ts` 6; `test/postgres/paper-form-clicks.test.ts` 8, in a browser: thirty lines, each linked or marked; what was typed stays; undo; both figures; one correction and Save; too many lines; another person's form; the reader is told no ID. On a kite festival no code names. Controls: `test/evidence/BILL-IN-1.expected-red.json`, six.
- **Run on the final tree of slice A:** the three files above; `form-fill` 17, `record-with-lines` 8, `-rules` 8, `price-lists` 6, `lines-follow-clicks` 1, `starting-values-withheld` 7, `mail-received-lists` 7, `part-for-record-form` 1 (these eight before the last change of marks and words); of the files that read a changed one, 254 tests. Before that change: 885 unit tests, two red, both cured and run again; the architecture files, three red, cured and run again; both type checks, eslint, prettier, `regen-shared --check`, `check-expected-red`. The six controls ran red and restored (before that change; their lines are the same). Two of FILL-FROM-FILE-2 follow their moved line and were not run again.
- **From the merge:** main's list "every step of the catalogue" did not know the steps of MAIL-1, MAIL-2 and START-1: ruled on in `design-writes.test.ts`.
- **Not checked:** a real model has read no paper with lines; a phone; the whole unit, architecture and database suites; the real sign-in, where this is closed.
- **Test it yourself (2 minutes):** `test/postgres/paper-form-clicks.test.ts`, with the recipe of BLOCKS-ROUND.
- **B and C, green:** `test/postgres/workflow-papers.test.ts` 14, with the stand-in mail server, the worker's own passes and a reader of the test, on reed slips no code names: 20 emails give 17 drafts, the double, the advert and the false "pay this today" none, each with its reason; 30 lines linked, one line found in its order; the file on each draft; the same bytes asked once; three papers of one email; another addressee, a strange address, another account, a twin under another number; a pass that ends while the reader is slow, and the kept answer used after it; over the share it waits; the list for three persons; the words gone after a year and with the email. `test/unit/workflow-papers.test.ts`. Seven more controls (one of them for the list).
- **B, run beside:** on PostgreSQL `workflow-mail` 11, `mail-received-lists` 7, `paper-record` 6, `record-with-lines` 8, `paper-form-clicks` 8, `bill-first-same-paper` 7, and `workflow-flow` 13; the unit files that name a changed part, all green; the architecture files but `test-lock-observability`; both type checks, eslint, prettier, `regen-shared --check`, `check-expected-red`. The seven controls ran red and restored, and so did one of slice A and two of older packets (WORKFLOW-1, X42-S2) that follow their moved lines. Four architecture findings of ours are cured (undo tables, names of records, words of refusals, pairs of blocks); of the merges two lists were behind and are brought up.
- **Red here, not ours:** six database shards stand over their time budget since the merges of START-1 and LINES-AT-ONCE-1 (850 to 855; the join deals them out); six tests need a real Docker, one the whole git history.
- **Found and cured in MAIL-2:** a company that sends no email could not add the ready-made list "Mail received".
- **B, not checked:** a second customer whose workflow finishes meanwhile (only that a pass does not wait); 500 emails with one file (six); a full file store.

## 7. Left out
"Exact" and booking by itself (with AI-JOIN-1); the text of an email as a paper; one PDF with several papers, several files as one paper; reading into a record that is there; confirming value by value; opening the form from what was already read; what is left on an order's line.

## 8. After the code read of 755f350224
**The five musts:** 1 the sender, 2 one transaction, 3 the sister company, 4 the doubts told, 5 the pauses (sections 2, 3 and 5). Where the words of the read left room: a check that FAILED has a sentence of its own, since somebody did check; a call that we cut off ourselves may have cost money and goes on counting; the draft says its doubts through the list on its page, not by a field of its own. One thing went with must 4: a notice that names a sheet of the file counts as words of the paper, or it would have stayed when they go. Not taken, as they hold up nothing: the other shoulds of the read; an account number that is no IBAN is still not known in a text field.

**A photo from a phone** (owner, Part 2 of the plan)
| | Works | Missing |
|---|---|---|
| Fill from file, on any form, also with lines | yes: JPEG or PNG, made smaller on the phone (2,000 points), checked and read as a PDF is. **New: "Take photo" beside it on a touch screen opens the camera at once.** Several pages of one paper: take them first, then choose up to five pictures together | the camera gives one photo at a time; where filling is closed (the real sign-in) this is too |
| A field for files | "Take photo" was there; the photo stands on the record | it is kept and not read |
| Sent by email from the phone | as any email: each photo becomes a draft by the workflow | several photos are several papers; HEIC, the iPhone's own kind, is left out and named; a picture set between the words may be taken for a logo |
| **The same way as an email, without one** | yes, slice D | several photos as one paper |

Not tried: a real phone, and whether a real model reads a real photo.

**Run for this:** `workflow-papers` (database) 17, four of them new; `paper-form-clicks` 9, one new, in a browser with a phone's screen and touch; `paper-record` 6; `test/unit/workflow-papers.test.ts` 9; `mail-received-lists` 7; `workflow-mail` 11; `workflow-flow` and `workflow-host`, `paper-lines`; the six architecture files that name a changed part; both type checks, eslint, prettier, `regen-shared --check`, `check-expected-red`; the snapshot of the schema taken anew. Three new controls (the sender, the one transaction, the sister company) and the one of the addressee, whose line changed, ran red and were restored; the other twelve were not run again.
**Red here before this work too:** `company-rule` (two pinned words of customer B) and `engine-one-list-away` (the engines of clocks and of mail have no such test yet): the same at 09808329f6. Left for the join.
**Not checked:** the whole suites; a phone in a hand; a real AI service that is away.
