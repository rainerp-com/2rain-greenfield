Verdict: REVISE
f4f42c866b713eb11830d9c3615885733c117852

Read: `git diff 9b5bcb8122...f4f42c866b`, with the migrations before it that it changes. Read only; no test was run. "0414" below is `db/migrations/0414_file_starts.sql`.

One must. It is a small change in one function, with one test and one control. The rest of the slice does what the order and the design read asked.

## Must

**1. One busy workflow keeps every other one waiting, in every company of the customer. 0414:238-247 (`file_start_next`).**

The function first counts all running file starts of the whole customer and stops at 50 running (`file_runs >= 50`) or 100 started in an hour (line 244). Only after that does it look at each workflow by itself. It always serves the workflow with the oldest waiting file first (line 247), and companies are not told apart there. A run whose paper has to wait (the day is full, the month's money is used up, no limit is set yet, the reader is away) stays RUNNABLE, so it keeps its place among the 50.

How it goes wrong:
- A workflow is approved for 20 papers a day. Somebody puts 200 photos on its records. 20 are read; the next 50 runs stand still until tomorrow. No other workflow that begins with a file starts meanwhile, also not in another company, although its own day is empty. The next day 20 places come free and the same workflow, whose files are the oldest, takes them again. This goes on for more than a week.
- When the money of the month is used up or no limit is set, it lasts until somebody changes that.
- Without any waiting paper too: 1,000 photos on one type hold up all others for about ten hours. The look at one workflow's own hour (120) can never help, because all files together stop at 100.
- The same 50 runs take half of the 100 places that files share with mail.

The comment on line 245, "one that is full holds up no other", is therefore not true.

*Cure:*
- a lane is a workflow AND a company (group and pick by both);
- a lane is passed over when it has about 10 RUNNABLE file runs, or when one of its runs already waits for a day, a month's limit or the reader. One run is enough to find out that it goes on;
- lanes take turns: the one with the fewest starts in the last hour first, then the oldest file;
- the totals (50, 100, and the share with mail) stay as they are.

*Test:* one workflow whose papers for the day are used up and with 70 more files waiting; a second workflow, and the first one in a second company, still start in the same pass. *Control:* without the look at the lane, that test goes red.

Mail (0412) has the same order of asking, with 100. It was accepted and need not change in this slice, but write it down as known, or cure both with the same lines.

## Shoulds

Please take 1 to 4 in the same round; they are small.

1. **Who hands in can see the run.** `workflow-answers.ts`, `runs()`: a run by an email is told only to those who may stop runs or whose start it is. A run by a file carries the record the file stands on, so whoever may read that record sees the run, its steps by name, its times and why it stopped. No words, figures, or names of what was made are told (checked). But the record of this slice says such a person "sees nothing of what is made", and a stop, or a further step after the reading, is a hint. Cure: tell a run by a file as one by an email, only to `mayStop` or `mine`; or correct the sentence. Add a line to the test with the person who may only hand in.
2. **Wrong words for a run by a file.** `byMail` in `workflow-answers.ts` is true for it too, so its picture says "An email starts it." (`workflow-acts.ts:464`). `readPaper` has no words of its own there and becomes "It looked at the time." (line 118); that is so for mail too.
3. **A reading that is refused and told to nobody.** `workflow-papers.ts:475` (`#handedIn`): when the person whose start it is may open files of that type but not this very record, the workflow gets "refused" and no line appears in the list "Papers that were read". Better: stand still, as with a lost right, so that somebody hears of it.
4. **What became of a file that started nothing.** `files_lost` leaves out files whose start was ended or replaced before their turn, and `workflow-clock-acts.ts:166` says "paused or taken off" also when the workflow now asks for another field. Count them, and name that reason.
5. **Cost of the question about the person.** `file_kept_from` (0414:150) reads the whole design each time. In `file_start_next` it may run up to 200 times for each lane while the customer's lock on starts is held, and it runs again for each waiting run in each pass. The part that hangs on the person and the type is the same for the whole lane: ask it once there. Measure with a large design.
6. **The trigger on files** (0414:161) asks about the person before it looks whether there is any start by a file. Turn it round: most companies have none, and then one look in the small index is all.
7. **Tests that are missing.** No test of its own for the last look before a write (`workflow_lock_runnable_effect`) nor for `paper_call`; none that the new functions refuse where people sign in for real; the mail side of the shared part has no control. All rest on lines that are right by reading.
8. **For the read of a real reader:** `neverTakenUp` (`workflow-papers.ts:222`) counts every answer of 400 and above as free. A gateway that gives up in the middle (504, 408) may have been charged. Decide it with the service that is chosen.

## The musts of the design read

| Design read | Code | Test and control |
|---|---|---|
| 1. One share with mail | the shared sums in both functions, files alone 50 and 100, files asked first | a workflow begun by a record still starts; `file-share-with-mail`. See the must above for what it leaves open |
| 2. The right of the person is asked anew | one inner question, `file_kept_from`, which no login may call: when the start is set (for the type), at its turn, before each step, when the bytes are opened, at the beginning and end of a reading, and before a write | rights taken away between; `file-right-asked-anew`, `file-taken-off` |
| 3. The list goes only to who may see both | `handed` in `file_readings_read`: may open files of the type handed in AND see files of the type made; not when the file is taken off | the person who may only hand in sees no row and no count; `file-list-to-its-readers` |
| 4. A type shared by all companies | refused in words by the compiler; the company is compared in the trigger and again at the run | two companies and a shared type; `file-of-its-company` |
| 5. The full list of what changes | complete; type and field go into columns that the approval already seals | a change of field needs a new approval |

Rulings: held. One trigger after the insert, the writer of files not rewritten; no loop; once for a file and a workflow; no marks about a sender; only file number 1.

The three shoulds of the second code read: done. The photo button is off while a paper is read; a longer name that does not hold ours is a doubt and no longer a refusal; a call that broke off counts, unless it was never taken up. Each has a test.

## What I checked and found right

1. **The right of the person.** A right lost, a person gone, a role changed: it stands still, "may not". The file taken off, its record archived: it stands still, "the file is gone". When that happens between the answer and the draft, no draft is made. A file replaced by a new version is a new file, and the old one goes its own way. A file put back starts nothing; it must be handed in again.
2. **Who hands in** gets no right and learns nothing by an error: the trigger never refuses. The robot opens only the one file the run began with. Words in a photo come back as values that are checked against the form, never as orders.
3. **Once only.** The mark, the row and the run are made in one transaction, with a unique key for file and workflow. Two workers, and one that dies, are tested. The same bytes again end as "It was there already", without asking the service, also when they came by email or stand on a second record.
4. **The trigger** takes in nothing that could make a Save fail: the company is checked by the table before it is read as a number, and a second insert is passed over. If the function itself failed, the Save would fail with it, as with every trigger; I found no way to that. Files made here, by robots, from customers' pages, on a shared type, or from before the start begin nothing. A draft that carries its own file begins no loop (tested).
5. **Limits:** 500 open for one workflow, papers a day for each workflow and type, one limit for the month.
6. **Functions.** All run with a fixed search path; customer and environment come from the trusted setting; the new table has forced row security, no rights given to any login, and nothing can be deleted. The eight changed bodies were compared with those before: the patch stops unless each text stands exactly once, and no protection is lost. `paper_call` went from "stable" to "volatile" because it asks the person's right. `file_readings.message_id` may now be empty, but exactly one of email and file must be there.
7. **Locks.** The one new lock is taken inside a function that runs with the owner's rights, so the worker's login needs no new right.
8. **Closed.** No deployment brings a reader. In the real sign-in, setting, handing out and the making of the run each refuse, the design cannot be saved, and the list is empty.
9. **The service** gets the file, the form and the fixed instructions, only under the agreed purpose, as in slice B; nothing of who handed it in.
10. **The draft:** doubts are marked, the totals are compared by the same writer as before, nothing is issued or posted by itself.
11. **The page of a phone:** no new script and no wider permission; the button is a copy of the one beside it with its own words, set as text.
12. **RULE ZERO:** no type, field, paper or trade is named in the program. The tests use a made-up type.
13. **Controls:** the seven new ones each break a line that stands once, and by reading each goes red for its own reason. No test still looks for the old words "Choose the mailbox" on the list of clocks.
14. **Texts:** no names of people, other products or private projects, and no description of a weak spot that is open now.

## For who joins it

- **Numbers.** 0408 to 0412 are taken on main; batch 290 takes 0413 to 0415 and batch 291 takes 0416 to 0419. Batch 291 already holds this branch's 0408 (the clock) as 0418, with the same content: drop ours. The mail and paper migrations (0409 to 0414 here) come after 0419, in the same order.
- **Reader numbers.** 293 to 296 here clash. Batch 291 uses up to 308 and calls the clock's one `CLOCK_TRIGGER_SURFACE_READER` (304). Ours for mail, papers and files come after 308.
- **The lock of the clock.** `workflow-clock.ts:159` here waits for a lock with the worker's login, which main allows only to try one. Batch 291 already tries instead (its line 241): keep the version of 291.
- **Stated whole in more than one migration.** `workflow_standing`, `workflow_lock_runnable_effect` and `workflow_record_trigger_scope` (0408, 0412, 0414 here), `mail_start_next` (0412, 0414), `paper_call`, `file_reading_begin`, `file_readings_kept`, `file_readings_read` (0413, 0414). 0414 changes them by text and stops by itself when the text before it is different. A later migration that states one whole must take over the lines of 0414. Batch 291's 0419 touches none of them.
- **Also stated again:** the checks `workflow_definitions_record_trigger_shape`, `workflow_instances_trigger_source` and `schedules_active_next`, and the triggers `workflow_clock_set` and `workflow_clock_instance`.
- **To make anew:** the snapshot, the pins of company rules, the count of tables (399 here), the count of controls (2718 here), the shards (863 is new here) and their time budgets, and the list of what points at a record in a merge.

## For the owner

**In one sentence:** when a company turns this on, a photo that anybody with the right to add a file puts on that kind of record goes to the AI service without a further press, and it is opened with the rights of the person whose start it is.

| New or wider | What it means |
|---|---|
| Table `file_starts` | It remembers for each file which workflow it started, or why it started none. |
| Trigger on files (`file_starts_decide`) | With every file that a person puts on a record, it is noted at once which workflows begin with it. |
| `file_start_put` (the application) | Somebody who may set clocks lets a workflow begin with files, or go on after a pause, in their own name. |
| `file_start_set` (inside) | It refuses that when the person may not open such files, and always where people sign in for real. |
| `file_start_next` (the worker) | It hands out the next waiting file, within the limits. |
| `file_start_failed` (the worker) | It tries a start that did not work again later, and gives up after the fifth time. |
| `file_of_run` (the worker) | It says before each step whether the run may still have its file. |
| `workflow_file_instance` (inside) | It makes sure that run, file, person and company belong together. |
| `file_starts_it`, `file_by_person`, `file_opened_by`, `file_kept_from` (inside, no login) | The questions behind it: does this field start it, did a person put it there, may this person open it, and may they still. |
| `workflow_instances`, one more column (`file_id`) | A run can now name the file it began with. |
| `file_readings`, email may be empty | A paper that was read may now come from a file instead of an email, always exactly one of the two. |
| `file_readings_read` (wider) | The list "Papers that were read" also shows papers from files, to those who may open the file and see the files of what was made. |
| `paper_call` (wider) | The worker may open the one file that was handed in, not only one of an email. |
| `file_reading_begin`, `file_readings_kept` (changed) | They note a file in the place of an email, with the same once-only rule. |
| `mail_start_next` (narrower) | Mail and files share one part of the starts. |
| `workflow_record_trigger_scope`, `workflow_lock_runnable_effect` (changed) | A run that began with a file is checked like the others before it writes. |
| `workflow_standing` (wider) | The list of clocks also shows the starts by files. |
