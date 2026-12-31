# RECORD-TREE-6: what is a role's own passes down a tree of records

Status: CODE FINAL at 82e6225c68, read ACCEPT there (reviews/RECORD-TREE-6-2.md on claude/review-RECORD-TREE-6-2); the full run rides the batch
CI tier: pull request
Branch `packet/RECORD-TREE-6` from `packet/RECORD-TREE-1` b790f19c46, with it merged in again at 0b9f4863c (all but tests and words read ACCEPT at ded98e257a). First read: REVISE at f4cdc9b58e, one must, cured here. Slice 6 of its contract, part "Rights", points 4 to 8. Critical: rights, company separation.

**RULE ZERO. Which blocks make this, and can a company build the same in Customize without us?** One more choice in "What a role does not see": a tree of records the company made. Yes: for every role of its own and every record type it built that stands in a tree. No type, role or tree is named in the code; the proof uses made-up types (`role-tree-types.ts`).

## What exists, what is new
- "Own records only" kept a role to records with a link to the person. An engine or a part mostly names nobody, so a role read all of them or none.
- New, off by default: beside that link, or alone, the company picks a tree. A record is then own if its own link names the person **or** if it stands, up to 20 levels down, under a record that is own by **that role's own link** on a type above it. Its lines go with it. Never up, sideways, to another type the choice is not made for, or to another company. Hidden fields stay hidden.
- **It gives acts too:** the role may change, archive and otherwise do with those records what it may do with its own. The choice says so on the form, and the approver reads it with the links above that count.

## For the owner, everything new in the database (migration 0448, provisional)
- Two functions nobody may call from outside: `platform.own_rule` (which records a choice makes own, to compare two roles) and `platform.record_own_by_tree` (whether one record is the person's by a tree).
- Stated again with them: `record_kept_from_roles`, `paper_kept_from_roles` (0379) and their two copies for a page of ended links (0393), made again in the same way. `only_own_records` stays as it was: it asks only whether there is a choice, and one without a link is one.
- `staff_member_closed_part`: one line more, put into the text that is there. No table, login, role, right, grant, tick or clock.
- **Closed:** `ownUnder` of `declareRoleReads` stands in `STAFF_PARTS_CLOSED` and in the database, alone and inside a set, also where the kind itself would be open. Reader 325 (provisional).
- **A design that was refused before may stand now, also without a tree:** "own records only" of a type beside a link into that type which may change later (nooks move between cabins, a role sees only its own cabins). The page of the link answers for it: it takes nobody's record out of a place they may not open, and into none. Such a design asks for reader 325 too, so no older server serves it.

## Claims
1. A rule is its link, its tree and that role's own links above (`ownRule`, `own_rule`). Everywhere two rules are compared all of it is compared. Two roles with different rules: the person is held to both, and a field one of them hides stays hidden.
2. A choice of a tree alone is never read as "all of them". It is refused in words where nothing above is the role's own, and so is every later change that would leave it so (the tree or the link above taken off).
3. All statements give one answer: the list, the record, the question before an act, the database's and its copy for a page.
4. Two companies can hold a record under one ID: each step and the answer name the company.
5. A move: whoever moves reads that it changes who may open the record and what stands under it, and that there may be others under it they may not open. A place they may not open cannot be chosen, with the same sentence as one that is not there, and nobody takes a record out of one. This holds for both ways a link changes: the one that may change later, and the place of a booked record's stock (`link-change-rights.ts` has the question and the words once).
6. A link of such a tree is never filled in by itself (`linkIsMoreThanAName`).

## Speed (sandbox, 100,000 nooks and 100,000 trinkets in one company; median of 6; the whole request)
| | few own | 4,000 own | all 200,000 own |
|---|---|---|---|
| list | 40 ms | 106 ms | 2.3 s |
| one record | 30 ms | - | 29 ms |

The same list for a person kept from nothing: 57 ms. Right after a bulk load, before PostgreSQL has statistics (median of 3): 400 own, 1.0 s; from record to record it had not finished after minutes, so the walk goes level by level. A record known by its ID walks up instead. JIT is off for a read with a tree: compiling took longer than the read.

## Decisions, one line each
- "Own" above is decided by links to the person alone, not by whether that type passes down itself.
- A type above which the role reads whole, or has no choice for, gives nothing: only an own link counts.
- As before, only types the company built can be kept to own records, so built-in ones can stand above but not be the ones kept.
- No limit of 20,000 here: a part shown as the whole would be wrong, and a refusal would close every page of that person.
- A link into a kept type is never suggested from another record: such a rule is refused beside the choice, as before. The reader's first should cannot be reached for that reason; the page asks all the same.

## Known, not changed
- Older than this: a field one role hides by another rule stays hidden from somebody who holds only the other role. Too little is shown, never too much. Turning this choice on for one role can bring that about for a second one. On the board as `finding hidden-field-of-a-role-not-held`.
- The own link of a parent and its lines without a tree compares IDs without the company, as before.
- At the join: 0448 goes after the last migration that states `staff_member_closed_part` whole (BATCH-303 has 0456, 0458, 0470); RECORD-TREE-4 and RECORD-TREE-5 have a 0448 too. It states `record_kept_from_roles`, `paper_kept_from_roles` and their copies; nobody else does so far.
- Not yet: the tree on a page and its "Something you may not open" (slice 3); the assistant's words for a tree in this choice are in the drafter, not scored by a live model.

## Gates (Node 22.24.0, not the pinned 22.22.2; PostgreSQL 16)
- Types (both projects), eslint, prettier, `regen-shared --check`, language coverage, `check-expected-red.sh`, the picture of the database: green.
- PostgreSQL, 0 failed: `role-tree` (8), `role-tree-place` (1) and 33 neighbours one by one: the role-reads, role-papers, role-sends, role-shown-prices, link-later, link-start, record-tree, outside-preview, closed-parts, ended links and own-names files. After the cure again: both `role-tree` files, `record-tree-rows`, `closed-parts-in-sets`, `role-reads-approvals`, `kept-at-change`, `change-link-button` and the five link-later files.
- Unit: the 103 files that name what changed, 1306 passed, 0 failed. Compiler, agent and integration suites: green but for `determinism`, which wants Node 22.22.2.
- Architecture suite: 11 of 567 red. Three were this lane's and are cured (older controls pointed at texts 0448 stated again; the unit test reached a helper that starts a database, two tests). The other eight are red on b790f19c46 here as well: no Docker, run as root, a shallow history.
- Controls: the 15 of `RECORD-TREE-6.expected-red.json`, and four older ones whose text moved (`cs1-own-records-on-a-page`, `le271-new-record-of-somebody-else`, `company-code-own-read-through`, `role-sends-own-records`), each red for the reason it names, and restored.
- The pair list: 2226 of 2227; the one left asked for the pairs of a tree, which RECORD-TREE-1 has written since and is merged in; that one again: green (117).
- NOT VERIFIED: the whole suites, preflight as one run, clicks in a browser, a live model.

## Test it yourself
1. Customize: types Cabin and Nook, a link "Keeper" from Cabin to a person, "In cabin" from Nook to Cabin and "In nook" from Nook to Nook. "Tree of records": tick the last two. Publish.
2. "What a role does not see", a role of yours: for Cabin choose "Keeper"; for Nook leave the person empty and choose the tree. Read what the approver reads. Publish.
3. Give a person that role and make them keeper of one cabin. They see that cabin, the nooks in it and the nooks in those, and no other. Move a nook to another cabin: it is gone from their list with everything in it.
