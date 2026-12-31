Verdict: REVISE
60563345d060ee0a961a3af71ae8bf08e2ebdf33

Read of PART-OPEN-1, 19cfb859f3..60563345d0, with the kind as it stands on main and the last text of the database functions. Git only, nothing was run. One must; it is about what comes after this commit, not about the six parts of today. For those six I found nothing that would do harm.

## Must
**1. The yes to this kind is also a yes to every part that is registered later, and the first one is already on its way.**
- The kind is opened by its name alone. Neither the page, the worker nor the database asks WHICH part: `everyKindOpened`, `staff_member_opened` and `staff_member_closed_part` have no line about it. No test asks for an answer when a part or an act is added: `staff-kind-fields.json` lists the fields of the change, not the parts.
- packet/BATCH-301 (5168ef81f7) registers a seventh part, "Other currencies" (`northstar.ledger:part.other_currencies`): seven acts, among them changing money and working out open amounts, and two ready lists. It lands before this piece. Its record says "Everything stays closed". Nothing but this kind keeps its buttons closed in the real sign-in.
- The question to the owner (`owner-parts-open`) names six parts. After their yes the seventh would be open too, unread and with nothing typed.
- It also makes the record untrue: "A part that brings a ready list ... No part has one today." With that part, "add it" makes a set with `saveListView`, which is refused with "not open here yet", though the page offered it.

*Cure:* name the parts whose review is done beside `REVIEWED_KINDS`: the six, by ID, with their acts. A change with any other part is closed, alone and in a set, on the page and in the worker, and is not offered to a signed-in person. A test fails when a part, or an act or a list of a named part, is registered without an answer there. If the database is not to hold the same list (that needs a migration), say in the record that the worker is the only wall for this.

## Your questions
- **Is anything open that was closed, with nothing typed?** No kind, form, address or press. `inSet` is empty and the form is not drawn until the row is there; the worker and the database read the row themselves. One guard became thinner for every set: should 1.
- **Can it carry something with a closed word of its own?** Today no.
  - By form, only the part, the page and add or take off are sent.
  - By hand there is one road for typed members: the field `ready` of the form "saved view" is read as it comes. `writes` typed there is not used for its own member, but the members after it are worked out from it, and each look cleans only one member more. So a set of four or more could be SAVED with somebody's own words on a button. It cannot go live: the worker works all out again and takes only what comes out the same (`recordsAsStored`), and that is only so when every member is clean. See should 3.
  - A set with any other kind is refused on the page, also when that kind is open.
  - A list or page comes only from the part. A button that comes back keeps the words and place the company gave it.
- **What does `namesUnavailable` let through?** Only `things` of a part that is added, and these are worked out anew when it is drafted. Page, part, buttons and lists are still asked. Nobody learns a name by adding. By taking off, one can: should 2.
- **Does it give a right?** No. No permission, grant or role is written; each act asks its own right.
- **An act under way when its part goes:** a press is refused as something that is not there. An open reconciliation, months not depreciated and costs still to be spread wait and are there again with the part; reversals agreed on go on. The person reads this before the yes. What a workflow has under way in a part that goes is not told; UPGRADE-REPAIR-1 builds that.
- **RULE ZERO:** holds. A general kind and its declarative form; no page or engine is known by name.

## Shoulds
Shoulds 1 and 2 reach nobody today: only the owner's seat may author here, and it is given every right of the application. They matter on the day somebody else may.
1. **`namesUnavailable` no longer reads a set's own fields.** Before, the whole change was walked; now only `patches`. `reuseReport` holds the ID and the name of an existing type, and is shown in the list of saved changes and on the review. Ask the rest of the set too, and test it with a hidden type that stands only there.
2. **Taking off is asked too late.** The page asks before `writes` exists. The answer then shows the whole text: names of pages, lists, reports and workflows of types this person may not read. Only afterwards is it found unavailable, and then the page says "This kind of change is not open here yet", which is not so. Ask once more after drafting, and answer as for a type that is not there. The control `part-open-taken-off-is-asked-whole` proves the function, not this road.
3. **Take `writes` off what is sent, at the start of a draft,** as `written` and `buttons` are. Then no draft can hold typed words, and the worker is the second wall, not the only one.
4. **The assistant and a set of parts.** `inSet` counts for both writers, so a set of parts from the assistant passes "Describe a change" although this kind is not offered to it (N5 of SIGNIN-PAGE-1). Give that call an empty `inSet`.
5. **Tests.**
   - "Closed, by hand" in `staff-engine-part` sends `source: 'x'`, which is refused as an outdated form also when the kind is open. Send the right `source`, so that the closed kind is what refuses. (`staff-engine-part-kept` does prove it, for the press "Keep these buttons".)
   - No signed-in owner takes a part off in any test. Add it, with the button gone from the page and a press of it refused.

## At the join
- `staff-review-kinds.ts`: every waiting batch still has `declareEnginePart` in the list "after its own review". Kept from both sides it stands on two lists, and `staff-review-kinds.test.ts` is red. Take it out there.
- `status` and `signedInOverview` with UPGRADE-REPAIR-1 (488543ba99): keep both. The page should then say that the version waits, and show the button.
- `enginePartOffers` takes a second argument in 301; `listed: true` stands a few lines beside it.

## For the owner's list
- No new table, function, login, right, setting or migration. Nothing opens with this commit.
- What the yes would mean: an owner adds one of six named parts to a page, or takes it off; a second person approves, or the owner alone where they are the only one who can. It gives nobody a right and posts nothing by itself. Whoever already holds the right for a button can use it from then on.
- Until then a new company in the real sign-in has no button for its books, and a company of before stays on its version.
- **The yes should wait for the cure of must 1.**
