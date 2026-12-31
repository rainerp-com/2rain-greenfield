Verdict: ACCEPT
9e62aba19d655bc2e9ecce02aa012d2ad5a075c9

The ninth read of the join BATCH-303, with git only; nothing was run. Read: the whole difference 6ac682daec..9e62aba19d. That is 4c3a964272 and, on top of it, one word in each of five records.

## Musts

None.

## Shoulds (none has to hold up the landing; the next batch can bring them)

1. **`docs/operations/staff-signin.md`, "Room for files", still says "Until that is said, each company has 2 GiB; after it, 100 GiB".** While `moreFiles` is shut it is 100 MiB, before and after `--server-gib`. The command now shows the right number ("0.10 GiB"), so the page and the command contradict each other. Beside it the command says "so each has little room. Say it with --server-gib", which changes nothing for the company while the word is shut. Cure: one sentence in the page, and in the command, that this waits for `staff open-kinds moreFiles`, and that `--gib` works before it.
2. **The control `currency-card-home-money` (CURRENCY-1) names a test that stands nowhere:** "the card is refused where the books are in another currency than its own". The card connection is gone since PAY-ONLINE-1 (`currency-settle.test.ts` says so itself), and its case went with it. It is so on main too, and this batch does not change the entry, so its landing does not run it; run by its name it cannot be red for its reason. Cure: take the entry off, or point it to a case that still reaches that line of 0451.
3. **Two records say less than is true:** FILE-TYPES-1 "the last difference is to be read" (it was, ACCEPT at 4646c0e62e), and RECORD-TREE-1 "Status: DESIGN", though its slices 1 and 2 are built, read and in this batch.

## By the join

- **`created-files.ts`:** a place without kinds now takes what `EVERY_FILE` says, the same constant as the pages and the door. So a button may no longer carry files from such a place into one that takes only PDF, JPEG and PNG, or only 20 MB: right, for the first may hold a Word file. No live design can have such a pair, for the files of a button (0473) are on no main yet. `documents.ts` imports nothing, so the constant is there when the file loads. While `moreFiles` is shut nothing new comes in by this: the files are there already, and the database asks the place for each one.
- **`file_room_usual(t, e)`:** one function says the number, `file_rooms` and the installer's command both ask it, and the sum over all companies asks it for each. The old one without arguments is called nowhere. The right to run it is taken from everybody, as before. The check for the old number leaves out this function and no other. The picture of the database has exactly these two functions anew and one name of a right. The test asks the command itself while the word is shut.
- **`turn` in `part-pairs-parts.ts`:** cured, as the strict schema wants it.
- **`customer-link-uploads.test.ts`:** opens `moreFiles` only for the case in which staff send the largest file there is. What it asks of the customer's side is the same.
- **`g16-linked-reads-s2.test.ts`:** asks no less. The reader of the past of a tree is on the list with its four lines held word for word, and they are what the code has. Late still gives back a day and nothing else: the moment is held apart, and the day is made by the calendar of that moment.

## By merge

- Each merge, made again by git, is what git makes. By hand there is only the record of this batch, and in NEW-YEAR-1 one cure where two stood.
- **298 as it landed:** main at 3f4df9ca5b is whole inside; all migrations of this batch come after its 0471, and none of main's was touched. The four changes of the program (the rights an app does not get, the reads of the reports, the warning before an act of an engine, a button that asks nothing) are those read there. The list of the form leaves out the same three rights as `staff_choice_grants` in 0469.
- **NEW-YEAR-1, read here first:** ACCEPT. The books of the exam begin on 1 April 2026, which is where they began today; everybody else's still begin eight months ago. "Since the first paper" takes the place of 365 days, so no paper falls out later. The payment between accounts is of today, and the rounding is in the test's own sum. No question was taken out or made softer.
- **MAIN-CONTROLS-1231:** each of the changed controls finds its text exactly once in its file, and each test it names is there. The new case for a company whose books a person may not read asks for the rows, for the sentence that not everything is shown, and that the third company's amount is not there.
- **CONTROLS-SPLIT-1:** four matrices, the same steps, still 16 jobs at a time, read only, the same pinned actions. Every name is dealt once, and the last job is red for a matrix that is missing, short or red. Against main this batch adds or changes 374 controls, so its landing has room.

## Rule zero

No page, record type or trade is named by the program in this difference, and no new way is opened for our own parts alone.

## For the owner

Nothing new opens, and there is no new login, right or table beside those of the reads before. The two questions in the record of the batch stand as they are.

## What I could not check

That tests and controls ran; the full run of the pull request says it.
