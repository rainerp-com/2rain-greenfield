# OUTSIDE-1-E1 — how long it is kept: the rule, its yes and the list; nothing is erased

Status: BUILT
CI tier: pull request
Branch `packet/OUTSIDE-1-E1` from main `034915e9e1`. Critical: rights, company separation, a migration (`0413`, provisional).
**Nothing is erased.** No function here takes a value, a file or a row away from a record, its history or a copy of it. No login is made. The protection of the history is as it was. A yes given now is for the list alone; its page and its terms say so, and E2 asks for a new one.

## FOR THE OWNER, one list, checked against migration `0413`
**What stays closed.** Without the installer's word `eraseRules` nobody can draft or sign a rule, press "Do not erase" or see a list, no night runs, and the tick below cannot go live. Then the installer must also say how long backups stay and where the copy stands. No process of the real sign-in gets either by this piece.
**The one new right** `northstar.erasing:permission.hold`, by the tick "May press “Do not erase”" of a role in Customize: whoever has it may hold a record of a type and a company they may read, and take that off. No role has it until a company ticks it.
**The new passkey kind `eraseByRule`:** an owner signs a rule; where somebody else can approve, that person signs it too.
**Tables.** No login may read or write any of them directly.
- `erasing_tables`, `erasing_columns` (in `north_star_internal`): for every table and column whether it may hold words of a record, and whether a record it names is held.
- `erasing_settings`: how long backups stay and where the copy stands. `erasing_notes`: what each design that went live says of the rules, and which fields and types it no longer has.
- `erasing_rules`: a rule as it was signed, by whom, and why it stopped. `erasing_holds`: each "Do not erase", its reason and its end.
- `erasing_list`: what is due, since when it stands there, and why it waits; it has room for a file or a message (E3). `erasing_nights`: one line for each day a night ran. `erasing_told`: what owners and who may hold are told.
- `erasing_outside`, `erasing_counters`: the lines for the copy outside (numbers, IDs, moments; never a reason or a word somebody typed), and how far it came.
**What the application's login may run, for the person who is signed in:** `erasing_preview` (what would be due, for an owner), `erasing_rule_prepare` (writes the rule down to sign, owner), `erasing_rule_stop` (any owner stops it at once), `erasing_look` (an owner says the clock is right), `erasing_shown` (all of one rule, owner), `erasing_listed` (the list, for owners and who may hold), `erasing_of_record` (what holds one record), `erasing_hold` and `erasing_hold_off` (press it, take it off), `erasing_held` (why a value or a file stays; only reads), `erasing_news` (the brakes that wait for an owner, and what was told in 14 days).
**The login that reads record tables:** `erasing_due_rows` (the same list, for a list a company makes itself).
**The worker's verifier:** `erasing_note_due`, `erasing_note_write` (what a design that went live says). **Identity:** `erasing_offered` (is this allowed here).
**The worker's clean-up login:** `erasing_night` (one night: fills and counts the list), `erasing_outside_due`, `erasing_outside_kept` (the lines to carry out, and how far), `erasing_outside_differs` (the copy says more than the database: all rules stop). It only tries the lock of the night and never waits for it.
**Nobody:** all other `erasing_*` functions of `north_star_internal`. `erasing_take_over` is run by the installer alone.
**Commands of the installer:** `staff erasing-settings --backup-days N --copy PLACE` and, after a backup was put back, `staff erasing-take-over`. **Job of the staff worker:** `watchErasing`, every minute; one night a day at most.
**Reaching outside:** the copy is a file in the folder the installer names, on the same machine or a mounted one. Nothing goes over the network.

## RULE ZERO: which blocks make this, and can a company build the same without us?
One new block, "How long it is kept" (`declareErasing`), for any record type that is no line of another, with or without stages. A company adds, changes and takes it off in Customize, by hand or by asking the assistant. The list "Due to go" is a source of the shared catalogue, so a company makes a list of it as of any other source. The tick is one of the ticks of a role. The page of a rule is drawn from the rule and what the database says; no type, trade or page is known by name. A list may now also open a page of the application itself, for every source (`here` of a `page` column).

## What was built
1. **The list of tables and columns.** 391 older tables have an answer; 103 of their columns go with the record, 14 go whole, 165 are held, 1,078 hold no words. The migration test compares it with the database: a table or a column without an answer turns it red, and stops the night. Columns of record types are asked the same way: a filled one that no live design ever had stops it.
2. **The rule, its preview and yes.** Fields, fields of lines and files; after it was made, last changed, came into a stage, or a date; days, a least time, stages, companies. A type with stages needs a choice of stages. "Last changed" is warned of. Fields and types that an earlier live design had and this one has not are found, shown in the preview and stay until somebody chose them.
3. **The list.** Due within 14 days. A record would go after seven nights on seven different days, seven whole days after it came in. A change, also there and back, begins it anew. First brake: more in one night than said at the yes and a fifth, never under 20, stops the rule. Second: a clock that went back or jumped more than two days does nothing until an owner looked.
4. **The copy outside,** a chain of digests in one file, with holds, rules and stops; what is new is carried out before the worker asks for a night. After a restore every rule stands still, and later holds and stops are taken over.

## What differs from the design, and why
- When anything of the books rests on a record, all its values stay, not only those that were read: no engine says which value it read. Ticked files may still go.
- It would go in the eighth night, for the seventh must have passed. A date is due the day after it, when that day has ended everywhere.
- The least time counts from the last change of the record.
- Fields that are no longer in the design are chosen on the page of the rule, not in Customize, for Customize only offers what the design has.
- Owners and holders are told on their pages and by the list, not by email.
- "Do not erase" is reached from the lists; the ordinary page of a record has no button for it.
- Records that all companies share stand on the page of their rule, not in a company's list.
- The copy is a chain of digests without a key: it shows a changed line, not who changed it.
- Rules for whole files and messages are E3; the list only has the room.

## Owed
**The same version on two records:** a version has one link today, so this cannot be made. `erasing_file_held` asks over every link; the test waits for A6 of the site.

## For the reader: rules of the repository that this piece touched
- `AUTH006_HARD_DELETE` admits two statements more, in this migration alone: they take rows off `erasing_list` when a record is no longer due or a rule does not hold. The list holds IDs, days and reasons of our own; `mark` can hold the day that made a record due, so rows do go. A test refuses every other `DELETE` there.
- The assistant's first step stays under its 16,384 bytes: the first sentence of `declareKeptLinks` and of `declareOrderedCost` is shorter, their examples stand in the second.
- The closed lists of pages, tables, upserts, commits, undo and readers name the new parts, each with its reason; the pins of the words of Customize are taken anew.

## What ran
- **PostgreSQL, on the last text:** `erasing-columns` 1, `erasing-rule` 12, `erasing-nights` 16, `erasing-copy` 7, `erasing-clicks` 1 (a real browser and passkey; the list read without each right in turn), `application-grants` 4, `migrations` 10, `trust-substrate` 3, `role-choices-role` 1: all green. Schema snapshot made anew and compared: 413 migrations; the two snapshots of a new tenant did not change.
- **PostgreSQL, once, most of them before the rows of the list were taken off by one helper, and not again:** eight files about history, `file-off`, `document-attachments`, `role-choices-files`, `role-choices`, `outside-door`, `outside-visitor`, `outside-pictures`, `module-storage-transition`, `staff-owner-document-grants`, `engine-grants-explicit`: green.
- **Red here and on the base alike:** `inventory-backup-restore` (the sandbox's restore gives no check to detach).
- **Controls:** 23 in `test/evidence/OUTSIDE-1-E1.expected-red.json`, each run red for its own reason and back; all 8,872 of the repository still name live text.
- **Unit, compiler and integration files** that name a changed file: green, those that were red after their cure. About half ran before the last cures; of these the ones that name what the cures changed ran again. Architecture suite: green but for the six known cases that need Docker or another user. Typecheck in both parts, lint whole, prettier, `regen-shared --check`, document names, `ci-checkout`: green.
- **One night over 100,000 records,** each with a line and a history, a bill on every tenth: 8 to 13 seconds, the preview 1 second (`scripts/dev/measure-erasing-night.ts`). The first try grew with the square of the number; that is cured.

## Not checked
- Whether each answer in the list of columns is right: they were read from the tables and their writers, not proved by a search. E2's test that searches is for that.
- The copy on a folder of another machine, and two workers at once on one copy.
- A night over records with many lines or files each, and with thousands of rows in every table that holds something.
