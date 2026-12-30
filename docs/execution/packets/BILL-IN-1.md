# BILL-IN-1: a paper that arrives becomes a draft with all its lines

Status: BUILDING (slice A: CODE FINAL, gates in section 6; slice B by the note below; design read REVISE at a32f6dd7e8, its nine musts and the rulings of 2b24aa19b0 are in this text)
CI tier: pull request
Branch `packet/BILL-IN-1` from `packet/MAIL-2` a4a29c2b14, with main b4d5630f7b and `packet/LINES-AT-ONCE-1` 50067b7a0 (accepted, joined in BATCH-290) merged. Critical: outside content, money, rights, once only, one migration (slice B). Invented names only.

**A company adds this by** a workflow "when an email or a file arrives, read it into …" for any record type it names, **sees then** drafts with every line filled, what is doubtful marked, and what was refused with its reason, **and without it** nothing is read.

**RULE ZERO. Which blocks make this, and can a company build it without us?** "Fill from file", widened to lines; the workflow (`saveWorkflow`), one more call for its body; the one writer of a record with its lines (`record-with-lines.ts`); one more source in `engine-sources.ts`. Yes, on types it made itself. No page, no change kind, no second reader or writer. No code names a bill, a supplier or a tax.

## For the owner: nothing lands before your yes
**In plain words: once a company turns this on, papers that strangers send go to the AI service without anybody pressing a button.** Slice A does not do that: there a person chooses the file.

| Slice | What | Login | Does | Asks inside | In plain words |
|---|---|---|---|---|---|
| A | nothing new | - | - | - | A form with lines can be filled from a file, in the local demo only |
| B | table `platform.file_readings` | none directly | - | - | Which file was read, as what, what came of it and why |
| B | `platform.file_reading_put` | `north_star_runtime` | writes | the run is under way and this is its own call, in its company | Writes down once what was read, and once what became of it |
| B | a fourth purpose of the monthly limit for the assistant (0279), with a share and a number a day | `north_star_runtime` | writes | as the three there are; the company sets share and number | Papers that come by themselves cost money. They cannot use up what people have for their own questions |
| B | the look at a bank field | `north_star_runtime` | reads | the run, its company, the field that was approved | The run learns "the same", "another" or "none" of an account number, never the number |
| B | the question "is it here already?" | `north_star_runtime` | reads | as `noOther` today | It sees papers the run may not read, and then says only that there is one |
| B | a robot puts a file on a record | - | writes | the right to add a record of that type, and that file field | New in kind: until now only a person did |
| B | `platform.mail_in_file` (exists, unchanged) | `north_star_runtime` | reads | `mail_may_read` for whose start it is; the step itself: only the email that began this run | A run opens the files of its one email |
| C | `file_readings_read` | `north_star_module_runtime` | reads | section 7 | The list of what was read |
| C | the function that blanks a reading after a year | `north_star_workflow_worker` | writes | nothing but its age; and at once where the words of its email are taken away | The words of a paper do not stay for ever |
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

## 2. Slice B: the step of a workflow, always a draft for a person
`sdk.readFile({ from, as })`: `from` names a file of the email that began this run, or of the record that began it; `as` is a type of the new grant `fills`. It gives `{ outcome: 'made' | 'there' | 'refused' | 'waits', recordId, reason }`: no word of the paper, and no `exact` (must 1: built later with AI-JOIN-1).
`fills` says for each type, and whoever approves reads and ticks it: the fields a paper may fill; the file field; which field of which link holds the account number, the sender's address, the names of this company. **A bank field is filled only if it was ticked there**; the guess by its words stays as a second wall.

| Moment | What is done |
|---|---|
| 1 | the file is opened with the run's rights, only of the email or record that began it (M: its own check, for `mail_in_file` gives any email that person reads), checked and scanned |
| 2 | **the digest first** (must 6): the same bytes for this type in this company were read before: "there", or the same refusal; nobody is asked again |
| 3 | one question is reserved against the monthly limit, the share for papers and the number a day. Over it the run waits and says so |
| 4 | the reader is asked, **beside the pass** (must 7): a few at once, one for each customer, no transaction open; other workflows go on. Its answer is kept under the run and the place of the call |
| 5 | fixed code checks (section 3) |
| 6 | the writer makes record and lines and the file is put on the record, in one transaction; the staged file is freed in it |
It dies after 4: the kept answer is used. After 6: the writer's key finds the record. The reader is away: tried as any step, then told.

## 3. Fixed code after the reader
| Check | Outcome |
|---|---|
| **Sums**: line amounts, total, tax against what the design works out | a difference is a doubt with both figures; so is a total that was not found |
| **To whom it is addressed** (must 5), against this company's names | another name: no draft, "This paper is addressed to …, not to this company". Whether that is another company of the owner is told only to who may see it. Not named: a doubt |
| **From whom it came** (must 2): the sender's address against the field of the linked record | another or none: "This came from an address we do not have for them". A checked sender proves the domain, not the supplier. No email: the doubt says who put the file there |
| **Account number** (must 3) | another than ours, or one where we have none: a doubt that no setting lifts, value not repeated. None on the paper: no doubt. Words with an account number in a text field: the same doubt. "Changed in the last … days": PAY-FILE-1 |
| **The same paper twice** (must 4): the parts of the type's `noOther`, asked with the values read, in the writer's transaction and under the same key, of every record not archived or void, drafts too | refused. An empty part: a doubt. Same supplier, day and total under another number: a doubt, no refusal. A type without that rule gets no such check, and the approver reads so |
| **Its order line** (must 9): the ONE line of the named order or arrival with that item and something left | linked; two or none: a doubt |
| **A required link or value that is not found** | no draft; the reading is kept, and a person opens the form of slice A with everything filled in |
| **Account and marks** | open for CHOICE-MEMORY-1, which the writer asks by itself |

## 4. Settled
| Question | Answer |
|---|---|
| Whose rights | By email or clock: whose start it is, as they stand now, cut to what was approved (START-1). By a record: as such a run has today, and the right on that file field |
| An email with three papers | Three calls, three records; one refused keeps none of the others |
| One paper over two emails | Same bytes: "there". Else the row above |
| CSV and Excel | can be read, but a record keeps only PDF, JPEG and PNG: the draft is made without the file and says so; the file stands with its email |
| The 100 MB of files are full | its own reason, asked before the reader is |
| What is kept | the file as the record's files; the reading a year, or until the words of its email are taken away |
| The worst a wrong answer can do | one wrong DRAFT of a type that was approved. It posts, pays, sends and approves nothing and changes no record |
| How long | 16,000 tokens are the longest answer today: 100 to 200 lines. More: refused, with the words "too long to read in one go" |

## 5. Slice C: the list of what was read (must 8)
Values and words of a reading only through the record it made, field by field, as that person may read it. A refused one only to who reads the mailbox, pressed, or looks after the workflow. A record is named only to who may open it, else "Another one is there already"; the same for "More than one is called …".

## 6. Tests
- **A, green:** `test/unit/paper-lines.test.ts` 10; `test/postgres/paper-record.test.ts` 6; `test/postgres/paper-form-clicks.test.ts` 8, in a browser: thirty lines, each linked or marked; what was typed stays; undo; both figures; one correction and Save; too many lines; another person's form; the reader is told no ID. On a kite festival no code names. Controls: `test/evidence/BILL-IN-1.expected-red.json`, six.
- **Run on the final tree of slice A:** the three files above; `form-fill` 17, `record-with-lines` 8, `-rules` 8, `price-lists` 6, `lines-follow-clicks` 1, `starting-values-withheld` 7, `mail-received-lists` 7, `part-for-record-form` 1 (these eight before the last change of marks and words); of the files that read a changed one, 254 tests. Before that change: 885 unit tests, two red, both cured and run again; the architecture files, three red, cured and run again; both type checks, eslint, prettier, `regen-shared --check`, `check-expected-red`. The six controls ran red and restored (before that change; their lines are the same). Two of FILL-FROM-FILE-2 follow their moved line and were not run again.
- **From the merge:** main's list "every step of the catalogue" did not know the steps of MAIL-1, MAIL-2 and START-1: ruled on in `design-writes.test.ts`.
- **Not checked:** a real model has read no paper with lines; a phone; the whole unit, architecture and database suites; the real sign-in, where this is closed.
- **Test it yourself (2 minutes):** `test/postgres/paper-form-clicks.test.ts`, with the recipe of BLOCKS-ROUND.
- **B, done when:** 20 emails give 17 DRAFTS; the double, the advert and the false "pay this today" are refused, each with its reason; 30 lines, each linked or marked; a made-up type; a second company; a reader that takes a minute while another customer's workflow finishes; one PDF 500 times asks once; taken off, its readings stay.

## 7. Left out
"Exact" and booking by itself (with AI-JOIN-1); the text of an email as a paper; one PDF with several papers, several files as one paper; reading into a record that is there; confirming value by value.
