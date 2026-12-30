Verdict: REVISE
9d266ca7f607a0781dda7375051d79c204a12d81

Design read of slice D, "a file that is handed in starts a workflow". Read in the code at that commit; nothing was run. The shape is right: a start beside the one by email, the same step, the same draft. RULE ZERO holds: any type, any files field, no page, no name in code. Five musts, each with its cure. Build on with them; no second design read is needed. The code read looks at them.

## Musts

**1. Files and mail together would use up all starts, and then records and clocks start nothing.**
0067 allows 600 starts an hour, 200 running and 10,000 open for one customer. Mail may take 300 (up to 500 if a mailbox was given more), 100 and 5,000 of them. The design gives files another 300 and 100 beside that. Together that is everything, or more. A bulk upload on a day with much mail then puts off every start by a record or a clock, and what is over 10,000 put off is never tried again by itself (0067, "overflow").
*Cure:* one share for both. In the three sums of `mail_start_next` and of `file_start_next` a run counts when it began with an email OR a file, against the marks mail has today. Files alone have at most 100 starts an hour and 50 running, so that mail is not starved. The worker asks for files before mail, so that a flood of mail does not keep a person's photo waiting. 500 open for one workflow stays. Test: with both full, a workflow that begins with a record still starts.

**2. A file that was taken off is still read and still becomes a draft, and nobody asks the right "anew at each step".**
The design asks only "before its turn". After that it relies on the function of the file store, `platform.read_document_version`. That one opens a file that was taken off, on purpose (0370 says so at its head). So a photo taken off a minute after Save, because it was the wrong one or a private one, can still go to the AI service. An archived record it does refuse. (Taking files off is itself still closed; this has to hold on the day it opens.)
And no function there is can ask for ANOTHER person: `document_fields` and `document_granted` ask only whoever the connection says it is. The worker's login has no person, and at the last look before a write the connection is the robot. So "whose start it is, asked anew" cannot be kept with "nothing else is new".
*Cure:* one internal function, `north_star_internal.file_kept_from(run's start)`, as `mail_kept_from` is for mail. It answers null, or why not: taken off (`document_link_off`), record archived or no longer in that company (`document_record_revision`), the person may not OPEN the files of that type (`document_fields(…, 'download')` and the rule of the category; to see the list of files is not enough). It asks the file store's own functions with the person put in for the question and put back after it, as 0117 does (`set_config`, the earlier value put back). No second copy of the rights, and no login may call it. It is asked in five places: when the start is set, at its turn, when the run is loaded for each step, when the bytes are opened, and in `workflow_lock_runnable_effect` before the write. No new lock is needed for the last one: a file taken off in that very second leaves a draft, which a person looks at.
Tests: taken off between start and reading: the reader is never asked. Taken off between the answer and the draft: no draft. The person loses the right to open files in between: the run stops and says so.

**3. The list would tell a person who may only hand in what is in the company's other records.**
The design shows "all of a row" to whoever may see the file on its record. That is every person who hands in. But the reasons and marks say more than the paper does: "Another … with this number and … is there already", "another bank account than the one we have", "worked out as 4650.00", who was found and who was not. For mail the reader of a mailbox was named for it; handing in is meant for many.
*Cure:* all of a row only to who may open that file AND may see the files of the type it was read into (`document_fields(company, handed-in type, 'download')` and `document_fields(company, record_type, 'view')`, both in `file_readings_read`), and the file is not taken off. Everybody else as today: only through the record that was made, with the fixed sentences. No row at all for the others, also not that one was refused. A company that wants the person told lets its workflow tell them.
Test: the person of the proof, who may add a file and may not see what is made of it, sees no row, no count and no reason.

**4. A type that is shared by all companies.**
Its files stand under "shared" and under no company; a start belongs to one company. Taken as written, either nothing ever starts and nobody is told why, or one photo starts a workflow in every company that has a start on that type and makes a draft in each. The second mixes companies.
*Cure:* the compiler refuses such a start in words: "Files of this type belong to no company, so they can start nothing. Choose a type that belongs to a company." In the database the start's company must be the company the file stands under (`owner_scope`), asked when the row is written and again by the trigger of the run. Test with two companies and one shared type.

**5. The list of what is new leaves out what the approval rests on.**
"One column on the run and one on file_readings … nothing else is new" is not complete. How a file may start a workflow has to be stored with the workflow and be part of what was approved, as 0412 did for mail: a column on `workflow_definitions`, in `workflow_definition_digest` AND in `workflow_bind_release_approval`. Without these two the type and field could differ from what somebody said yes to, and nothing would notice.
*Cure:* take the full list below into the record, and a test that another field needs a new approval.

## Rulings (go on with these)

- **In one transaction: yes.** Save calls `apply_form_documents`, a file added later `publish_document_upload`; both end in one INSERT into `platform.document_versions`, in the transaction of the press. Write the rows of the starts with ONE trigger after that INSERT. Do not write `document_publish_stage` whole again: it was already replaced several times, and a join loses lines there. The login stays `north_star_runtime` and gets nothing; neither does the person. The trigger must refuse nobody's Save: it only inserts, one row for each start that stands, `ON CONFLICT DO NOTHING`.
- **Who put it there is kept, not guessed:** `actor_id` and `generated_source` of that very row. It counts as handed in only if (a) `generated_source` is empty, (b) the actor has a staff account, and (c) `is_not_a_person` says no. All three are needed: `is_not_a_person` alone answers "a person" for a customer who uses a link. Ask this first and leave at once, because an upload by a customer's link has another login. Never a word like "robot" from the program.
- **Loops: none is left.** A workflow's file has the robot as its actor. A paper made here has a source. No path there is copies files to a copied record, and no import or bulk action puts files on records. A file never moves: its row cannot be changed. Putting back a file that was taken off writes no new row there, so it starts nothing; to start again, it is handed in again. Control: without (c) the robot's own file starts a second run.
- **A thousand files at once:** a thousand rows, which wait. One workflow starts at most 120 an hour (0067), and the papers a day stand after that. Nothing is lost.
- **Twice, two workers, a stop:** key of the row = file and workflow; a unique key on the run for the same pair; run and mark in one transaction. As mail. Two forms with the same bytes: the digest and the writer's source key are the same for both ways, so one draft. If that draft was archived, the photo makes a new one: that is the writer's rule and right.
- **Paused, ended, the person left:** as mail. The row says why, nothing is caught up later, and a start whose person may have none any more stops with "holder". A person who only lost the right to that file: "noRight", and the start stays.
- **Papers a day** count for one workflow and type (0413). A workflow has one way to begin, so mail and files do NOT share that number; they share only the part of the monthly limit. Correct the sentence, not the code.
- **The run is told:** the moment, the type and the ID of the record the file stands on, and nothing of the file. Its name stays out, as you say. The text of a photo goes only to the reader and comes back through `admitPaper`, as with mail: a value and never an order.
- **`file: 1`** is the one file; any other number is refused.
- **No sender:** skip all three marks about it, also "This came from an address we do not have for them", which today stands whenever the grant names a sender field. A grant with a sender field under a file start is refused by the compiler, or the approver believes in a check that is never made.
- **Closed:** `staff_store_mode = 'pilot'` refuses in `file_start_put`, `file_start_next` and the trigger of the run, as mail's three do. The reader is still composed by no deployment.
- **The words of a paper** after a year: yes. `file_readings.message_id` may then be empty: exactly one of email and file is set, and the new column joins those that `file_readings_kept` holds unchanged.
- **Smaller way considered:** the start "a record is created" with a file of that record. It would run for whoever handed in and miss a file added later. The order asks for the email way, so your way stands. Nothing in the design is bigger than it needs to be.

## Shoulds

- Three sentences speak of an email and will be wrong here: "This email has no file number …", "it stands with its email", "a workflow that an email starts" (the assistant's line).
- The list of clocks says beside the start how many files wait and how many came to nothing while it was paused or its person was gone. Otherwise a photo is handed in and nobody ever hears that nothing was made of it.
- The triggers `workflow_clock_set` and `workflow_clock_instance`, and the index `workflow_instances_clock_start_key`, have conditions that leave out mail by name. They need the file too, or a file start is checked as a clock and refused.
- The 100 MB of files count a photo twice, once on each record, though its bytes are stored once. Say it in the record; do not change it here.
- HEIC: a run that is refused with the reason is right.

## The owner's list, complete (all closed; no new login, role or right)

| What | Login | In plain words |
|---|---|---|
| table `platform.file_starts` | none directly | Which file was handed in, for which workflow, and what became of it |
| a column on `workflow_definitions`, and its place in what is approved (two functions changed) | - | Which type and field a file has to be put on is part of what somebody said yes to |
| a column on the run and one on `file_readings` (which may now have no email) | - | Which file began this run, and which file was read |
| a trigger on `document_versions` | none; it runs with every file that is put on a record | When a person puts a file on a record, it is noted at once which workflows begin with it |
| `platform.file_start_put` | `north_star_runtime` | A person says that a workflow may begin with handed-in files, or lets their own go on. Only who may set clocks and may open those files |
| `platform.file_start_next`, `platform.file_start_failed` | `north_star_workflow_worker` | The next file whose turn it is, within the limits; and one whose start failed, five times at most |
| `platform.file_of_run` (new to your list; as `mail_of_run`) | `north_star_workflow_worker` | Which file a run began with, asked anew before each step, or why it may not have it |
| `north_star_internal.file_kept_from`, the check when a start is set, the check when a run is made | none | Is the file still there, and may the person whose start it is still open it |
| changed: `mail_start_next` | as today | Mail and files share one part of the starts |
| changed: `workflow_record_trigger_scope`, `workflow_lock_runnable_effect`, `workflow_standing` | as today | The run knows its file; the last look before a write asks for it; the list of clocks shows this start |
| changed: `paper_call`, `file_reading_begin`, `file_readings_kept`, `file_readings_read` | as today | A paper may come from a file that was handed in; its row is shown only as in must 3 |

One sentence for the owner on top: **once a company turns this on, a photo that anybody with the right to add a file puts on that kind of record goes to the AI service without a further press, and it is opened with the rights of the person whose start it is, not of the one who handed it in.**
