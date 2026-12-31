Verdict: REVISE
8dad659b7864abd509336f736971500f22fcc99a

Read by git only: the design, the order, section 5.14, and the code the design names. No suite was run. The shape is right: stored links as the only truth, a check on what is stored, off by default, every row judged by its own type. Five musts. All are sentences in the design now; each would be a fault in code later.

## Musts

1. **Two roles with the same link: passing down would show records and hidden fields it should not (rights 3 and 4).** Today a rule "own records only" is known by its link alone.
   - `ownRecordsFor` (`packages/runtime/src/role-reads.ts`) keeps one rule for each `relationId`: the last one wins. If role A passes down and role B does not, and both use the same link, which of the two holds depends on the names of the roles.
   - `fieldsHiddenFromRoles` in the same file, and `paper_kept_from_roles` in 0379, take a field as shown when two roles have the same link. Role A hides a price and passes down; role B shows it on own records only and does not. A person with both reads the records below through A alone, and sees the price there. `rolesShowPrice` and `readsOthersRecords` compare the same way.
   - A type can be kept to "own records" only if it has a link to a person itself (`personLinks` in `canonical-model/src/role-reads.ts`). An engine or a part mostly has none, so the role reads all of them or none, and "under an own machine" cannot be chosen where it is wanted most. The design does not say so.

   Cure: the tree is part of the rule's identity everywhere two rules are compared, in the program and in the database. Write down what two roles give together: the stricter one, as `ownRecordsFor` says today. Say what "own" is for a type without a link to a person, and for its lines. Owed control: one person with both roles, the same link, one passing down; the hidden field and the records below, asked of both statements.

2. **The place of the loop check does not do what is claimed (contract 3).** `prepareMutationOnClient` runs BEFORE the row is written. What it hands back for afterwards (`kept`) is run at two callers only (`module-runtime-interpreter.ts:5999` and `:8099`). Others drop it and then write, among them the refresh of a record's totals (`:13688`) and the edit at `:12152`; `updateRecord` there also writes links that follow a starting value. So "a writer nobody thought of is seen too" is not true of a check hung there.

   Cure: put the check in the functions that write the row, after the statement, as `requireOwnCode` is: `insertRecord`, `updateRecord`, `setRecordLink`, `setArchiveState` (a restore). The "at most one parent" and the 20 levels are asked at the same place. Say where the key is taken for a link that starts by itself: it is worked out late, when rows are already locked, and an existing record needs the exclusive key, not the shared one. The test that lists the writers also lists those of the interpreter.

3. **Refusals and questions name or count what a person may not see (contract 3 and 8, rights 1 and 5).** "Refuses, with the names on the way": the way can lead through a record that is hidden from the person who moves. The older guard, the nearest example, reads those names with no question of rights (`structureNames`). The check at activation "names the first records" to somebody who designs and may not read them. And rights 5 tells the mover "for how many records this may change", while rights 1 says no count tells what is left out.

   Cure: one sentence for all three. A name is told only of a record this person may read now, else "a record you may not open"; the number counts only those they may see, with "and there may be others you may not open" said always, not only when it is so. Add the refusal of a loop and the question before a move to the owed controls.

4. **A loop can slip in while the tree goes live (contract 8).** The design does not say when the records from before are checked. A writer on the old release has no guard. If the check runs before the switch, a move that commits in between is never seen.

   Cure: the check that counts runs inside the switch, after `lockPointerForReconciliation` in `release-activation-service.ts`: writers hold that pointer FOR SHARE, so none is half done there, and the switch is READ COMMITTED for this very reason. An earlier check may run as a warning. The switch has a time limit for its locks: measure the check on many records and say what happens when it takes too long (refused, never skipped). Owed control: a move by the old release that commits between the two.

5. **"No built-in types in this packet" goes against RULE ZERO 8 and the order.** The order says "one general block for every record type" and names site, yard and shelf; rule 8 says a block can be used on all types from the start, and only the owner allows an exception. A company that keeps its places in the built-in Location, or its things in Item, gets no tree. A company may extend both (`CUSTOMIZABLE_FIRST_PARTY_ENTITY_LOCALS`). And a tree is there already: the shipped Location has a link to the location it is inside (`relation.location_parent` in `apps/web/release/app.authored.json`, allowed in `conformance.ts:397`). I found no guard against longer loops for it. The design does not mention it.

   Cure: every type a company may extend can stand in a tree, Location with the link it has, and Location or Item as the top that a company's own types link to. Where a built-in type cannot have an upward link yet, name what is missing and its slice. Contract 9 then lists the direct writers for these types as well. If that is not wanted now, `post owner` with one plain question; the lane cannot decide it.

## Shoulds

1. **The database has a second copy of the rule.** 0393 made `record_kept_from_roles_on_page` and `paper_kept_from_roles_on_page` as text copies of 0379. Replacing only 0379's leaves the page of ended links on the old rule. It then shows too little, not too much. Name both in rights 4, and ask the test of the copies too.
2. **"Not under" a record the person may not see** must be neither true nor false, as with any value that is not there. As "false" it turns around under `not`, and a shared view quietly shows everything.
3. **A reading walk must end by itself** if a loop is ever stored: say that it stops at the level limit and refuses in words. The refusal at 20,000 also tells that there is much below; let it count only what the person may see, or say it the same way to everybody.
4. **One transaction that makes a record and then moves one** holds the shared key and asks for the exclusive one. Two of them block each other. Take the exclusive key first wherever the write also moves.
5. **Say in plain words that passing down gives acts too.** A role that may edit its own records may then edit, move and archive all that is under them. "Never which acts" is true and hides this. It belongs in what the owner reads, and beside the choice.
6. **Section 5.14 still says "the intended answer is materialized ancestry".** The reasons against it are good, and the design says openly that it departs. Change that paragraph in the same work, so that the plan and the code do not say two things.
7. **The index over all change documents** is written on every change of every record. Measure its cost on writing, as was done for the walk.
8. Declared reports, automations, board and calendar do not get "is under". The order asks for lists, reports, search and the assistant. Put this in the list for the owner, not only under "What people get".

## Checked and right
- A link between two types of one company carries the company in its key, and one from a company's type to a shared type does not. "Never mixed" in contract 1 is therefore needed, and enough for the links.
- The older guard of parts lists misses a link that follows a starting value and a moved line, by reading.
- "Own records only" has one builder in the program, and every reader I found goes through it.
- Archive: a record with live ones under it is refused unless the company chose otherwise; a merge changes no link.
- A key taken before the check, and each statement reading anew, is enough for two moves at once. A deadlock is tried once more by `withIdempotentTransaction`.
- Changes of a link, and links given when a record is made, stand in the change documents of the record.

I did not check: the measured times (no script is in the record), the 29 bytes left, and the figures "known for every record".

## For the owner
- The question of must 5, if the lane does not cure it.
- Passing down also gives the acts of the role on everything below (should 5).
- No migration is in this commit, so there are no new functions, logins, rights or tables to list. The design announces two: slice 4 (one index, one function) and slice 6 (the changed rule).
