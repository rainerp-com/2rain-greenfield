# BILL-IN-1: a paper that arrives becomes a draft with all its lines

Status: DESIGN
CI tier: pull request
Branch `packet/BILL-IN-1` from `packet/MAIL-2` a4a29c2b14, with main b4d5630f7b and `packet/LINES-AT-ONCE-1` 50067b7a0 (accepted, joined in BATCH-290) merged. Critical: outside content, money, rights, once only, one migration. Read from the code; nothing of this is built or run yet. Invented names only.

**A company adds this by** a workflow "when an email or a file arrives, read it into …" for any record type it names, **sees then** drafts with every line filled, what is doubtful marked, and what was refused with its reason, **and without it** nothing is read.

**RULE ZERO. Which blocks make this, and can a company build it without us?** "Fill from file", widened to lines; the workflow (`saveWorkflow`), one more call for its body; the one writer of a record with its lines (`record-with-lines.ts`); one more source in `engine-sources.ts`; one more fact in `record-fact.ts`. Yes, on types it made itself. No page, no change kind, no second reader or writer. No code names a bill, a supplier or a tax.

## New for the owner to say yes to (none is taken as given)
| What | Login | Does | Asks inside | In plain words |
|---|---|---|---|---|
| table `platform.file_readings` | none may touch it directly | - | - | Which file was read, for which record type, what came of it and why |
| `platform.file_reading_put` | `north_star_runtime` | writes | the run is under way and is this one's own; or the person who pressed; in this company | Writes down once what was read, and once what became of it |
| `platform.file_readings_read` | `north_star_runtime` | reads | the right to read that record type in this company; for a file of an email also that mailbox | The list of what was read |
| `platform.mail_in_file` (exists, unchanged) | `north_star_runtime`, as today | reads | `mail_may_read` for the person whose start it is | A run opens the file of the one email that began it, as its person could |
No new login, role or right of a person. **What becomes possible:** a workflow today makes one record and links it only to the record that began it. With this call it makes a record WITH LINES and links it to records that were found. A person approves that with the workflow, in words, type by type.
**Reaches outside:** the files go to the AI provider the company's assistant uses. Closed until your yes: no deployment has a reader, tests use the scripted one.

## What the merges had to decide
Migrations of START-1, MAIL-1, MAIL-2 stand at 0408 to 0412, their readers at 293 and 294 (by the scripts). `workflowTriggerDrafterLines` has main's "old start" after the clock's views: one test call follows. The pinned words of the drafter and the schema snapshot were taken anew. This packet's migration stands at 0413 (0431 is meant; the loader refuses a gap).

## 1. Lines, by one road
- `FillTarget` gains `lines`: each kind of line the form shows, with its fields and links, by the function that decides the header's (`fillableFieldIds`), asked of the line's own create.
- The reader answers header values, and rows by kind. Each row says file, page and place; each value its words, as today. The schema has short keys only: no ID, no record, no name of a colleague.
- `admitReply` checks every cell of every row as it checks a field today. A row is never dropped in silence: one that cannot be read stands as an empty line with its reason. 500 lines at most (the writer's limit); more is refused.
- **One function**, `readPaper(target, files, model)`, is called by the press and by the workflow. The press fills the open form and saves nothing; the workflow gives the same answer to the writer.
- **Links** (new; today never filled): the reader copies the WORDS of the paper ("Item 4471"); `recordNamed` finds the record. Exactly one that this person may read: linked. None or several: the line stays, the link is empty and marked. The reader never sees a list of names, so a paper cannot fish for them.

## 2. The step of a workflow
`sdk.readFile({ from, as })`: `from` is a file of the email that began the run (its number) or of the record that began it (its file field); `as` is a record type of the workflow's new grant `fills`. It gives `{ outcome: 'made' | 'there' | 'refused', recordId, exact, reason }` and no word of the paper.
| Moment | What is done |
|---|---|
| 1 | the file is opened with the run's rights, checked and scanned anew |
| 2 | the reader is asked, with no transaction open; its answer is kept under the run and the place of the call |
| 3 | fixed code checks, finds and compares |
| 4 | the writer makes record and lines in one transaction, the file is put on the record in the same one |
| 5 | the outcome is written down |
It dies after 2: the kept answer is used, the reader is not asked twice. It dies after 4: the writer's key finds the record. The reader is away: tried again as any step (ten tries), then told.

## 3. Fixed code after the reader
- **Sums:** the writer compares what is given with what the design works out: line amounts, total, tax. A difference is a doubt with both figures. The figure of the paper is never written over ours, ours never said to be the paper's.
- **Values:** a day is a day of the calendar, a number has one reading, a choice is one of the choices; else empty and marked. A field that must be filled and is empty: no draft, and the reason names the field.
- **Order, arrival:** links like any other. The paper names a number: found by it. It names none: left empty and marked "not named on the paper". Never chosen because it fits.
- **The same paper twice:** (a) the same bytes for the same type: the writer's `source`, one record, "there"; (b) other bytes: the type's own rule `noOther`, asked before the writer; refused with that rule's sentence. A company without that rule gets no such check, and the approver reads so.
- **Account and marks:** the place stays open for CHOICE-MEMORY-1: its fact is asked in the writer's `resolveStartingValues`, so nothing here changes when it lands.
- **A bank number** is never a field a file fills. The reader is asked for one thing more: the words of an account number on the paper. Code compares them with the account of the linked record. Not the same, or nothing to compare: always a doubt that no setting lifts, "This paper names another bank account than ours. Ask them by a number you know." The value is not repeated. "Changed in the last … days" is PAY-FILE-1's `unchangedFor`.

## 4. The points to settle
| Question | Answer |
|---|---|
| What is "exact" for a paper that was read | All of: every sum the design works out agrees to the cent, and there is at least one over the lines; every link was found by a number or code of the paper, exactly one; it is tied to another record that says the same (an order or arrival whose quantity and price agree by the type's own `documentMatch`); no field is marked, except "read by the assistant" on a number the sums prove; no bank doubt; the sender passed the check. A scan without a second record that agrees is NEVER exact |
| What exact allows | It is a fact, `readExactly`, for any move or button. A workflow still books nothing: it proposes the booking to a person (`propose`). Booking without a person is the AI's act under the company's limits (AI-JOIN-1), and that fact is what it must ask. Left out here until AI-JOIN-1 is on main |
| Whose rights | By email or clock: the person whose start it is, as they stand now, cut to what was approved (START-1). By a record: as such a run has today. Each create, link and file is asked by the gateway |
| An email with three papers | Three calls, three records, each on its own: one refused keeps none of the others. `from` may name several files that are one paper |
| One paper over two emails | "There": the second row names the first record. Nothing is added to it |
| What is kept | The file on the record, as long as the record's files. The reading (words, values, doubts) one year, then only day, type, outcome and digest. A refused file is not kept here: it stands with its email |
| The worst a wrong answer can do | One wrong DRAFT of a type the approver named, with at most 500 lines, linked to records its person may read. It posts, pays, sends and approves nothing, changes no record that is there, and reaches no bank field. A wrong value that agrees with every sum and link is possible: that is why a person reads a draft that is not exact |

## 5. What a person sees
- **On the form:** as today; under the lines "12 of 30 lines are marked", and each mark at its cell. Undo takes the lines away again.
- **On the draft:** the source "Read from a file" on the record's page, where the company puts it: file, day, which values are marked and why. A mark goes when somebody changes or confirms that value.
- **In a list:** every file that was read: from whom, as what, made / there / refused, the reason, the record. Refusals: "It is not a …: no … and no lines were found", "The same as … 1182 of 3 May", "The lines add up to 940.00, the paper says 1,940.00".
- An advert, or "pay this today" without a paper: refused as the first of these. Words in it are values; no call takes an instruction from a value.

## 6. Once only, two at once, undo, a new design
- Once: the key of the call, and the source (company, type, digest of the bytes). Two emails at the same moment: one record, the other says "there".
- Undo: the draft is archived like any other; the same file may then come again.
- The type changes or loses a field: the reading keeps the names of its day. The type goes: the compiler refuses while a workflow fills it, and names the workflow.
- Taken off: the workflow is taken off as any is; the source goes from the screens, the readings stay and are there again.

## 7. Rights and companies
Company, tenant and type stand in every statement. A reading is told only to who may read its type, a link's name only to who may open it. A second company sees no row, no count, no "there": the digest is asked within one company.

## 8. Cost
One question to the reader for each paper. 30 lines through the writer: under one second by its own measure (500 lines: 8 s). The list reads by index (company, day). To be measured: 30 lines in a workflow, and the list with 10,000 readings.

## 9. Closed
`fills` in `saveWorkflow` and the lines of "Fill from file" stand on `staff-review-kinds.ts`. No reader is composed in any deployment.

## 10. Tests
- **Done when** (`test/postgres/paper-in.test.ts`): 20 emails, 17 drafts; the double, the advert and the false "pay this today" refused, each with its reason; 30 lines, each linked or marked; the third paper of a sender needs no typing (with CHOICE-MEMORY-1; until then the parts that need it are named). On a made-up type with made-up lines; a second company; a company without it has the same screens, byte for byte; taken off, its readings stay.
- **Controls:** a sum that differs is "exact"; a link to a record the person may not read; made twice after a crash; the same bytes in another company said to be "there"; a bank doubt lifted; a scan alone called exact; a type the workflow was not approved for; a row dropped in silence.

## 11. Left out
Booking by itself (waits for AI-JOIN-1), reading the text of an email as a paper, splitting one PDF into several papers, reading into a record that is there, learning from corrections.

## Questions for the reader (the build goes on with the answer in brackets)
1. May the file be put on the record by the robot in the writer's transaction, with the person's right to add a record of that type? [yes: `document_create_granted` asks it]
2. Is a file field needed on the type? [yes: without one no draft is made, and the drafter says so]
3. A run begun by a record has no person: may it read that record's file? [yes, by the approver's and the robot's rights, as its reads today]
