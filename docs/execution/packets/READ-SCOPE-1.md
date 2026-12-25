# READ-SCOPE-1 — a company hides a field from a role, lets a role see only its own records, and shows a price without its cost

Status: BUILDING (code final, round 2, after the REVISE of the full review; gates and controls are running)
CI tier: pending full
Branch `packet/READ-SCOPE-1` from `origin/main` 28e63b0b0, with `packet/LOOKUP-KEEP-1` joined (its accepted round 4, 8e7d13aa1), because part 3 shows that packet's price. **It joins after LOOKUP-KEEP-1.** Critical: rights. Every choice is the company's own, in Customize, on its own roles, off until made, read in words by the approver.

## What it is
One declaration, `roleReads`, beside the staff roles: a role, a record type, and any of three: hidden fields; the link to a person that must name the signed-in one; prices shown without their cost. One change kind, `declareRoleReads`, by form or assistant. It is no grant and no version of a role: it holds at once when the release is live, and a rollback takes it back. No migration, permission or grant.

## Claims
1. **A hidden field is gone** from record, list, search, sort, filter, count, sum, report, page, form, approval cards and their history, and the assistant's answers. It joins the set COST-HIDDEN-1 takes out of a query before anything is read; no second mechanism.
2. What is worked out from it goes with it (formulas, totals, on any type), and so does a value that starts from it (LOOKUP-KEEP-1) with its evidence, also after that rule is taken off. The approver reads the names.
3. A guess tells nothing: a filter, sort, save or proposal naming it is refused with the same words right or wrong. A save never empties what the person was not shown.
4. **Own records only:** the condition stands in the SQL, before count, page and search. Lines follow. Another person's record answers as one that does not exist: for a read, an action, a request for approval, its history, its decision, and a file by its ID.
5. A link to it says "not visible to you" and gives neither name nor ID. A total over others' records says "not shown for your role", never 0 and never a part. A report, diary or plan over them is refused.
6. Rights add up, company by company (D1, D2). Which roles read a type is asked by the right to read its records, never by its calendar's. What is not known gets the stricter answer. An AI employee, scheduled work and a workflow are held to both sides.
7. A new record starts with the person; the form says before the save when it would be gone from their sight (D3). A saved one given away returns nothing.
8. **What cannot be withheld is refused in words**, naming the part and both ways out (D8), for every later change too. A place nobody has ruled on counts as "would still show it": by the ID it names, and, for all 26 keys of an action and 13 of a stage change, by its place; a test holds that list against the language.
9. **Who does not see a value of a request cannot approve it**, reads why and who can, and may decline it. The waiting steps of workflows ask the same questions, and one on somebody else's record is not there.
10. **A price made of a cost with a mark-up** can be shown by a tick for one role: the price (32.00) and what is worked out from it, never the cost (20.00), the mark-up (60 %) or the note of where it came from. The same change hides the mark-up from that role, for with both the cost could be worked out. A price that may be the cost itself is refused. It stays shown when the rule is taken off.
11. An application without the choice compiles to the same bytes.

## The full review
REVISE on 65a5b607d, ACCEPT on be94aed82, closing ACCEPT on 5a9a29b99: no product change since. B1 (the calendar's right), B2 (approval cards) and B3 (approvals of others' records) were true; each has a test and controls. In the same round: speed; an automatic step that reads a total of a hidden field is refused; a role that something is kept from says "give that back first"; the company is passed where a link says whether it is gone or not visible; giving a saved record away is proven.
**Speed.** `IS TRUE` kept the link's index from being used. With 100,000 jobs in one company, one person's list read 100,029 rows before and 2 now (195 and 139 ms in the sandbox).

## Decisions
- Only fields the company added can be hidden. A field a role must fill in, one records are found by, and the name of a record cannot.
- With own records these stay possible: stages, simple actions, approvals, time clock, work log, totals, values that start from another type, files added to the record. Refused beside them: buttons that make another record, linked steps, bookings, stock, prepared bills, file and signature fields, papers, due rules.
- The tick is for one role and one price, not for everybody without the cost right. A price whose source the role sees is refused: with both, the mark-up is told.
- What all roles of a person give TOGETHER decides about such a price: who sees its mark-up through another role is not shown it. A price shown on own records by one link is not shown on others, be they everybody's or own by another link.
- A role with every permission, and the owner, cannot be restricted.
- One small addition to LOOKUP-KEEP-1's record of former rules (`copies`: which fields a price may take over as they are). Its engine is as it was.

## Limits
- Somebody who hears the mark-up can work the cost out from a shown price; the approver reads this. Who sees it through another role is not shown the price, and the page says why.
- A price can stay hidden from everybody when an older rule used another mark-up table; too little is shown, never too much. By hand: hide that table's two fields from the role. Follow-up: count a field as unseen where none of the person's roles reads its type.
- A price that ever started from a cost without a mark-up stays hidden, tick or not.
- Papers and files made before stay as they are, and so do an assistant's earlier answers. A field that was ever on a printed paper cannot be hidden.
- Links and stages cannot be hidden. The person is always reached by a link.
- A waiting workflow step from before the choice that CREATES a record for somebody else is not asked whose it will be. Follow-up.
- An action that gives a saved record to somebody else has no button in Customize yet; it is proven with that action written into the design by hand.

## For the join (BATCH-270)
- Query reader 223, as the review gave it. Pack the shards again (356 to 367 here), and run the pins and the pair list again.
- **ROLE-CHOICES-1:** `rolesIn(result.rows)` must count only rows that grant the read, or a role with only a tick lifts a restriction. Test one person with both.
- **HISTORY-1:** `changeHistories` names a type: beside own records it is refused until `OWN_PARTS` has it. Its rows are read beside the gateway, so before it is let in: a hidden field changed before it was hidden, a link to another's record, a job that changed hands.
- **LOOKUP-KEEP-1 had one red of its own:** `steps-that-stay.test.ts` did not know its refusal `MODULE_STARTING_VALUE_REFUSED`; answered here (a linked step changes no field and no link, so nothing is looked up for it).
- APPROVE-BY-AMOUNT-1, CREDIT-LIMIT-2, NUMBER-OWN-1 and BUY-FROM-LIST-1: as the review lists them. A new key on an action or a stage change makes the test of claim 8 red until somebody rules on it.

## Company B (`company-rule-pins.json`)
Both texts were printed and compared with 28e63b0b0, LOOKUP-KEEP-1 included. Release, assistant's prompt and approver's text: the same bytes. New are only `roleReadsOffers` and `startingValueOffers`, the schema and sentence of the two kinds, and their names in the list of kinds. Nothing is gone or changed.
