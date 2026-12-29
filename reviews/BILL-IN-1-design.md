Verdict: REVISE
a32f6dd7e8858927fbc2caeb7a7658d115d90e08

Read with git only: the note, its brief, BOOKS-PLAN, the neighbours, and the code it stands on (`file-read.ts`, `record-with-lines.ts`, `same-record.ts`, `record-by-name.ts`, the workflow's worker and gateway, 0136, 0279). Nothing was run. The road is right: one reader, one writer, a draft and never a booking. **Slice A (lines in "Fill from file", a person's press) may begin now.** The step of the workflow begins when musts 2 to 8 stand in the note; must 1 belongs to the day something acts on "exact".

## Musts
1. **"Exact" is not strict enough, and as written it is never reached.** The reader gives the value AND the words that prove it (`quoteProof` compares its answer with its own quote), so sums that agree only show that one answer fits itself. Only our own records are a second witness. *Cure, all of it:*
   - The paper's own total was read and compared. A total that was not found is not "agrees".
   - EVERY line stands on its own line of an order or arrival, quantity and price to the cent. `documentMatch` allows the company's tolerance: here there is none. An amount without such a line (freight, a surcharge, a tax the design does not work out itself) is not exact, unless a rule of the company names it.
   - No other paper, also no draft, stands on the same quantity. That stops the same bill under another number.
   - The day is within the days the company set, and the currency on the paper is the record's. BOOKS-PLAN asks for the day; the note forgot it.
   - Account and marks come from the order or a rule. A proposal of CHOICE-MEMORY-1 is not proof.
   - A number in a text field is always marked on a PDF or photo (`isCheckedKind`), so no scanned bill with a bill number could ever be exact. Allow that one mark, because the quantity point above catches the double.
   - It is worked out at the moment of the act, under its locks, from what stands on the record then. A stored yes is wrong after the next change.
   *Better still:* build `readExactly` with AI-JOIN-1 and give back no `exact` now. Nothing uses it before.
2. **"The sender passed the check" says nothing about the supplier.** It means the mail really comes from the domain it names; a cheat's own domain passes. A paper with our supplier's name and a true order number, sent from `harbour-stee1.example`, is linked to the real supplier by its name. *Cure:* the sender's address or domain is compared with what stands on the linked record (the company names the field). Another or none: a doubt, "This came from an address we do not have for them", and never exact. A file that did not come by mail: say what stands in its place.
3. **The bank number: three cases and one field are not settled.**
   - "Nothing to compare: always a doubt" marks every bill that prints no account, and people stop reading it. *Cure:* another number than ours, or a number where we have none: a doubt. None on the paper: no doubt, for we pay the one we have.
   - Which field holds "the account of the linked record"? Today bank fields are guessed from English words of their label. *Cure:* the company names the field in the workflow. The run is told only same, other or none, also where its person may not read the number.
   - The same guess is the only thing that keeps a file from filling a bank field. "Zahlbar an" or "Where to pay" passes it, and in a workflow nobody looks first. *Cure:* whoever approves sees and ticks the fields a paper may fill; the guess stays as a second wall.
   - A text field that takes words with an account number in it gets the same doubt.
4. **`noOther` cannot be asked before the writer, and it does not see drafts.** It is a condition of a move: it reads a record that is there, and counts only the stages the company chose, such as Booked. The PDF on Monday and a photo of the same bill on Tuesday make two drafts. *Cure:* the same parts asked with the values that were read, inside the writer's transaction and under the same key, against every record that is not archived or void, drafts too. An empty part is a doubt. Beside it a doubt, no refusal: same supplier, day and total under another number.
5. **A paper for another of the owner's companies is not mentioned.** It becomes a draft in whichever company's mailbox it reached. *Cure:* the reader also copies to whom the paper is addressed. Code compares it with this company's name and the names it goes by. Another name: no draft, "This paper is addressed to …, not to this company". Whether that is one of the owner's other companies is told only to who may see that one. Not named: a doubt.
6. **A stranger spends the company's money.** The reader is asked at moment 2 and the same bytes are looked for at moment 3, so one PDF sent 500 times is read 500 times. No limit is named. *Cure:* the digest first, the reader after it. Each question is reserved against the monthly limit for the assistant that exists (0279; its `purpose` knows only three kinds, so a fourth is a change for the owner's list). Papers that come by themselves have a share of it and a number for each day that the company sets, or a flood shuts the assistant for everybody. Over it the paper waits and the list says so. Write down the measured cost of a paper of one page and of 30 lines.
7. **One long read holds up every customer's workflows.** The worker makes one step after another, across all customers. A read of a minute stops them all; 100 papers stop them for more than an hour. *Cure:* the reading goes on beside the pass, a few at once and one for each customer, as mailboxes are looked at; the run waits for the answer and goes on in a later pass. Test: a reader that takes a minute, and another customer's workflow that finishes meanwhile.
8. **The list tells too much.** "The right to read that type" is not enough: a role may be kept from fields, or to its own records, and a refused paper has no record at all. "The same as … 1182 of 3 May" names a record that `noOther` itself would hide. *Cure:* values and words of a reading only through the record it made, field by field, as that person may read it. A refused one only to who reads the mailbox, pressed, or looks after the workflow. A record is named only to who may open it, else "Another one is there already". The same for "More than one is called …", which names up to three.
9. **A line cannot find its order line by a name.** `documentMatch` works on the LINE of the order, and that link is required. The paper names the order and the item, never the line, and `recordNamed` finds records by name or code. As written every bill of such a type ends with "a field that must be filled is empty". *Cure:* fixed code finds the one line of the named order (or arrival) with that item and something still to bill; two or none: a doubt. And decide for a REQUIRED link that is not found: today one unknown item of 30 refuses the whole paper, against "linked or marked". I would refuse the draft and keep the reading, so that a person opens the form with everything filled in.

## Shoulds (they hold up nothing)
- 500 lines do not fit one answer: today's longest is 16,000 tokens, roughly 100 to 200 lines. Say the true number, or ask page by page. An answer that was cut off is never a paper with fewer lines.
- A CSV or Excel file can be read but not put on a record (only PDF, JPEG, PNG). By the rule "no file field, no draft" it would always be refused. Say what happens.
- Files on records have 100 MB for a whole customer. When it is full every paper is refused: its own reason, and told early.
- When somebody takes the words of an email away, a reading of it that made no record loses its words in the same moment.
- How does a person clear the bank doubt? By name and with a reason, kept on the record.
- Words of the paper that look like an ID of ours are not looked up as one (`linked` in the writer does that).

## The owner's list is not complete
Add: the fourth purpose of the spending limit (0279) with its share; the function that blanks a reading after a year, and which login runs it; the function by which a person confirms a marked value; the look at a bank field that the run's person may not read; the same question as `noOther` over records the run may not read. Sources are read by `north_star_module_runtime`, not `north_star_runtime`: name the right login for `file_readings_read`. New in kind: the robot puts a file on a record, and papers of strangers go to the AI provider without a press.

## Asked
- **RULE ZERO:** yes. Any type with lines, no bill by name, one reader and one writer for press and workflow. Must 3 takes out the one guess by English words.
- **Orders inside a paper:** the reader has no tools and one question; its answer goes only into fields by short keys. That holds.
- **The worst answer:** one wrong draft. True, as long as must 3 keeps bank fields out and nothing acts on "exact".
- **Rights:** START-1's, right. The step pins the file to the email that began the run; its own check has to say so, for `mail_in_file` gives any email that person reads.
- **Three papers, the same mail twice, a stop in the middle:** right as written. **One paper over two emails:** right for the same bytes, else must 4.
- **Question 1:** yes; the staged file must be freed in the same transaction, for all unsaved files of the business share 12 MB. **2:** yes, with the should on Excel. **3:** yes, and the right on that file field is asked too.

## Too big? Yes, in one go
A: lines on the form, no new table or right. B: the step, always for a person, with musts 2 to 9. C: the list of what was read. Later: "exact" with AI-JOIN-1, several files as one paper, confirming value by value.
