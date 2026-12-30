# BILL-IN-1: a paper that arrives becomes a draft with all its lines

Status: CODE FINAL (slices A, B and C; gates in section 6; design read REVISE at a32f6dd7e8, its nine musts and the rulings of 2b24aa19b0 are in this text)
CI tier: pull request
Branch `packet/BILL-IN-1` from `packet/MAIL-2` a4a29c2b14, with main b4d5630f7b and `packet/LINES-AT-ONCE-1` 50067b7a0 (accepted, joined in BATCH-290) merged. Critical: outside content, money, rights, once only, one migration (0413). Invented names only.

**A company adds this by** a workflow "when an email or a file arrives, read it into …" for any record type it names, **sees then** drafts with every line filled, what is doubtful marked, and what was refused with its reason, **and without it** nothing is read.

**RULE ZERO. Which blocks make this, and can a company build it without us?** "Fill from file", widened to lines; the workflow (`saveWorkflow`), one more call for its body; the one writer of a record with its lines (`record-with-lines.ts`); one more source in `engine-sources.ts`. Yes, on types it made itself. No page, no change kind, no second reader or writer. No code names a bill, a supplier or a tax.

## For the owner: nothing lands before your yes
**In plain words: once a company turns this on, papers that strangers send go to the AI service without anybody pressing a button.** Slice A does not do that: there a person chooses the file.

| Slice | What | Login | Does | Asks inside | In plain words |
|---|---|---|---|---|---|
| A | nothing new | - | - | - | A form with lines can be filled from a file, in the local demo only |
| B | table `platform.file_readings` | none directly | - | - | Which file was read, as what, what the AI answered, what came of it and why |
| B | `platform.file_reading_begin`, `_answered`, `_settle` | `north_star_runtime` | write | the run is under way, this is its own call, in its company, by its robot or whose start it is | May the reader be asked now; what it answered, once; what became of it, once |
| B | the purpose `paper` of the monthly limit for the assistant (0279), with a share and a number a day | `north_star_runtime` | writes | what was approved with the workflow; the limit of the company | Papers that come by themselves cost money. They cannot use up what people have for their own questions |
| B | the look at a bank field and at the address of a sender | `north_star_runtime` | reads | the run, its company, the field that was approved | The run learns "the same", "another" or "none" of an account number, never the number |
| B | the question "is it here already?" | `north_star_runtime` | reads | as `noOther` today | It sees papers the run may not read, and then says only that there is one |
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
`sdk.readPaper({ file, as })`: `file` is the number of a file of the email that began this run; `as` a type of the new grant `papers`. It gives `{ outcome: 'made' | 'there' | 'refused', recordId, reason }` and no word of the paper; what is over a limit waits inside the call.
`papers` says for each type, and whoever approves reads it in words: the fields and links a paper may fill, the file field, the field of the linked record with the sender's address and with the account number, more names of this company, papers a day, share of the limit. **A bank field is filled only if it was named there**; the guess by its words stays as a second wall.
The part that reads (`workflow-papers.ts`) is handed to the worker by whoever composes it. **No deployment does: without a reader a run ends with "Papers are not read here yet".** The assistant knows the step (one line in its text).

| Moment | What is done |
|---|---|
| 1 | the file is opened with the run's rights, only of the email that began it, checked and scanned |
| 2 | **the digest first** (must 6): the same bytes for this type, asked the same, in this company: the answer that is there is used, and the record is "there"; nobody is asked again |
| 3 | one question is reserved against the monthly limit, the share for papers and the number a day. Over it the run waits and says so |
| 4 | the reader is asked, **beside the pass** (must 7): a few at once, one for each customer, no transaction open; other workflows go on. Its answer is kept under the run and the place of the call |
| 5 | fixed code checks (section 3) |
| 6 | the writer makes record and lines and the file is put on the record, in one transaction. A file that is refused (no right, no room, Excel) does not stop the draft: it says why, and the file stands with its email |
It dies after 4: the kept answer is used. After 6: the writer's key finds the record. The reader is away: tried as any step, then told.

## 3. Fixed code after the reader
| Check | Outcome |
|---|---|
| **Sums**: line amounts, total, tax against what the design works out | a difference is a doubt with both figures; so is a total that was not found |
| **To whom it is addressed** (must 5), against this company's names | another name: no draft, "This paper is addressed to …, not to this company". Not named: a doubt |
| **From whom it came** (must 2): the sender's address against the field of the linked record | another or none: "This came from an address we do not have for them". A checked sender proves the domain, not the supplier. No email: the doubt says who put the file there |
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
| How long | 16,000 tokens are the longest answer today: 100 to 200 lines. More: refused, with the words "too long to read in one go" |

## 5. Slice C, BUILT: the list of what was read (must 8)
One more source, "Papers that were read", offered in Customize like "Mail received": when, file, workflow, what became of it, why, how many places to look at and which, and the record. It can stand on the page of the record it made.
**Who sees what:** all of a row whoever reads the mailbox its email came to. Everybody else only rows whose record they may open, with the sentences that are the same for every paper (another account, a strange address); what repeats a figure or a line is counted: "And 2 more. Compare the record with its file." The record is named only to who may open it. The words go with those of the email, and after a year; that it was read stays.

## 6. Tests
- **A, green:** `test/unit/paper-lines.test.ts` 10; `test/postgres/paper-record.test.ts` 6; `test/postgres/paper-form-clicks.test.ts` 8, in a browser: thirty lines, each linked or marked; what was typed stays; undo; both figures; one correction and Save; too many lines; another person's form; the reader is told no ID. On a kite festival no code names. Controls: `test/evidence/BILL-IN-1.expected-red.json`, six.
- **Run on the final tree of slice A:** the three files above; `form-fill` 17, `record-with-lines` 8, `-rules` 8, `price-lists` 6, `lines-follow-clicks` 1, `starting-values-withheld` 7, `mail-received-lists` 7, `part-for-record-form` 1 (these eight before the last change of marks and words); of the files that read a changed one, 254 tests. Before that change: 885 unit tests, two red, both cured and run again; the architecture files, three red, cured and run again; both type checks, eslint, prettier, `regen-shared --check`, `check-expected-red`. The six controls ran red and restored (before that change; their lines are the same). Two of FILL-FROM-FILE-2 follow their moved line and were not run again.
- **From the merge:** main's list "every step of the catalogue" did not know the steps of MAIL-1, MAIL-2 and START-1: ruled on in `design-writes.test.ts`.
- **Not checked:** a real model has read no paper with lines; a phone; the whole unit, architecture and database suites; the real sign-in, where this is closed.
- **Test it yourself (2 minutes):** `test/postgres/paper-form-clicks.test.ts`, with the recipe of BLOCKS-ROUND.
- **B and C, green:** `test/postgres/workflow-papers.test.ts` 14, with the stand-in mail server, the worker's own passes and a reader of the test, on reed slips no code names: 20 emails give 17 drafts, the double, the advert and the false "pay this today" none, each with its reason; 30 lines linked, one line found in its order; the file on each draft; the same bytes asked once; three papers of one email; another addressee, a strange address, another account, a twin under another number; a pass that ends while the reader is slow, and the kept answer used after it; over the share it waits; the list for three persons; the words gone after a year and with the email. `test/unit/workflow-papers.test.ts`. Seven more controls (one of them for the list).
- **B, run beside:** on PostgreSQL `workflow-mail` 11, `mail-received-lists` 7, `paper-record` 6, `record-with-lines` 8, `paper-form-clicks` 8, `bill-first-same-paper` 7, and `workflow-flow` 13; the unit files that name a changed part, 927 tests; the architecture files; both type checks, eslint, prettier, `regen-shared --check`, `check-expected-red`. The seven controls ran red and restored, and so did one of slice A and two of older packets (WORKFLOW-1, X42-S2) that follow their moved lines. Four architecture findings of ours are cured (undo tables, names of records, words of refusals, pairs of blocks); of the merges two lists were behind and are brought up.
- **Red here, not ours:** six database shards stand over their time budget since the merges of START-1 and LINES-AT-ONCE-1 (850 to 855; the join deals them out); six tests need a real Docker, one the whole git history.
- **Found and cured in MAIL-2:** a company that sends no email could not add the ready-made list "Mail received".
- **B, not checked:** a second customer whose workflow finishes meanwhile (only that a pass does not wait); two companies of one customer; 500 emails with one file (six); a full file store.

## 7. Left out
"Exact" and booking by itself (with AI-JOIN-1); the text of an email as a paper; one PDF with several papers, several files as one paper; reading into a record that is there; confirming value by value; a file of a record (not of an email) as the start; opening the form from what was already read; what is left on an order's line.
