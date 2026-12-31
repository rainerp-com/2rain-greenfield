# RECORD-TREE-1: a company turns links between its records into a tree

Status: DESIGN (to be read before any code)
CI tier: pending
Branch `packet/RECORD-TREE-1` from `packet/BATCH-296` c110f6b0bc. Critical: rights, company separation, locks. Nothing is built yet; everything will be built closed.

**RULE ZERO. Which blocks make this, and can a company build the same in Customize without us?** The link, "May be changed later", the condition, the list over a source, the figure and the part of a page, each widened; one new kind of change says which links make the tree. Yes: on any type a company made. No type is named in the code. The proof uses types made up in the test.

## What stands today (read in the code, not run)
- Every link has a column and an index that starts with tenant and environment, and with the company where both sides belong to one (`compiler/src/storage.ts:1537-1615`). A company's type may link to itself if the link is optional. Only a direct link to itself is refused; A under B under A is not.
- `structure-guard.ts` (BOM-3a) guards parts lists, where one part has many parents. It looks before the write and does not see a link that follows a starting value or a line that is moved (`module-runtime-interpreter.ts:20070`). A tree has one parent, so it gets a guard of its own form; that gap in the older guard goes to the board.
- "Own records only" has one builder of its condition in the program (`ownRecordsPredicate`) and a second statement in the database (`record_kept_from_roles`, 0379).
- Change documents hold every change of a link since the first day, but can be looked up only by the record that changed.

## The contract (the questions of plan 5.14)
1. **Declaration.** `recordTrees[]`: an ID, a name, and for each type the links that lead up. Types may differ (part, engine, machine) and a type may have several such links (in an engine, or on a shelf). At most one of them is filled in a record; none filled is a top. No lines and no built-in types in this packet. All types of a tree belong to a company, or all are shared by every company; never mixed.
2. **Stored links are the only truth; no stored path.** This departs from the plan's "intended answer", a materialized path. Measured on 200,000 records in PostgreSQL 16, one run, simplified table: everything under a record with 110 below 0.7 ms by walking and 0.2 ms by path; with 11,110 below 45 to 74 ms and 8 to 9 ms; up from a leaf 0.2 ms. Moving that large branch: one row, 0.2 ms, against 11,111 rows, 146 ms. A path would also have to be kept right by every writer. If real pages prove too slow, a path can be added behind the same function.
3. **No loop.** Checked after the write, in its transaction, on what is stored: walk up from the record; meeting itself refuses, with the names on the way. So a writer nobody thought of is seen too, if it goes through `prepareMutationOnClient`. Archived records count, so a restore cannot close a loop.
4. **Two at once.** A move takes one advisory key for tenant, environment, company and tree, exclusively, before it locks its row; a new record takes the same key shared. Several trees in one transaction: keys in sorted order. The check needs READ COMMITTED and refuses otherwise. Rows held earlier in a write (totals, "taken from") can still meet the key in the other order; PostgreSQL then ends one of the two, which is retried or told, and never stores a loop. Tested with two real connections, also with a totalled parent.
5. **Limits.** 20 levels, asked at each write (levels above plus levels below). Reads go through at most 20,000 records under one; more is a refusal in words, never a part shown as the whole.
6. **Moving.** One link changes and all that is below follows, for nothing below is rewritten. From one kind of parent to another, the old link is emptied and the new one filled in one transaction. It is the act "Change link", widened; what rests on the record (a bill, a booking) refuses as today.
7. **Archive and merge.** As today: a record with live ones under it is not archived unless the company chose "old records keep it"; then those below stay where they are, under a record marked archived, and nobody can put anything new there. A merge moves nothing.
8. **Records from before.** When the tree goes live they are checked. A loop, two filled parents or too many levels refuse the activation and name the first records. Nothing is changed by us.
9. **Direct SQL writers** (stock slips, amounts owed, hosted cards) only make new rows of types that cannot stand in a tree. A test lists the writers and turns red when one may touch a type that can.

## What people get
- **The tree on a page:** a new form of a source, `tree`, beside talk, standing and ticks: rows with a level, opened and closed, read one level at a time, 50 a time with "more". "Add below" opens the ordinary form with the link filled in; "Move" is the act above.
- **"Is under":** one new leaf of the one condition language: the record itself, or one it links to, is under a chosen record. So lists, saved views, tabs, source reports and page parts have it at once, and the address of a list can carry it. Declared reports, automations, board and calendar do not use that language yet and are not widened here.
- **From below:** the figure "with everything under it" for what a company picks: its own number fields and figures known for every record (hours clocked today). Never over two currencies or units. Costs exist only one record at a time; a cost figure for many records is a slice with its own function and its own read.
- **Where it was:** what was in this record, from when to when, and where this one has been. It is read from the change documents through one new index on the records they name; no second table, and the past is there from the first day. A move that left no such document shows as "Not recorded".
- **Search and the assistant:** its reads take the same leaf. Its part of the search waits for the place made by OTHER-NAMES-1.

## Rights
1. **Off, the default:** a tree opens nothing. Each row is judged by its own type's rights. Under a record a person may not see, the ones they may see stand under "Something you may not open", without its name, type or ID, and no count tells what is left out. "Is under" a record that person may not see is answered as if it did not exist.
2. **A sum from below** is told only to somebody who may read every record and value in it; otherwise "not shown for your role", never a smaller figure.
3. **On,** chosen for one role on one tree: "own records only" also gives what is under an own record. It widens which records, never which types, fields, acts or companies: the role must already read the type, and hidden fields stay hidden. It passes down, never up or sideways.
4. **Both statements of the rule change together** (program and 0379's functions) and one test asks both the same questions.
5. **A move can then change who sees a branch.** Before the yes the mover reads for how many records this may change; both places must be ones they may see. The right to move is the right to edit the record; no new permission.
6. **History** names a record only to somebody who may read it now.
7. Every step of a walk is held to tenant, environment and company. Shared types are walked without a company, and each row is then judged as in a list.

## Slices, each with its tests, controls and "Test it yourself"
1. Declaration, compile rules, guard, check at activation, the kind of change (closed). The choice of a kind in the assistant's first call has 29 bytes left, so older purposes are shortened; the limit stays.
2. The walk, "Is under", lists and source reports. 3. The tree on a page, add below, move. 4. Where it was (migration: one index, one function that picks the IDs out of a document).
5. From below: fields and hours; then costs. 6. Rights passing down (migration). 7. The assistant and the search.
After each slice that touches rights (2, 5, 6) the read is asked for that slice.

## Owed controls
A loop by two at once; by a link that follows a starting value; after a restore; another company's record in a walk; a hidden record's name, count or ID; a sum with a part left out; a role without the choice; the database's rule left behind; an activation with a loop in it.

## Decisions taken, for the owner to see
No stored path (2); one parent at a time (1); 20 levels and 20,000 records (5); no lines and no built-in types yet (1); passing down belongs to "own records only" (rights 3); costs come after hours. None of them needs new software, an outside service or a cost.

## Test it yourself
Nothing yet: this is the design.
