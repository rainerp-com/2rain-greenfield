Verdict: REVISE
f4b1bcc8f67abec47ef531671dc95367ad9acea0

Second read, by git only: the difference 65ae1338b6..f4b1bcc8f6, the first read, ADR-0010, 0019, 0078 and 0088, plan 7.4 and 7.5, the list of tables against `db/schema.snapshot.json` and the manifest of ADR-0019, and the migrations named below. Nothing was run in the product. `pp` = `packages/postgres-provider/src`.

**The six musts, the rulings and the shoulds of the first read stand in the text, truly and not bent,** each at the piece where its builder looks. The lane claims no exception, and I found none. RULE ZERO holds: one block for any record type, tests on made-up types, no type or trade known by name. Two things are left, both about words that go or stay past what the owner is told. Each needs a few sentences, no new design.

**E1 may start now, beside the cure.** E2 to E4, the decision document and the owner's question wait until both cures are in the text.

## Musts
1. **What goes "whole, after days of its own" has no guard at all.** An import file (0107) and a message of another system (0150) are to go whole, "after its own days, set once for the company". Section 4 says no more. Nobody signs those days, no second person confirms them, the file stands in no list for seven days, "Do not erase" and "at least" on a record it brought do not hold it, and `erasing_held` is not asked, also when a booking in the books was made from it. The decision in section 7 speaks only of fields and files of a record type, so it does not allow this erasing. The owner is told "every record stands in a list for seven days first, and anybody you allow can stop it there"; here that would not be true, and it cannot be put right afterwards.
   Cure, in section 4 (both rows), section 7 (1), (3) and (4), and piece E3:
   - Days for whole files and messages are a rule like the others: preview, the same yes of one or two people, the same brakes, the same sealed copy.
   - Each file or message is a row of its own in the list, seven nights, with "Do not erase" beside it.
   - It is held while a record it brought or changed has "Do not erase" or is under "at least", and while a booking, a bill or an opening figure was made from it. The reason is said.
   - The page of a rule says that the words of a record may still stand in the file or message it came from, and until when.
   - In the first list these columns stand apart from "Goes with the record", so that nobody erases a whole file because one record of it fell due.
   - Controls (E3): a file nobody signed days for; a file with a held record in it; one an opening figure was made from; one that goes in its first night.

2. **A field that is no longer in the live design is forgotten.** Read: when a design is rolled back, what was stored under its fields is kept (`pp/module-storage-materializer.ts:565`, `:1942`), and the only column that program ever drops is a search key (`:9727`). Section 4 takes the answers for record types "from the release: each field, by its kind". Such a column has no field in the live release. Either the run stops for that company for ever, or, if only the tables of the manifest are compared, the words stay in the same row that says "Erased". No page shows them, no rule can name them, and the test that counts would not notice, for it plants words only in fields that are there.
   Cure, in section 4 and pieces E1 and E2:
   - The comparison at each run takes in the record tables too, column by column, not only the lines of the manifest.
   - A column whose field, or a table whose type, is no longer in the live design is answered by the last design that had it.
   - The page of the rule names them, "Fields that are no longer in your design, still filled on 40 records", and they can be chosen like any other. Until somebody chose, the page says that they stay.
   - Test in E1: such a field is in the preview. Test in E2, part of the test that counts: a word in a field, the design rolled back, the rule run, the word is nowhere.

## Shoulds
1. **A file on two records.** Section 3 lets it go from every record in one night, counted from the first link. Say that whatever makes **any** of those records wait (a hire that runs, "Do not erase", "at least") holds the file, that the row in the list names all of them, and that a new link starts the seven nights anew. Control in E3: "Do not erase" on the second record only.
2. **A yes given in E1 must never erase.** The text says that E2 asks for a new one; it has no control. Add to E2: a rule signed under E1 alone erases nothing.
3. **Seven nights are also seven days.** "Seven nights that ran" could be seven runs in one hour. Say: seven runs on seven different days. Control in E1: seven runs in one day.
4. **A stopped rule that is started again** erases more than a stopped one. Say that it needs the yes of both, like every change that erases more. One person may stop it at once.
5. **The decision names what it changes.** It also adds a duty to R2 and R3 of ADR-0019, and it touches ADR-0088, R7 (a message keeps a minimum time, has no ordinary purge, and its attachment blocks the erasing of that file). Name both beside ADR-0010 and ADR-0078, and say what holds a file that went out by email.
6. **The sealed copy cannot be reached, or is older than the backup.** Say in E4 what happens then: nobody is let in, or the owner says yes to it knowingly.
7. **Two sentences for a public text.** "A phone number can be guessed from it" and "stands nowhere in the repository that I found" describe today more than they ask for. Better: "a digest over few values goes too", and "each installation says how its backups are made and how long they stay".

## What was checked besides
- **The question** stands word for word alike in both documents and is the wording of the first read. The sentences beside it are true, but for must 1.
- **The list.** The names are all in the manifest; 55, 19 and 9 are right, and so are "8 with a rule" and "36 with a trigger". Sampled against the migrations and right: history and events (0006), receipts (0009), task journals (0214), emails (0284), `file_import_changes` (0391), `connection_inbox` (0150), `document_versions` and blobs (0044), places found (0052), small pictures (0411), workflow proposals and their digest (0394). No separate store for search was found. The chats of the assistant stand in the memory of the program only, in no table; when they get one, it answers the two questions like every other.
- **Books, tax, signed papers:** held value by value, a value nobody can judge is held, and the page of the rule, the owner's sentences and the page for outsiders say so.
- **After a restore:** the list is applied before anybody is let in, holds are taken over, rules stand still, only later lines count, R2 and R3 are covered.

## What E1's builder needs to know
1. **E1 is:** the block and its page, draft, preview, the yes of one or two people, "Do not erase", the list with its seven nights, the two brakes, who is told, `erasing_held` and the list of tables only to read, the check at every release, the setting for backups, the sealed copy, and rules that stand still after a restore. **No login, no function that erases, no change of the protection of the history.** It waits for nobody's answer. Its new functions and the new right for "Do not erase" go on the owner's list when it lands, and the right is off until a company ticks it.
2. **Build must 2 in from the start,** and leave room in the list for rows that are a file or a message and not a record (must 1).
3. **Look at these before you call them "no words";** they are in none of the three lists: `schedule_actions.previous_outcome` (a copy of `schedule_occurrences.outcome`, which waits for a decision), `staff_ceremonies.intent` (keeps the digest of what was reviewed; `staff_decision_proofs.decision_digest` goes), `task_journal_dismissals` (`task_label`, the three lists of steps; `task_label` and `run_labels` of the journal go), `record_move_approval_decisions.departures`, `billing_service_coverage.term_pins`, `bank_reconciliation_events` (`reason`, `detail`; the lines beside it are held), `document_match_evaluations` (`lines`, `document_held`), `stock_lot_dates.reason`, `workflow_runs.reason`, `connection_runs.cursor`, `record_import_jobs.mapping`, `file_imports.file_sha256`.
4. **"The same version on two records" cannot be made yet:** a version has one link (`document_versions`, unique on `version_id`). That test waits for the slice that takes files along (A6 of the site). Until then build the question over all links and say in the record that the test is owed.
5. **The reason of a "Do not erase" is words too.** It can name a person, and it goes into the sealed copy. Keep it in the database and put only the fact, the record and the moment outside; give the column its own answer in the list.
6. **"Somebody else who can approve"** needs one meaning: use the one that decisions of a sole owner have today (0222, 0236), not a new one.

## The question to the owner, word for word
*"May what you choose really be erased after a time, by itself, by a rule that you sign once with your passkey? It cannot be brought back, and the history then says 'erased' where the words stood. Bills, stock, tax and signed papers never go. If somebody else in your company can approve, that person confirms the rule too. Every record stands in a list for seven days first, and anybody you allow can stop it there. Backups keep a copy until they run out. A photo of an identity paper goes too when a bill was issued, if you ticked it as no proof for the books."*

Advice: yes, with 180 days for requests nobody answered and 30 for a photo of an identity paper. The wording can stay; must 1 makes it true for whole files and messages too. Ask it when both musts are in the text.
