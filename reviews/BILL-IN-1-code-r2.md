Verdict: ACCEPT
9b5bcb8122ed79f920336caa514bff2954558aa8

Read with git only, 755f350224..9b5bcb8122: the five musts and what their cures touch, and "Take photo". Nothing was run; the runs named below are the lane's own.

A, B and C can land. B and C land together, closed as now: no deployment brings a reader, and filling stays closed in the real sign-in.

## The five musts
1. **A forged sender: cured.** The check is read beside the file, and everything that is not "passed" gets a mark, whatever address is written there. A failed check has a sentence of its own. Test with our own true address, not checked and failed.
2. **A stop after the draft: cured.** Record, lines, file, marks and "it was made" are written in one transaction (`#settled` inside the writer's `kept`). If settling is refused, there is no draft. If the words of the email are taken away in that very moment, the kept row refuses and the draft falls with it. The test stops it exactly there, and the next try makes the draft with all three doubts.
3. **A sister company: cured.** The longer name that stands on the paper counts, and the other names come from this customer only. Both alike, or a shortened name: a doubt that names nobody. Tested both ways round.
4. **The doubts are told: cured.** The step gives their number and one fixed sentence, no word of the paper. The approver reads whether the page of that type shows the doubts, asked of every record page, with the column and without a condition. Our own fixed sentences and the number stay when the words go. The database itself holds that: a row may only be emptied to exactly what `paper_marks_left` leaves.
5. **The AI service away: cured.** Ten tries, pauses from 10 seconds to six hours, 15 hours in all (added up again: right). The row says that it waits, and a failed call gives its reservation back, as was ordered.

**Controls:** three new ones and the one of the addressee. Each of the sixteen names a line that stands exactly once in its file.
**RULE ZERO:** holds. No type, field or trade in the new code; `standsOnPageOf` asks by type, source and column.

## A photo from a phone, read as code
Right as the small step that was ordered. The button is a copy of the one that is there and goes the same road: made smaller, checked, read, marked, nothing saved. It stands only where filling is offered, on every form, so it opens nothing new and needs no right. A desk does not show it (tested).
**Ruling:** "the same way as an email" is not reached by this, and the record says so honestly. A photo handed in to a list starts no workflow yet. That is a slice of its own (a start, its right, its place among the starts) and holds up nothing here. It should be for any file and any type, not for photos of bills.

## Shoulds (they hold up nothing)
- **A photo can vanish without a word.** While a file is being read only "Fill from file" is switched off. "Take photo" stays on, and `run` drops the picture silently. Switch it off as well.
- **Another company's name inside our address.** We are "ABC", a sister is "Delta", the paper says "ABC, 4 Delta Road": the longer name wins and the paper is refused, though it is ours. It is told and can be entered by hand. Better: refuse only where the longer name holds ours, or ours does not stand there; otherwise a doubt.
- **What a failed call did cost.** An error that says nothing now counts as free. A line that breaks in the middle of an answer may have been charged. The comment in `file-read.ts` tells whoever writes the reader; make it a point of the read when a real reader is composed. Until then nothing can be spent.
- "The AI service gave no answer" is also said when our own check of the file was away. Say "The paper could not be read yet".
- Taking the list off the page later is told to nobody. The workflow still gets the number; good enough for now.
- Of the earlier list still open, as the record says: an account number that is no IBAN in a text field, "Undo fill" and corrected lines, the currency given to the reader, a field that keeps a record's ID, 40 papers of a stranger, `#from` reading every email.

## The owner's list, brought up to date
The table in the record is right; all six corrections are in it. In plain words, nothing of it is on by default:

| What | Login | In a sentence |
|---|---|---|
| `platform.file_reading_begin`, `_settle` | `north_star_runtime`, writes | For a run that is under way, its own call, by its robot or whose start it is: may the reader be asked now, and what became of the paper. New: what became of it is written together with the draft |
| `platform.file_reading_answered` | the same, writes | Keeps the answer once, and what it did cost. It does not ask who calls, only for the number of the call. New: sets the pause until the next try |
| Purpose `paper` in the monthly limit | the same, writes | Papers have a share and a number a day of their own |
| Looks at a bank field, a sender's address, the fitting order line, "is it here already?" | `north_star_module_runtime`, reads | No function of their own. They do not ask whether this person may read the field, and give back only "the same", "another", "none" or "there is one" |
| **New:** names of all companies of this customer | `north_star_module_runtime`, reads | So that a sister company's paper makes no draft here. Her name is told to nobody |
| One step makes a record with up to 500 lines | `north_star_runtime`, writes | New in kind: until now one record for each step |
| A robot puts a file on a record; the file check for the program that runs workflows | `north_star_runtime`, `north_star_document_scanner`, write | New in kind, and a second login for that program |
| `platform.mail_in_file` (exists, unchanged) | `north_star_runtime`, reads | A run opens the files of its one email. New: it also uses what the mail service said of the sender |
| `north_star_internal.file_readings_read` | `north_star_module_runtime`, reads | The list. Everything to who reads the mailbox; to others only records they may open, fixed sentences and a number |
| `platform.file_readings_blank`, and a trigger on `mail_received` | `north_star_workflow_worker`; the trigger has none | The words of a paper go after a year or with its email. **New:** the number of doubts and our own fixed sentences stay |
| **Add for completeness:** `paper_mark_fixed`, `paper_marks_left`, `paper_call`, `file_readings_kept` | no login may call them | Helpers inside the database. They open nothing |
| Table `platform.file_readings` | none directly | Which file was read, what was answered, what came of it |
| "Take photo", and "Fill from file" with lines | nothing new | Local demo only |

The sentence for the owner stays the first one: once a company turns this on, papers that strangers send go to the AI service without anybody pressing a button.

## At the join
0413 is free against main b4d5630f7b. The schema snapshot was taken anew and must be again after the join. The two tests the record calls red before this work (`company-rule`, `engine-one-list-away`) have to be green there; the second one wants a test for the engines of clocks and mail.
