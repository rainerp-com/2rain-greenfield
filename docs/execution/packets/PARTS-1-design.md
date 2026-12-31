A company picks the parts it has. A box, a choice or a word of a part that it does not have is nowhere: on no form, page, list or file, and not in the assistant's words.
Example: Noor sells candles and counts in pieces. She puts "Units" away. A new candle asks a name and a price, and the program writes "piece" for her. An old file of hers that still says "kg" is told: "Base unit" belongs to "Units", which this company does not have. Nothing is saved.
What was typed is never lost. Noor adds "Units" again in May, and every unit stands there as it was.
One thing we refuse: while one candle is still kept in kg, "Units" cannot be put away. Else 8 kg would read as 8 pieces, and nobody would see it. The page names that candle.
For a company that works today nothing changes, not one byte. We compared six whole designs before and after.
A new part that we build later comes to nobody by itself. It waits under "Add a part".
What a helper may not see stays hidden when the part comes back: nobody has to think of it again.
We tried it before writing this, by six ways in, and an independent reader tried it again and found eight things to correct. They are corrected here.
**You have to decide nothing here.** The first real part that uses it is a packet of its own.

# PARTS-1: boxes, choices and words belong to a part. The design

Status: DESIGN CORRECTED after its read (REVISE, eight musts: `reviews/PARTS-1-design.md`, f2ffbdc1d4). The code beside it was a trial and is taken out
CI tier: pull request
Base b058cad449 (BATCH-304). RUN = run in the trial, on PostgreSQL 16 where it says so; READ = I opened that line; NOT CHECKED is said. Invented names.
**RULE ZERO.** Which blocks make this? None is added. The register of parts gets three lines, the design one key, and every block reads the design it reads today. No engine, page or compiler step names a part, a box or a trade. A company builds with it by the change kind that is there (`declareEnginePart`). The proof stands on a made-up type, "Kite stand".

## 1. What of WHOLE.md still holds

It was written about main 412a72fd and `packet/BOOKS-PARTS-1`. Opened again at b058cad449:

| WHOLE says | Now |
|---|---|
| A.1, breaks 1 to 4 (no box, choice or sentence; only an engine's own act closes; one page; needs name acts) | All four hold. `engine-parts.ts:23-58`, `placed-things.ts:292, 308`, `unplaced.ts:14`, `engine-part-plan.ts:128` |
| A.1, 5 and 6 (no company, item or day; off at once) | Hold; PARTS-2 |
| A.1, 7 (`acts-that-go.ts` stops an older company) | Holds for the buttons of the books. Boxes need no such stop, by section 2 |
| A.2: the design stores a part it HAS in `placedThings`; the limit goes to 1,024 | **Changed.** For boxes the design stores what is AWAY. Section 2 says why. The limit stays |
| A.3: `withoutUnplaced` takes fields out of each payload | **Changed.** One function makes the design without them, and all is lowered from that. No payload is cut by hand |
| A.3: one filler, `filledFor`, called in `validateMutationInput` (`:31641`) and where a button derives a line (`:5813`) | Holds, at one place: `parseMutationInput` (`:34534`); every act of a person passes it, the engines' own INSERTs do not (section 3). `insertRecord` is at `:20560` |
| A.3: a value sent all the same: the filler passes, another is refused | Holds for a NEW record only. On an edit the filler would write "piece" over a stored "kg", so there it is refused too (RUN) |
| A.3: "somebody sends a value" and the database is not named | **Missing.** The writer for outside programs has a wall of its own in the database (`0469:1213`): `fills` has to name the box (RUN: refused without it) |
| A.3: the limit and other conditions belong to a part | Holds; PARTS-2 |
| Door 37: an arranged form refuses a box that comes or goes (`layout.ts:607`) | Holds in the check. `reseatAdoptedLayouts` (`layout-revision.ts:396`) cures it for an upgrade already |
| A.9: `placed-things.ts` compares three lists; boxes and conditions are to be added | Holds. UPGRADE-REPAIR-1 is joined and brings `design-loss.ts`, `taken-off.ts` and `put-away.ts`: the comparison goes there |
| PARTS-1 waits for BOOKS-START-1, FIT-GATE-1, COMPANY-2 | BOOKS-START-1 is in the base. FIT-GATE-1 does not exist: slice 5 brings its list. COMPANY-2 is not needed (section 7) |
| E: question 7 is asked before PARTS-1 opens | Still so: who may add a part alone. It holds back opening, not building |
| E: "Nothing yet but the list Add a part" | That list is there since batch 301 (`enginePartOffers`) |

## 2. The one statement

**In the register, once** (`EnginePart`, beside `acts`, `lists`, `pages`, `statements`):
- `boxes(design)`: a field `{ fieldId, fill? }` **or a link** `{ relationId }`: a box of a company's own type that points at a record is a relation. `choices(design)`: `{ fieldId, optionId }`. Functions of the design, so an engine finds boxes by what it reads ("each field that holds the unit of a stocked thing"), on a company's own types too, and names no type.
- `says`: the codes of the sentences that are about this part.
**`fill` is `{ kind: 'fixed', value }`**, a value of the box's own type. The compile checks it by the box's own contract, the very function that checks what a person sends (`field-value.ts`, taken out of `validateFieldValue`): kind, length, places, a listed text, an answer that is there and not away itself. Refused as well, each by the name of the box: a filler on a box whose value may stand only once in a company, or that the program numbers; a box of two parts; a must, field or link, without a filler (a link has none: which record it would be is data); the last answer of a must; the link of a line to its record. Labels of a box, choice, button or page are no `says`: they go with the thing.

**In the design, once** (`partsAway`): for each part that is away its ID, its name of that day, and the IDs of its boxes (fields with type and filler, links with type), choices and codes. They are worked out when the change is drafted (`writes`, as today) and only copied ever after. So whoever compiles or opens a release asks no register, and a part that is registered later stops nobody. RUN: the check of a draft works in a process of its own that knows none of the test's parts, and the change went live.

**Why "away" and not "there".** A button that is not placed is nothing. A box is in our design from the start. If the design named the boxes it HAS, each part we register would take its boxes from every company until an upgrade had put them on the list, and one forgotten entry would lose a box in silence. Named the other way, a forgotten entry shows a box too many, which everybody sees. And a design without the key is byte for byte what it was. A part with buttons and boxes is away when its last button is taken off, and back with the first.

**`designInUse(design)`** (`parts-away.ts`): the design without what is away. No part away: the very same object. It walks the whole design, as `role-reads.ts` does, against a closed list of places:
- *goes with it:* the field or the link, the answer, selections, columns, form fields, lines, arrangements, the button that opens the linked record, what a copy takes along. A saved list narrowed by it goes whole, never with a row too many. A read that finds a record by it alone is retired, not removed (RUN: the go-live check refuses a release whose storage names a read that is not there).
- *anywhere else:* it is still needed. The part is not put away, and the plan names the place as its owner calls it. RUN on our own item and customer: the credit limit is still needed by the button "Set credit limit", "Up to" by "Buying worklist", the inventory policy by the list "Not stocked", the unit of an item by the box "Unit" on four forms of lines, for the page copies it from there.
- so a paper, a report, a price rule, own code, an outside page or a workflow that names the box is told by name, and goes in the same yes or nothing goes.

- *a field that shows only for an answer of a box that went:* the filler is that answer or it is not. It is: the field always shows. It is not: the field would never be asked, so it is named, and goes with the part or shows always. No filler: it always shows.
- *what a list, a column or a saved view leaves empty* goes as a key, where the language wants at least one.

**Every other limit on a box (must 3).** What limits the box itself goes out of use with it, **stays in the stored design and holds again when the box is back**: written once and never changed, the listed texts, currency and unit of a box, uniqueness, and a check made at saving that reads boxes of this part alone. **What a role may not see (`hiddenFieldIds`) stays in the design in use too**, stricter than the read asked: an old file, the text of a workflow or a request made before still tells the value, and each asks the live release who may be told. What limits something else by the box is no part of it: whose records a role sees (`ownRelationId`, a tree of records), a condition or approval of an act, a check that reads other boxes too, a value another box tells (`tellsFieldId`), how long something is kept before it is erased, what people outside may see. Such a limit **keeps the part there**: it is named, and the plan never offers to take a limit off in the same yes, for nobody would think of it when the part comes back. A condition that belongs to a part is PARTS-2.

**What the compiler does.** It checks the design whole, as today. The storage target is that of the whole design; all the rest is lowered from `designInUse`. RUN: with four parts away the roots of the storage target and of the policy references are the same as before: no column changes and no right. `withoutUnplaced` stays for pages, acts and statements.
**Who reads a stored release** compares it with `designInUse` of its own design. The trial did so at two places, while `release-repository.ts` compared the same release with the whole design at sixteen others (READ: calculations, approvals, linked steps, totals): a sound release would be called broken. So the design is worked out once, where the check begins. Whoever RUNS a release (saved filters, papers, charges, the try-out, the server's own reading) reads the design in use as well; Customize alone reads the whole one. A test keeps the list of both.

**A must of a part that is not there is no must.** The field is not in the design that is used, so no `presence`, no form, no contract asks it. There is no second rule. The check of a set-up (`packet/SETUP-CHECK-1`) is handed `designInUse(design)` in place of the design; nothing in `config-contract.ts` changes but one line that says `partsAway` asks nobody for anything (else it says "not known"). RUN on its made-up fault "a must that no form shows": with the box away the fault "Height has to be filled in" is gone. The same run found a place that my list lacked (`form.omit`): the two nets catch each other's holes.

## 3. The value the program fills in, and the one wall

Each write of a record carries `absentInputs`: box (field or link), name, part, filler, answers that are away. A box that the design itself retired is not in it. Written by the compiler from the whole design; read at one place, `parseMutationInput`.
- *New record:* the filler is put in before anything is checked, so rules and calculations see it, and it stands in the history like any value (RUN).
- *Somebody sends the filler itself:* taken without a word, after both were brought to one form ("1.00" is "1"). *Another value, or an answer that is away:* refused before anything is saved: "“By batch” belongs to “Batches”, which this company does not have." Never dropped.
- *An edit:* every value for such a box is refused, the filler too. What is stored stays.
- *What a box holds that nobody sees.* **A filled box is put away only while every record holds one and the same value, archived ones too. That value is then the filler;** with no record it is the part's own. Else the plan names the first records and how many more. RUN, the harm without it: an item in "EA" copied by a button while "Units" was away came out in "piece". The same count is asked again in EVERY switch by which a filled box goes (go-live, upgrade, rollback), after the switch holds the pointer: each ordinary write shares that row, so nothing slips in between.
- *What is counted (slice 3).* Empty is a value. Answers are counted at each switch too, archived records with them, for a restore writes no value. Boxes of one part that copy each other take ONE filler, or the posting refuses every arrival.
- *A box that an engine reads by itself* (the standard cost by the cost plan, `0315:81`; the way an item is followed) is no place in the design. The part says so of the box (`readByEngine`); such a box goes only while every record holds the same, or while it is empty everywhere, filler or not (slice 3).
- *A number in the menu or a page of one's own* that counts a list that goes is named in the plan.
- *A box without a filler* ("not known") stays empty; the plan says how many records have something typed in it, and that nobody sees it meanwhile.
- *A choice* goes only while no live record holds it. One that a record holds is a part under way: PARTS-2.
- *A box that another box copies goes with it or not at all.* The unit of an item and the units of its lines are one part. RUN: see the table, "goods".

**The one wall is not the only way in (must 4).** Engines store rows by their own INSERT. `row-writers.ts` is the closed list: four kinds of writer, the types each writes **in this design**, and whether it asks the wall. No type is named: an engine tells by its acts (what they read back, with the lines), by `openItems` and the slips it makes; what nobody has an act to make is the program's. An engine nobody ruled on is held to write what it acts on. A test holds each file with its number of such statements and is red for one that is not there. **Until a writer asks, the compile refuses to put away a box, link or answer of a type it writes, and says who writes it.**

| Writer | Writes | Slice 2 |
|---|---|---|
| `inventory-posting-service.ts` | the companion slip and its lines | yes, 1.5 h |
| `stock-count-route.ts` | lines of a count | yes, 0.5 h |
| `line-stock-draft.ts` | slips and returns made from a record, with lines | yes, 1 h |
| `line-stock-hold.ts` | holds | yes, 0.5 h |
| `settlement-capability-executor.ts` | lines of invoices and bills | yes, 0.5 h |
| `open-item-capability-executor.ts` | drafts an engine makes, with lines; what is applied | yes, 1 h |
| movements, balances, received and shipped sums (`goods-receipt.ts`, `fulfillment-*.ts`, `received-quantity-projection.ts`, `module-storage-materializer.ts`) | rows nobody types | no: their boxes stay |
| `program_act_write` (`0469:1227`) | an outside program | passes the wall before; `fills` names the box (slice 1) |

One function (`absent-row.ts`) holds a row to `absentInputs`: puts the filler in, refuses another value by name.

| Door | Today's road | How it met the wall (PostgreSQL) |
|---|---|---|
| Form | `fieldInput`, `surface-runtime.ts` | RUN, clicked. **A box that is gone and is sent all the same** (I put it into the page by hand, as a page opened before the change would have it) **was dropped in silence**, and the item was saved in "piece". Cured in the trial: the page hands such a box on, and the person reads the sentence |
| Page, list, menu, table, search | surface and query catalogues | RUN: no word of four parts on form, list and record page of item and stand, no ID in the catalogues. Search reads the same selections (READ) |
| File | `file-import-jobs.ts`, `import-profile/plan.ts` | RUN: rows come in with the filler. A column of the box stands under "Columns left out", and an answer reads `"Gale" is not one of the choices of Wind`. Must name the part, and a column with another value must stop the rows (slice 2) |
| Own button | `record-with-lines.ts` | RUN: a copy whose answer is away is refused, but shows the ID of the answer. Needs the sentence (slice 2) |
| Workflow | `workflow-gateway.ts` | RUN on the made-up type: what it leaves out is filled in; a stand with "Care" or "Gale" is not made. It is stopped inside its own code, for the values it may send are those of the release, and the run says only `permanent-guest-failure`. So the plan names each workflow that makes such a record, and the run must name the part (slice 2). **None of ours can be tried:** `workflowTierBDependencies` closes every record type of the design as it ships (RUN) |
| Assistant | gateway, channel `AGENT`; discovery | RUN: filled in; four refusals by name; it is told of none of them. No model was called |
| Outside program | `program_act_write` | RUN at the real door: filled in, two values refused, nothing told in what it reads. Its words are general ("needs a person's yes"), for the door has a list of its own (slice 2). What is back again waits for the owner's next yes, as after each change of a design |
| Goods | posting | RUN: an item made without a unit takes 10 in on a slip without a unit, and 10 lie there. The unit of the slip's line went with that of the item |
| Report, filter, paper, own code, outside page | the closed list | named, or the saved list goes whole. RUN without a database for lists and buttons; the others by the same rule (READ) |
| Set-up check | `checkConfig` | RUN, section 2 |

**An older program** does not know `absentInputs` and refuses the release (READ, `assertExactKeys`). The runtime floor of the operation catalogue goes up by one where the key stands, and only there.

## 4. Arranged forms

The arrangement a company made stays in the design whole. `designInUse` takes the box out of it, and each arrangement gets its digest again. So a box that goes keeps its place, and is there again when it comes back. RUN without a database: "Notes" moved to the end of a form, put away, the page's own check takes the form and it compiles; added again, the design is the same text. A box that is new comes where the upgrade puts it today (`placeAfterBasePredecessor`). While a part is away Customize arranges the form it sees and keeps the hidden places: a move is stored against the neighbours that are there.

## 5. Adding, taking off, adding again

- *Taking off:* the plan says what goes, what still needs it (nothing goes), how many records hold something, what a filled box will hold. One yes. No value, permission or role changes.
- *Adding:* the entry leaves `partsAway`. Every box, answer, column, saved list and place is there again; a must is a must again (RUN: "metre", "Keep dry" and "Gale" came back, a new item without a unit was refused again). Records made meanwhile hold the filler, or nothing; the plan says how many have an empty must.
- *A company adds a box of an away part to its own type,* or a type of its own on which the register finds one: it is asked, "bring Units back, or leave this box away too".
- *Beside CHANGE-1.* Adding a part again and ending its putting-away are one thing. `declareEnginePart` keeps the two ways of a part; the general change (`packet/CHANGE-1`) sends to them and ends no `declareEnginePart` by itself.
- *A change drafted before, approved after:* it is applied to the design of that moment, and what then names a box that is away is told by name.
- A part with `open`, `begins` or a condition that stops an act is not put away before PARTS-2; the plan says so.

## 6. An upgrade

RUN by the read on PostgreSQL: the part stayed away over two versions of ours and one step back worked; a new box of it appeared on the form; a version that took such a box off for good was rejected whole. So:
1. *A part that is away:* its entry is worked out again on the new version, by today's register, and joined with what it held, **before the replay checks what a change names**. A new box of it stays away. An ID that our version no longer has leaves the entry, and nobody is asked.
   *Our version uses such a box elsewhere:* the company is asked by name: "This version needs “Base unit” of “Units”, which you put away: bring Units back, or wait with this version." Never an error of the compiler, and never "leave it out", which would bring the part back unasked.
2. *A part we built new:* it is away for each company whose live design has none of its things (no box, answer, button, page, declaration). The starting design of a new company says of every registered part "there" or "away", and a test asks that of each part.
3. *A part that takes in what companies have:* it is there. Nothing is written.
4. *Proof on each design in use, both ways:* active operations, reads, pages, boxes on each page, answers of each box, musts and conditions, compared with `design-loss.ts`. What is lost, and a thing of an away or a new part, stops the upgrade and is named. A new box of no part, or of a part that is there, is told and stops nothing.
What the upgrade decides (2) is stored as one member of the company's chain, like an answer of UPGRADE-REPAIR-1, so a replay gives the same. Two starts on one version give the same design (RUN by the read).

**The same bytes, RUN.** Six designs compiled at b058cad449 and with the trial: the shipped one, the release file, one from before the parts, two trades, a shop with files, three businesses in one. The whole output is the same. (A seventh differs from itself between two runs: random IDs of its test.)

## 7. The place that is left for PARTS-2 and the choices, and nothing more

- **The question is asked in one place.** Today `absentInputs` answers for the whole customer. PARTS-2 adds `width` to an entry (`design`, `company`, `item`): the box then stays in the release with the ID of its part, and `parseMutationInput` asks `part_state(company, part, thing)` where it reads the entry today. The company is known there; the item is for an edit and a line. Pages, lists and files ask the same once a request.
- **`fill` has one kind, `fixed`, and PARTS-1 keeps that one alone.** "The only place", "today" and "the unit of the item" are `STOCK-ADD-1`'s, decided under its lock.
- **Correcting stock with item and quantity alone,** the first use, needs of these: unit (fixed value, done here), place and day (`STOCK-ADD-1`), kind of slip (a choice with one answer left), reason code and text. The last two are not boxes alone: the posting itself refuses an empty code always, and an empty text by a setting of the company (`inventory-posting-service.ts:6840`; RUN). The code takes a fixed value; the text needs the owner's question 5 and that setting. No new mechanism, and no act of its own.
- "From a day on" is a row in `part_rows`, never a second list in the design.
- **COMPANY-2** (`packet/COMPANY-2`, part 1 built): we meet in `insertRecord` alone. It adds a call at the end; PARTS-1 fills in before the parse ends and adds nothing there. Whoever comes second has no conflict to solve. A new company has what the design has: with width `design` there is nothing to set up. From PARTS-2 on, `company_set_up` writes the rows.

## 8. Words

- Labels go with their thing. The assistant's words come from the release, so nothing is said there twice.
- A sentence of an engine about a part that is away can still be reached (a review of an invoice says "Books: had not started", `open-item-capability-executor.ts:3449`). Each such line gets its code, the code stands in `says`, and the design carries the codes that are away. Two places leave them out: the one that draws a review and the one that draws a refusal (`refusalWords`, `refusal-words.ts:2228`). A line of a review is left out; a refusal is never swallowed: it reads "This needs “Books”, which this company does not have."
- Change kinds that belong to a part (`kinds`) are offered in Customize and to the drafter only with it. One line in the offers, read from `partsAway`.

## 9. Closed lists that must learn the new key

Each walks the whole design and refuses what it does not know, rightly: `reversibility.ts:132`, `app-alone.ts` (`SHOWS_ONLY`; RUN: without it an app may do nothing alone), `role-reads.ts` (`mentions`), `design-loss.ts` (not among `SHOWS`: an entry can take a must away), `config-keys`, `merge-points-at.test.ts` (RUN: red without it), the two schemas, `normalize.ts`. New: `row-writers.ts`, and the list of who reads a stored design whole.

## 10. The slices

Hours are of one build lane with its gates. They are an estimate from this trial, where one of these PostgreSQL files took three to five minutes. One migration: slice 3.

| # | Slice, files | Tests | Controls (expected red) | Hours |
|---|---|---|---|---|
| 1 | STATEMENT. `engine-parts.ts`, `parts-away(-schema).ts`, `row-writers.ts`, `field-value.ts`, `schemas.ts`, `normalize.ts`, `compiler.ts`, `unplaced.ts`, `app-alone.ts`, `release-repository.ts` and the readers of section 2, the lists of section 9, the runtime floor | same bytes for each design in use; each place of the closed list, links too; a filler of each kind of box, right and wrong; hidden, away, back, still hidden; the storage and policy roots; a stored release opened by a register that changed | *Permission:* the policy references of a design with a part away are those of before | 8 |
| 2 | WALL. `module-runtime-interpreter.ts` (parse, links, history), new `absent-row.ts` and the six writers of section 3, `semantic-operation-gateway.ts`, `surface-contract.ts`, `surface-runtime.ts`, `file-import-jobs.ts`, `record-with-lines.ts`, `program-answer.ts` | the six doors on an item and a made-up type with a link, off and on; a page opened before; each writer; the sentence at each door | *Stock:* an edit never writes the filler over a stored unit; a row of an engine with another value is refused. *Money:* a draft bill in another currency is. *Permission:* an app sends a box that is away and the database refuses | 14 |
| 3 | PUT AWAY, ADD. `engine-part-plan.ts`, `apply/` and `change-kinds/declare-engine-part.ts`, new `part-away-count.ts`, `release-activation-service.ts` (beside `beginCreditLimits`, `:1026`), `customization-service.ts`; **a migration**: one function that takes field IDs, finds table and column in the release itself, answers only "another value: yes or no, the first few", granted to the two logins of 0302 and no other | the plan's sentences; what still needs it; several units; arranged forms, moved while a box is away; two people at once | *Stock:* an item in kg saved between the reading and the yes stops the go-live. The same for a rollback and for an archived item. *Permission:* no other login may ask the count | 11 |
| 4 | UPGRADE. `upgrade-replay.ts`, `design-loss.ts`, `builder.ts` | two designs, with and without a new part: nothing gone, nothing new; a new box of an away part, one that is gone, one that is needed; replay twice | *Money:* a must or a condition that an upgrade would lose stops it | 8 |
| 5 | WORDS AND THE GATE. `refusal-words.ts`, the drawing of a review, `kinds`, the list of FIT-GATE-1 from the register | a company with the core alone is read whole for the words of each part; the list only shrinks | none | 5 |

1 before 2 and 3, which share no file and run side by side; 4 after 3; 5 beside 4. Critical, one full run and one read: 2 (posting files), 3 (migration, grant, activation), 4. **Closed until opened:** no part with boxes is registered by this packet, so nobody can put one away; ITEM-PARTS-1 brings the first.

## 11. NOT CHECKED

A real model of the assistant. Papers, reports, own code and outside pages with a part away, on a database. A phone. The real sign-in. A second company. Two people at once. Whether an engine that needs a unit is told of the filler by the check of a set-up. What a page costs (what is away is not in the release, so nothing is read for it, READ). The count: 0.06 s for a million rows of a plain table (RUN by the read). Two parts that both bring one box: refused here; `and` and "or" of WHOLE A.2 come with the first part that needs them.
