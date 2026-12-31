# RECORD-TREE-3: the tree on a page, slice 3 of trees of records

Status: CODE FINAL (gates below; the full run rides the batch)
CI tier: pull request
Branch `packet/RECORD-TREE-3` from `packet/RECORD-TREE-1`, with its 0b9f4863c merged in (read ACCEPT at ded98e257; the rest is tests). Contract: `RECORD-TREE-1.md`. Critical: rights, company separation. No migration.

**RULE ZERO. Which blocks make this, and can a company build the same in Customize without us?** A new form that the rows of ANY source can have, `tree`, beside talk, standing and ticks; each tree a company declares is a source with that form, and the company places it as a part of a page. Yes: on every type its trees name. No type, page or trade is named in the code, and no page shows a tree by itself. Proven on a made-up shore, and on sites, machines and jobs.

## For the owner: what is new
- **In the database: nothing.** No table, function, right, role, login, tick or clock. A reader number, 325, provisional: an older program refuses a page that holds a tree.
- **In Customize, without any tree:** an item, a sales order and a purchase order can get a link to another of its own kind; and such a link, a link the company added to these types, and the location a location is in can be marked "May be changed later", for whoever may edit the record. No new permission. Where adding links is open in the real sign-in, the link to the own kind is open with it; "May be changed later" waits for its own review there.
- **Closed:** a tree is there only for a design that declares one, and `declareRecordTree` waits for the owner's yes.

## What people get
- **The tree on the page of a record:** what stands in it, opened and closed row by row, 50 at a time, with "Show the next 50". What is open stands in the address, so Back, a copied link and a second tab work, and a level nobody opened is never read.
- **"Add below":** the ordinary form of a type that can stand there, with the link filled in. Any other way on can use the same address.
- **"Move":** the company's own button "Change a link", opened on that row; no button there, no "Move". From one kind of place to another is ONE yes now: the old link is emptied and the new one filled in one transaction, or neither. The page shows both before the yes and says that whatever stands under it goes along.
- **"Everything under this":** a link to the list of each type that can stand there, and to lists whose records name one of them (the charts of every nook in this cabin). Tabs, file and totals of the list keep to it; a note says what it is kept to, with "Show all".
- **Built-in types:** an item, a sales order and a purchase order can stand in another of their kind, and a location by the link it has; such links, and links a company added to them, may be "changed later". Links our own modules go by may not.

## Rights
1. Each row is told by the list of its own type, asked as the person who looks, in the company of the record: own records only, hidden records and removed rights hold as there.
2. Under a record that is kept from them, what they may open stands under "Something you may not open", without a name, a type, an ID or a number. "There may be others that you may not open" is said each time, whether it is so or not.
3. The address opens only a row that is shown: the ID of a hidden record in it changes nothing.
4. **The full right to a type, or nothing:** a type seen only by name, by a tick, or by a right in one company to what all companies share counts as hidden here, for a row, for a list by a link and for the record of the page itself ("Not shown to you."). It is the same question slice 1 asks (`fullRight`). That a visible record stands somewhere under this one is still told, as the contract has it (rights 1).
5. By a link they choose, or one that is suggested with it, nobody moves a record out of, or into, one they may not open. The check goes by what is stored, for a hidden place reads as empty. A suggested place that would do so, or be a second one, stays as it is and says so. **A place the system fills in by itself** (a starting value without "only suggest") is the company's rule and no person's choice: it follows as slice 1 has it, also out of a hidden record.
6. A filled-in link of a record they may not open leaves the box empty, in the same words as one that is not there.
7. Under a record all companies share, what stands there is told for each company this person may read, with the company's name where it is not theirs of the moment, and opens in its own. Whose a record is goes by its type, never by the page.

## Limits
- 40 rows open on one page. Of records that are kept from a person, a page looks past at most 1,000 that have something under them; more is covered by the sentence of rights 2.
- The lists of "everything under this" open for the company of the page alone, as every list.
- Under "Something you may not open" the first 50 stand; the others are in the lists.
- Opening a row loads the page again, at that row. A script that changes only the part would be nicer.
- **A party cannot stand in a party yet:** its page has not the ordinary form and list that a link needs. No shipped built-in type is of one company today; that rule is proven on the compiler alone.
- Archived ones are counted and shown on request; "Add below" and "Move" are not offered on them.

## Measured
19,960 records in one job, in a table filled a moment before: the page with its first 50 takes 0.8 s, also where 19,900 of them are kept from the reader.

## Decisions taken, for the owner to see
Under a hidden record a row does not name the link it stands by, for that tells what kind of record is hidden. What is open stands in the address and is kept for nobody. A row says its type and the link it stands by. Archived records are left out until asked for, with their number. None of it needs new software or a cost.

## Gates (Node 22.22.2, PostgreSQL 16; code at e5ec541132)
- PostgreSQL, 0 failed: `record-tree-page` (rights, companies, 19,960 records), `record-tree-clicks` (a real browser, from placing the part in Customize to the lists), `record-tree-moves`, `record-tree`, `-lists`, `-rows`; neighbours `record-parts-budget`, `-rights`, `-rows`, `-clicks`, `-made-up`, `link-later`, `-follows`, `-clicks`, `-chain`, `customize-link-later`, `-item`, `structure`, `live-parts`, `step-buttons-clicks`.
- Controls red for the reason they name, and restored: the twelve of `RECORD-TREE-3.expected-red.json`; of slice 1 `record-tree-other-company-counted`, which follows its text, and `record-tree-two-places-unchecked`, which is held by a new record alone now: a move leaves the other place by itself, so one line of `record-tree.test.ts` expects that.
- Both type checks, eslint and prettier on what changed, `regen-shared --check`, `check-expected-red.sh`; the 103 unit, integration and page files that name what changed here; 14 architecture files. In the golden pages only the name of the style sheet changed.
- Red here alone, for want of a real Docker: `repository-hygiene` part 10 and `dependency-boundaries` parts 18 to 20.
- After those, whose a record is and the full right to a type were made stricter: the tree and part files, the controls these touch, both type checks and the architecture files ran again on that; the files of `link-later`, `structure`, `live-parts`, `record-parts-budget` and `step-buttons-clicks` did not.
- After its read (REVISE at f89799621e, one must: the suggested place of rights 5) and three shoulds, all cured: the tree files, all of `link-later`, `customize-link-later`, `step-buttons-clicks`, the new control and both type checks ran again. No design Customize accepts today reaches that must; its test keeps one record from the person's reads by hand. Second read: ACCEPT at fabb41f809; after it only tests, with one control more: the question is asked again at the yes.
- NOT VERIFIED: the whole suites, `check-records.sh` (a commit it reads is not in this checkout), a live model that drafts the part, a phone.

## For the join
- The source of a tree stands in `record-tree-level-source.ts`; RECORD-TREE-4 has `record-tree-source.ts` for its two.
- Suites 914 and 915 and reader 325 are provisional.
- RECORD-TREE-4 has the same line for arranged pages in `link-set-dependents.ts`; RECORD-TREE-5 and -6 change `record-tree-walk.ts` too: one step down stands once here, `stepBelow`, and `walkBelow` goes by it.
- RECORD-TREE-4 finds every company by a function of its own (`everyCompany`); mine is `everyRecord` in `record-tree-level.ts`: one can go.
- RECORD-TREE-6 changes `link-change-gateway.ts`: the words on who sees a moved branch go beside `trees`.
- Early check: `record-tree-page`, `record-tree-clicks`, `record-tree-moves`, `record-parts-budget`, `link-later`.

## Test it yourself
1. Customize: the types Cabin and Nook, the links "In nook" (Nook to Nook) and "In cabin" (Nook to Cabin), both "May be changed later", and the tree "Where it is" over both. Publish.
2. Arrange the page of Cabin: add a part, "Where it is", shown as "A tree to open and close". The same for Nook. Publish.
3. Make a cabin Hut and a cabin Barn. On Hut press "Add below: Nook", name it Cellar, save. In the "…" beside Cellar choose "Add below: Nook" and name it Shelf.
4. On Hut open Cellar with "+". Beside Shelf choose "Move", then "In cabin", Barn: the page shows "In nook" becoming empty and "In cabin" becoming Barn. Say yes. Shelf stands in Barn, with all that was in it.
5. On Barn, under "Everything under this", press Nook: the list has Shelf alone; "Show all" brings the others back.
