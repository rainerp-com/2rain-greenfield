Verdict: REVISE
f89799621ebe98b053c5ca6f145efb267d80752f

Read by git only, nothing was run: the difference from packet/RECORD-TREE-1 at 0b9f4863c, by the contract ("The tree on a page", points 1, 6, 7; Rights 1, 2, 8) and the record. One must, in one file. RULE ZERO holds: the tree is a form of a source, a type is named nowhere in the program, and the tests use types they make up.

## Must
1. **A place that is only suggested moves a record out of a hidden one, and nobody is told.** packages/postgres-provider/src/link-change-gateway.ts: `leavesFor` asks only about `ask.relationId`. The links "suggested with it" (`suggestedWith`, a starting value with "only suggest") become presses after `lead`, in `preview` and in `confirm`, and no question of the tree is asked about them.
   - How it happens: a nook has the link "Chart" and the link "In nook", both may be changed later; "In nook" is suggested from the chart's nook. Nook N stands in nook H, which Ben may not open. Ben changes the chart of N. The chart is no link of a tree, so `leavesFor` answers nothing. `suggestedWith` reads H as empty (`from: null`, for a hidden place reads as empty), the page says "In nook: empty, and for the new one ...; your yes changes it too", and the yes takes N with everything under it out of H.
   - Against Rights 8 of the contract and point 5 of the record ("Nobody moves a record out of, or into, one they may not open"). The same hole that this slice closed for the chosen link. The sentence "Whatever stands under it goes with it" is missing there also when nothing is hidden.
   - Cure: ask `leavesFor` of each suggested link that is a link of a tree, with that link and its new place, in `preview` and in `confirm`. Refused: the suggestion is `closed` and stays as it is, as one that may not change does already; the chosen link goes on. Not refused: its trees go into `trees`, and a place it would leave by another link either goes with it or closes the suggestion. A test with a person who may not open H, and a control that takes the question away again.
   - Say in the record what holds for a place the system writes itself in the same write (a starting value without "only suggest"): there no person chooses. If that stays the company's rule, "nobody" in point 5 is too much said.

## Shoulds
1. `trees` names only the trees the chosen link is in. A place that is emptied can stand in a second tree too; the record leaves that one as well and the page does not say so. Take the trees of all links that change.
2. `billed` looks at the chosen link alone; a link that is emptied can ask the same (`action.effect.asks`), so the sentence on days to pay and tax can be missing.
3. No test for two lists on one page of 50 (a type with 60 and one with 100 under one record, pages 2 and 3). I followed it in the code and it is right; nothing holds it.
4. The control of slice 1 that lost a kill ("a record never stands inside itself") is explained, and "a new record stands in one place" holds it. Nothing to do.

## Looked at and found right
- Each row comes from the list of its own type, in the company of the record; the full right is asked by `fullRight`, for shared types without a company. A tick, a name and a right in one company tell nothing.
- Under a hidden record: no name, type, ID, number or link. IDs in the address open only rows that are shown. "There may be others" is always said.
- Companies: `stepBelow` holds each step to tenant, environment and, within a company, that company; under a shared record only the companies this person may read.
- The move itself: stored places are read, not shown ones; all presses are one transaction; the seal and the revision cover the emptied links; a refusal of the second half undoes the first.
- A list whose address names no good record is kept to nothing. A filled-in link says the same for a hidden record and for none.
- Built-in types in their own kind: the storage rule keeps an order within its company; required links and lines stay refused; links our modules go by cannot be made changeable. No code of ours goes by the parent of a location, so moving one moves no stock and no right.

## For the owner: what is new
- Database: nothing. No migration, function, login, right, role, table or clock. I found none that the record leaves out.
- A page can show a tree, only where a design declares one; that kind of change is closed.
- **The record should add this in a plain sentence, for it needs no tree:** in Customize an item, a sales order, a purchase order or a party can now get a link to another of its own kind, and such a link, a link the company added to these types, and the parent of a location can be marked "May be changed later" (by whoever may edit the record; no new permission). `declareLinkLater` waits for its own review in the real sign-in. `addLink` is on the list of kinds that can be opened there, so where it is open, the link to the own kind is open with it.

## For the join
Reader 325 and suites 914, 915 are provisional, as the record says. `stepBelow` and `walkBelow` meet RECORD-TREE-5 and -6, link-change-gateway.ts meets RECORD-TREE-6: the cure above sits in the same function.
