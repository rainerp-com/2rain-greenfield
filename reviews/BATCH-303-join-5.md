Verdict: REVISE
2e87435a762cd23138f0f79ae080470e387eb661

The fifth read of the join BATCH-303, with git only; nothing was run. Read: the difference 9007c315f8..2e87435a76. The pieces that came in were read by others and are not read again; read is what the join did with them: every conflict as it was resolved, the commits after each merge, and the four places the handoff names.

## Musts

1. **Thirteen new tables stand without the guard that keeps the apps' login from writing.** Every table of `platform` and `north_star_internal` but five carries the trigger `program_never_writes`; `program_guard_tables()` puts it on, and it comes last (agreement join-traps). Its last call stands at the end of 0465. After it, 0466 makes `file_text_reads` and `file_texts`, and 0467 makes the eleven `erasing_*` tables. The picture of the database at this commit has the trigger on none of the thirteen. No login has a grant on them, so I saw no way in today; it is the second wall that is missing, for functions that run with more rights. Two tests read exactly this from the database and must be red here: `program-door` ("the answering login writes five tables …") and `batch-297-closed` ("no table of the platform is left out of the guard").
   Cure: `SELECT north_star_internal.program_guard_tables();` as the last line of 0467 (it covers 0466 too), and the picture of the database made anew. When the numbers move again with 298 and 301, the call has to stand after the last migration that makes a table. Run the two tests by name.

## Shoulds

1. **`no_bill_yet_words` contradicts itself in the list of E1.** Its column `words` is "held", which by 0467 means that a fact of the books rests on it, but the table itself holds nothing (`holds` is empty). It is the only such row in the whole list. The column carries a reason a person typed, up to 500 characters (kinds `month` and `good`), and the name of a paper: words that may be somebody's, which would then stay for ever with nothing said about why. Choose one: the table holds "a booking in the books", as `no_bill_yet_takes` does; or the words go whole. Nothing is erased yet, so it is no must; it has to be right before E2.
2. **The owner's list says "No new role, tick or clock".** With E1 inside there is a new tick of a role ("May press “Do not erase”"), a new job of the worker (`watchErasing`, looks every minute, one night a day at most) and a new passkey kind (`eraseByRule`), all closed by `eraseRules`. The tick and the passkey kind are told further down, the job is not. Put the sentence right and name the job.
3. **What the assistant's "under" rests on is not written down.** `#list` asks the list of the type at the top of the tree (`treeScope.queryId`), but only the list of the rows is noted among what the chat has read. An answer "these stand under that machine" tells of the machine too. Note that list as well, where `under` was asked. Seen in the code, not tried.
4. **"Checked in the lane" still says only CHECKS.** Known; it has to be the runs of the JOINED tree. "0453 to 0467 keep their order" is 0468 by now.

## The four places

- **0467, the second block of answers.** All 60 tables were held against their definitions, and the 17 columns. Beside should 1 each answer fits what the column holds: the words of chats, tasks, proofs and jobs go; the words and small copy of a file go; bank lines, matches, wear, month-end drafts and held stock are held, with the reasons typed there, as E1 itself does for a voided deposit. What stands as "no words" is a closed word, an ID, a digest of something random, or a setting.
- **`erasing_waits`.** A request that was taken back no longer waits: `withdrawn_at` is what says so, the status stays. A job over many records makes a record wait while it runs or is paused and has not come to it; one that is only shown has begun nothing, and one that is stopped or done lets go. Each company's own reason stays its own.
- **0460, hours after the zone changed.** The three functions agree: what is moved is read, judged and told in the zone of the moment of the decision, and a booking by days keeps its own. `booking_guard_plan` still returns early where nothing new is occupied, so a shortened booking is not judged again; a hold that is confirmed is judged in the zone of now, which is right, for its moment did not move. `booking_move_open` gives back what was typed where it is the same hour, so nothing changes for a company that never changed its zone. Both shoulds of the fourth read are cured, each with a test and a control.
- **`workflow-answers.ts`.** The app never gives the reason: an ask that brings values for an act that only moves a stage is refused before it is written down, and the form says who fills it in. What the person typed is part of what the yes is bound to, and the act is done with exactly that. Without it there is a form and nothing to say yes to. The right to the act and the record is asked before the form is shown; a workflow's proposals go the way they went.
- **`session.ts`.** "Under" is part of the question a page mark is held against, so page two cannot be asked under another record; the check of the rows before goes by the same record; a wrong shape of it is refused; with "by", "figures" or "rows" it is refused in words. The search by other names keeps 298's pages, and one that was found by another name is asked about, never taken.

## What else was looked at and holds

- **Functions of the database:** by a script over the four pictures, no line that 298 or 303 had added to a function was lost, but the old number of the file room in `carry_record_files`, which was meant to go. The rights that went belong to functions 298 replaced.
- **298's calendar:** "turn back" and the history of an app take the day by the calendar of its moment.
- **Who looks in files:** a person and an AI employee; a scheduled run and an app do not.
- **An outside form** is drawn by the preview alone.
- **Lists:** 936 PostgreSQL suites, each in `ci.yml` once; no job stands twice; no conflict mark is left. The original text of all 1,400 controls in the files this difference touches stands exactly once.
- **RULE ZERO:** the join names no type, trade or page.

## For the owner

Beside should 2 the list is complete for what I compared: the login that reads the words of files, the tables, the two rights and the two openings stand there in plain sentences.

## What I could not check

That tests and controls ran, and that the recorded words of customer B changed only by what the pieces brought.
