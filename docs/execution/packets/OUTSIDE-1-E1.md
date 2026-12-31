# OUTSIDE-1-E1 — how long it is kept: the rule, its yes and the list; nothing is erased

Status: BUILT
CI tier: pull request
Branch `packet/OUTSIDE-1-E1` from main `034915e9e1`. Critical: rights, company separation, a migration (`0413`, provisional).
The read at `d12eb2fe3e` asked for six musts; all are cured here, see “After the read”.
**Nothing is erased.** No function here takes a value, a file or a row away from a record, its history or a copy of it. No login is made. The protection of the history is as it was. A yes given now is for the list alone; its page and its terms say so, and E2 asks for a new one.

## FOR THE OWNER, one list, checked against migration `0413`
**What stays closed.** Without the installer's word `eraseRules` nobody can draft or sign a rule, press "Do not erase" or see a list, no night runs, and the tick below cannot go live. Then the installer must also say how long backups stay and where the copy stands. No process of the real sign-in gets either by this piece.
**The one new right** `northstar.erasing:permission.hold`, by the tick "May press “Do not erase”" of a role in Customize: whoever has it may hold a record of a type and a company they may read, and take that off. No role has it until a company ticks it.
**The new passkey kind `eraseByRule`:** an owner signs a rule; where somebody else can approve, that person signs it too.
**Tables.** No login may read or write any of them directly.
- `erasing_tables`, `erasing_columns` (in `north_star_internal`): for every table and column whether it may hold words of a record or say where it lies, and whether a record it names is held.
- `erasing_settings`: how long backups stay and where the copy stands. `erasing_notes`: what each design that went live says of the rules, and which fields and types it no longer has.
- `erasing_rules`: a rule as it was signed, by whom, and why it stopped. `erasing_holds`: each "Do not erase", its reason and its end.
- `erasing_list`: what is due, since when it stands there, and why it waits; of a record all companies share, each company's own reason; it has room for a file or a message (E3). `erasing_nights`: one line for each day a night ran. `erasing_told`: what owners are told, and who may hold of the types and companies they may read.
- `erasing_outside`, `erasing_counters`: the lines for the copy outside (numbers, IDs, moments; never a reason or a word somebody typed), and how far it came.
**What the application's login may run, for the person who is signed in:** `erasing_preview` (what would be due, for an owner), `erasing_rule_prepare` (writes the rule down to sign, owner), `erasing_rule_stop` (any owner stops it at once), `erasing_look` (an owner says the clock is right), `erasing_shown` (all of one rule and what holds its whole type, owner), `erasing_listed` (the list, page by page, for owners and who may hold; why a shared record stays in another company is not told), `erasing_of_record` (what holds one record; why, only to who may press and to owners), `erasing_hold` and `erasing_hold_off` (press it, take it off; never on a line), `erasing_held` (why a value or a file of this record stays; only reads), `erasing_news` (the brakes that wait for an owner, and what was told in 14 days).
**The login that reads record tables:** `erasing_due_rows` (the same list, for a list a company makes itself).
**The worker's verifier:** `erasing_note_due`, `erasing_note_write` (what a design that went live says). **Identity:** `erasing_offered` (is this allowed here).
**The worker's clean-up login:** `erasing_night` (one night: fills and counts the list), `erasing_outside_due`, `erasing_outside_kept` (the lines to carry out, and how far), `erasing_outside_differs` (the copy says more than the database: all rules stop). It only tries the locks of the night and of the copy and never waits for them.
**Nobody:** all other `erasing_*` functions of `north_star_internal`. `erasing_take_over` is run by the installer alone.
**Commands of the installer:** `staff erasing-settings --backup-days N --copy PLACE` and, after a backup was put back, `staff erasing-take-over`. **Job of the staff worker:** `watchErasing`, every minute; one night a day at most.
**Reaching outside:** the copy is a file in the folder the installer names, on the same machine or a mounted one. Nothing goes over the network.

## RULE ZERO: which blocks make this, and can a company build the same without us?
One new block, "How long it is kept" (`declareErasing`), for any record type that is no line of another, with or without stages. A company adds, changes and takes it off in Customize, by hand or by asking the assistant. The list "Due to go" is a source of the shared catalogue, so a company makes a list of it as of any other source. The tick is one of the ticks of a role. The page of a rule is drawn from the rule and what the database says; no type, trade or page is known by name. A list may now also open a page of the application itself, for every source (`here` of a `page` column).

## What was built
1. **The list of tables and columns.** 391 older tables have an answer; 110 of their columns go with the record, 14 go whole, 165 are held, 1,126 hold no words. A number with digits behind the point needs an answer too, for it can be a place. The migration test compares it with the database: a table or a column without an answer turns it red, and stops the night. Columns of record types are asked the same way: a filled one that no live design ever had stops it.
2. **The rule, its preview and yes.** Fields, fields of lines and files; after it was made, last changed, came into a stage, or a date; days, a least time, stages, companies. A type with stages needs a choice of stages. "Last changed" is warned of. Fields and types that an earlier live design had and this one has not are found, shown in the preview and stay until somebody chose them.
3. **The list.** Due within 14 days. A record would go after seven nights on seven different days, seven whole days after it came in. A change, also there and back, begins it anew. First brake: more in one night than said at the yes and a fifth, never under 20, stops the rule. Second: a clock that went back or jumped more than two days does nothing until an owner looked.
4. **The copy outside,** a chain of digests in one file, with holds, rules and stops; what is new is carried out before the worker asks for a night. After a restore every rule stands still, and later holds and stops are taken over.

## What differs from the design, and why
- When anything of the books rests on a record, all its values stay, not only those that were read: no engine says which value it read. Ticked files may still go.
- It would go in the eighth night, for the seventh must have passed. A date is due the day after it, when that day has ended everywhere.
- The least time counts from the last change of the record.
- Fields that are no longer in the design are chosen on the page of the rule, not in Customize, for Customize only offers what the design has.
- Owners and holders are told on their pages and by the list, not by email.
- Records that all companies share stand on the page of their rule, not in a company's list.
- The copy is a chain of digests without a key: it shows a changed line, not who changed it.
- Rules for whole files and messages are E3; the list only has the room.

## After the read: what changed
1. **Types without stages:** the next release is noted, and a rule that did not change keeps its seven days. A type that got or lost stages stops its rule. A rule that cannot be read stops alone in the night and is told.
2. **Later lines:** what holds and what waits is asked of the lines of today, of those that were signed, and of a type that is gone of those it had last. What goes stays what was signed.
3. **Answers looked at once more, all 391:** the cost object of booked lines (`ledger_dimension_sets`) and who has goods of ours (`custody_positions`) hold; every text of a table that holds is asked for an ID, not only some names.
4. **Where an address lies** goes with it. **5. Other companies:** see the list above. **6.** A hold on a whole type stands on the page of its rule and is taken off there by an owner, also when no rule holds.
- **Found on the way:** the first press of a hold on a whole type failed on a new connection; it was red in a test and is cured.
- **Shoulds:** 1 to 6, 8 and 9 are done. A line is refused; the list turns pages and the page of a record leads to the press; “I looked” stands on the list; a cut last line is written again; another folder is refused until the file was moved; one worker carries at a time; the terms name the companies. Not of 8: an approver who is no owner still cannot open the page of the rule.
- **Should 7, one by one:** `external_id` and `idempotency_key` of `connection_items`, `external_id` of `connection_links`, `import_source_key` of `booking_commitments`: go with the record. `custody_positions.holder_id`: holds (above). `schedule_occurrences.outcome` and the other whole things: named by no rule yet, E3.

## Left to the next pieces, each with a new yes of the owner
- **E2:** a login and functions that erase; state and revision of a record that lost words; its history; the control “a yes of E1 erases nothing”; the search that proves the list of columns; no night while the copy outside fails; `erasing_held` asked for a line.
- **E3:** whole files and messages with days of their own, and other whole rows; the same version on two records (a version has one link today, so that test waits for A6 of the site; `erasing_file_held` asks over every link).
- **E4:** the order of steps after a restore; a copy that cannot be reached; one company put back alone.

## For the reader: rules of the repository that this piece touched
- `AUTH006_HARD_DELETE` admits two statements more, in this migration alone: they take rows off `erasing_list` when a record is no longer due or a rule does not hold. The list holds IDs, days and reasons of our own; `mark` can hold the day that made a record due, so rows do go. A test refuses every other `DELETE` there.
- The assistant's first step stays under its 16,384 bytes: the first sentence of `declareKeptLinks` and of `declareOrderedCost` is shorter, their examples stand in the second.
- The closed lists of pages, tables, upserts, commits, undo and readers name the new parts, each with its reason; the pins of the words of Customize are taken anew.

## What ran
- **PostgreSQL, on the last text:** `erasing-columns` 1, `erasing-rule` 16, `erasing-nights` 22, `erasing-copy` 10, `erasing-clicks` 1 (a real browser and passkey), `application-grants` 4, `migrations` 10, `trust-substrate` 3, `role-choices` 12, `role-choices-role` 1: green. Schema snapshot made anew; the two of a new tenant did not change.
- **Controls:** 33. The ten new ones and the four whose lines moved ran red for their own reason and back; all 8,882 of the repository name live text.
- **Unit and other files** that name a changed file: 489 tests green. Typecheck in both parts, lint whole, prettier, `regen-shared --check`, records, document names: green. Architecture suite: green but for the six known cases that need Docker or another user; `test-lock-observability` hung beside other files, and its last tests ran again by name.
- **One night over 100,000 records,** a bill on every tenth: 9 to 11 seconds, the preview 1 second.
- **Before the read, not again:** eight files about history, `file-off`, `document-attachments`, `role-choices-files`, the three of the site, `module-storage-transition`, `staff-owner-document-grants`, `engine-grants-explicit`: green. `inventory-backup-restore` is red here and on the base alike.

## Not checked
- Whether each answer in the list of columns is right: read from the tables and their writers, not proved by a search (E2).
- The copy on a folder of another machine. A night over records with many lines or files each, or with full books.
- The next number: `0413` is taken elsewhere; the joiner gives a new one and answers for the tables that came since.
