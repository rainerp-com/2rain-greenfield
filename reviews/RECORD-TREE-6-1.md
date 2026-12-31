Verdict: REVISE
f4cdc9b58ede8b985d875712e288a5fd0a18ea82

The difference from ded98e257a, by git only, with the code it names. No suite was run and no speed was measured. The rule itself is right and closed: program and database agree by reading, and must 1 of both design reads is cured in code. One must is left: a second way to move a record, which tells the mover nothing.

RULE ZERO: held. No type, role or tree is named in the code; the choice is one more field of a kind companies already have, and the tests use types made up for them.

## Must

1. **A change of the place of stock moves access without a word (contract, Rights 8; claim 5 of the record).** The button "Change link" has two ways. A link that "may be changed later" goes through `preview` in `link-change-gateway.ts` and `notesOf`, which now say who may lose or get the record and what stands under it. The link that says where a booked record's stock is goes through `placing` in `link-change-action.ts` instead (`changeableLinks`, `place: true`). It says "No stock moves ..." and names the customer links that stop, and nothing about access. This difference did not touch that function.
   It can be reached: a made-up Yard that all companies share, with a link to its keeper; a link from the built-in Location to Yard; a booked Machine whose place is a Location; an Engine in the Machine; the four in one tree. A role has "own" on Yard by the keeper and on Engine by the tree. The Machine need not be kept to own records, so nothing refuses the design. Whoever changes the Machine's place to a Location of another yard takes its engines, with the acts on them, from one keeper and gives them to the other, and reads nothing of it before the yes.
   Cure: `placing` asks the same question as `opensFor` and `opensUnder`, from one shared function, and shows the same sentence; put it into what the yes agrees to. Test: the design above, the sentence on the page of the place, and a control that takes it off.

## Shoulds

1. **A link that is only suggested with another one is not asked where it leads out of** (`suggestedWith`). If it names a record that is not this person's, it reads as empty: the page says "empty, and for the new one ...", and the yes takes the record out of a place they may not open. In a tree that passes down this cannot happen, for such a link may not be filled in by itself. It can where a role is kept to own records without a tree, which the new exception in `ownRecordsProblem` lets stand beside a changeable link. Ask `namesOthers` there and leave that link closed.
2. **That exception has no reader number.** A design with "own records only" and a changeable link to that type, but no `ownUnder`, asks for no higher reader than before. An older server that is still running would serve it without the two new refusals. Ask for 325 there too, or write down why it does not matter.
3. **The sentence before a move is not tested.** `role-tree.test.ts` looks at `opensUnder`, not at what the person reads. No control covers "a place they may not open cannot be chosen", nor `makesOwn` with a tree (a new record sent for approval). Add them.
4. **The record should say that the exception in should 1 also holds without a tree** in the part for the owner, not only under "Decisions": it is a design that was refused before. `declareRoleReads` as a whole still waits for its own review, so nothing opens in the real sign-in now.

## Checked and right

- **Two roles.** A rule is its link, its tree and that role's own links above, in `ownRule` and `own_rule`. All the comparisons use it: `ownRecordsFor`, `fieldsHiddenFromRoles`, `rolesShowPrice`, `readsOthersRecords`, `ownedLinkTarget`, `paper_kept_from_roles`. A choice of a tree alone is never read as "all": without link and tree the program refuses and the database says "kept".
- **One answer.** Every read in the program goes through `resolveOwnRecords` and `ownRecordsPredicate`. Walking down (lists) and up (one record, the database) give the same by reading: 20 levels, archived records count, lines go with their record.
- **Companies apart.** Each step between two records of a company names it, down, up and in the database; a list compares ID and company together. An ID in two companies is theirs only if both are. Three controls stand on it.
- **Migration 0448.** The text of `staff_member_closed_part` is 0445's and one line. `record_kept_from_roles` and `paper_kept_from_roles` are 0379's with only the lines named. The copies are made as 0393 made them, and the page hands them the whole stored tables, not the cut ones, so the walk finds its types.
- **Other doors.** A changeable link is written only through its page: a plain call, the assistant and an import are refused by `activeLinkChange`. The refusals name no record, and a hidden place reads like one that is not there.
- **Refused in words** where nothing above is the role's own, also after a later change of the tree or of the link above. The approver reads the links above and that acts go with it.
- The eleven controls change what they say and name a fitting test, by reading.

## Traps at the join

- BATCH-303 has newer whole texts of `staff_member_closed_part` (0456, 0458, 0470). 0448 as it stands, given a later number, would open what those closed. Take the last text there and add the one line `('declareRoleReads','$.**.ownUnder')`.
- 0448 is also the number in RECORD-TREE-4 and in RECORD-TREE-5; 303 goes to 0488 already.
- I found no other migration in BATCH-303 that states `record_kept_from_roles` or `paper_kept_from_roles` again, so these two and their copies can go in as they are.

## For the owner

Everything new in the database, read from the migration; the list in the record is complete.
- Two functions, for the ones below alone and callable by nobody from outside: `platform.own_rule` (which records a choice makes a person's own, to compare two roles) and `platform.record_own_by_tree` (whether one record is the person's by a tree).
- Stated again: `platform.record_kept_from_roles`, `platform.paper_kept_from_roles`, their two copies for a page of ended links, and `north_star_internal.staff_member_closed_part` with one closed part more.
- No table, login, role, right, tick or clock. The choice stays closed in the real sign-in, alone and inside a set.
- To know before it is ever opened: the choice gives acts as well as sight. Whoever may change or archive their own records may do so with everything under them.

Not checked: the times in the record, the suites, clicks in a browser, the assistant's words with a live model.
