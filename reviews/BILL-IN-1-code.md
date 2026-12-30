Verdict: REVISE
755f350224297ed61433aa945c3a0c61126e7758

Read with git only, 395f59e102..755f350224: migration 0413, the step, the reader's core, the form, the writer, the list, the tests and controls. Nothing was run.

| Slice | Can it land by itself? |
|---|---|
| **A** (lines in "Fill from file") | **Yes, ACCEPT**, from 4896004d78, once START-1, MAIL-2 and LINES-AT-ONCE-1 under it are in. No migration, no right, local demo only, a person chooses the file and sees every mark |
| **B** (the step of a workflow) | **No**: musts 1 to 5. And never without C: today its doubts are shown nowhere else |
| **C** (the list) | Not alone (it reads B's table). Together with B, after must 4 |

**"Exact" (design must 1): nothing gives it back or acts on it.** The step answers made, there or refused, with a record and a reason; `paperToldProblem` refuses any other key, and a test says so for `exact`. No code books, moves or pays. The draft is made by the type's own create alone, proven for this release to write nothing beside it.

## Musts (all in B and C, all small)
1. **A forged sender passes as the real one.** `#from` compares only the address written in the email. `platform.mail_in_file` gives back `sender_check` beside the file, and nobody reads it. MAIL-2 starts a workflow without a sender condition also for "not checked", and for "failed" where that was ticked. So whoever writes our supplier's address into the From line gets a draft without a doubt, although the approver was told that the address is compared. The test's own emails are all "not checked" and get no mark. *Cure:* the check is not `passed`: always the mark "Nobody checked that this really came from that address", also where the address agrees. A test with a true address and each of the two answers.
2. **A stop after the draft loses every doubt.** The draft is committed first, the reading is settled in a second transaction. If the worker stops between them, or the settling is refused, the next try finds the draft in the LOOK, and that branch does not ask `by`: it writes "there, this very file was read before", with no marks. Another bank account, a strange address, a wrong total: all gone, and the draft stands. (The branch after `make` does tell `key` from `source`.) *Cure:* settle in the writer's own transaction, in `kept`, where the marks are known. Then both stand or neither. Test: a stop between the two.
3. **A paper for a sister company still becomes a draft here** (design must 5). The rule is "the words on the paper CONTAIN our name". "Northfield Equipment" is contained in "Northfield Equipment Rentals Ltd", and companies of one owner are often called like that. The record itself says that two companies were not checked. *Cure:* compare with the names of the customer's other companies too. Where another one fits, and with a longer name than ours: no draft; where both fit alike: a doubt, "It may be made out to another company", without naming it. Test with two companies, one name inside the other.
4. **Whoever checks the draft does not see that there is a doubt.** The marks stand only in `file_readings`. The draft itself shows nothing, the approver is not told so, and the workflow gets "made" with an empty reason. A person who opens the draft sees a clean bill, although the paper said 1,940.00 or named another account. The marks also go when the words of the email go, which may be after 30 days, while the draft may still be open. *Cure, three small parts:* (a) the step also gives back how many places there are to look at, a number and no word, so that a workflow can tell a person; (b) it cannot be approved unless "Papers that were read" stands on the page of that record type, or the approver reads in plain words that the doubts are not shown on the draft; (c) when the words go, only marks that repeat the paper go. Our own fixed sentences (another account, a strange address) stay.
5. **The AI service away for a few seconds: every paper is given up for good.** A failed try clears `asked_at`, the pass comes round every second, and after three tries the paper is "refused". That is three seconds, not "tried as any step, then told". Where the call failed on the way, each try also counts with its whole reservation, so an hour's trouble refuses every bill that arrives and uses up the month's share. *Cure:* a growing pause between the tries, as the steps of a run have (ten tries), and the row says that it waits. A failure of which the reader says that nothing was charged costs nothing. Test: a reader that fails three times and then answers.

## Shoulds (they hold up nothing)
**A**
- "Undo fill" takes away the paper's lines also where the person has corrected them since. The text beside the code says that what was typed stays. Keep a line that was changed, or ask.
- Money fields go to the reader without their currency (`currency: null` in `paperTargetOf`), although the design knows it. So "CAD 10.00" in a CAD field gets a "Check", and "all amounts in US dollars" at the foot of a paper gets none. Give the field's currency, and ask the paper's own beside the addressee.

**B and C**
- `ACCOUNT_LIKE` knows only the form of an IBAN. "New account 000123456789, routing 011000015" in a text field gets no doubt. Its sentence also names a column, so whoever does not read the mailbox sees only "And 1 more". Make it one of the fixed ones.
- Two notices repeat the name of a sheet of the file ("Not taken as a line: …", "Sheet … is long") and pass as fixed sentences, so they are shown to people who do not read the mailbox. Give them `quotes`.
- "No word of the paper" to the body is not true: a refusal repeats the addressee (up to 120 signs a stranger wrote) and names that were not found, and this stays in the run's journal after the email is blanked. Give the body a fixed sentence, or correct the claim.
- `file_reading_answered` asks neither whether the run is under way nor who asks. The first is on purpose. Let it ask for the robot or whose start it is, or correct the owner's list.
- A text field that keeps a record's ID is not known as such in the workflow (`picks` is not given), so an ID printed on a paper would be written into it. Leave such fields out.
- A stranger with 40 papers fills the day, and real bills wait. Say to the approver that a condition on the sender keeps that away.
- `#from` reads every email of the company to find one: name the message in the call.

## The nine musts of the design read
Cured in code: 3 (the field is named, another account is always told, a bank field only where it was ticked), 4 (drafts count, same key, in the transaction; the twin under another number is a doubt), 6 (digest first, 0279's own lock, a share, a number for 24 hours), 7 (beside the pass, one for each customer), 9 (order line found by thing and order; a required link missing: no draft). Partly: 2 (must 1 here), 5 (must 3), 8 (right in the list; musts 2 and 4 are its other side). 1 is postponed.
**RULE ZERO:** holds. No type, field or trade is named; the tests stand on reed slips and a kite festival.
**Papers as instructions:** hold. One question, no tools; the answer only goes into fields that were ticked; the sums, the names and the double are fixed code.
**Controls:** thirteen, each on the line it names. None for the sender's address: add one with must 1.
**Join:** 0413, reader 295 and shards 860 to 862 are free against main b4d5630f7b.

## The owner's list, from the migration
Complete in functions, tables and logins, and your five additions are in it (two of them marked "later"). To correct or add, in plain words:
- `_answered`: "whoever holds the number of the call; it is not asked who it is" (until the should above).
- The look at a bank field, at the sender's address and at "is it here already" is no function of its own. The program reads those tables with the login for company data (`north_star_module_runtime`), without asking whether this person may read the field. The list names another login.
- The same kind of look finds the lines of an order (`#fitting`). It is missing in the list.
- New in kind: one step of a workflow may make a record with up to 500 lines; until now one step made one record.
- The part that runs workflows needs the login of the file check (`north_star_document_scanner`) as well. Say that it is a second login for that program.
- "It waits, nothing is lost" is true for the limits, not for an AI service that is away (must 5).
