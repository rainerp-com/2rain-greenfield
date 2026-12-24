# READ-SCOPE-1 — a company hides a field from a role, and lets a role see only its own records

Status: BUILT, parts 1 and 2 (gates in lane as listed; full CI rides the orchestrator batch). Part 3 waits, see below.
CI tier: pending full
Branch `packet/READ-SCOPE-1` from `origin/main` 28e63b0b0. Critical: rights. Design read and ACCEPTED (`reviews/READ-SCOPE-1.md`), its rulings D1 to D8 are built in. Every choice is the company's own, in Customize, on its own roles, off until made.

## Open: part 3, a selling price made of a cost, shown by a tick
**Not built.** It needs the starting values of LOOKUP-KEEP-1, which are not on main; that packet had a REVISE open when this one was finished (round 2). Its rights file (`agreed-prices.ts`) puts the cost, the price and the evidence in one withheld set. The tick takes one price field, and what is worked out from that price alone, out of the set; never the cost, the mark-up or the evidence. It belongs beside `roleReads`. Do it once that packet is code final.

## What it is
One declaration, `roleReads`, beside the staff roles: a role, a record type, hidden fields, and optionally the link to a person that must name the signed-in one. One change kind, `declareRoleReads`, by form or assistant. It is no grant and no version of a role: it holds at once when the release is live, and a rollback takes it back. No migration, permission or grant.

## Claims
1. **A hidden field is gone** from record, list, search, sort, filter, count, sum, report, page, form and the assistant's answers. It joins the set COST-HIDDEN-1 takes out of a query before anything is read; no second mechanism.
2. What is worked out from it (formulas, totals, shown calculations, on any type) goes with it. The approver reads the names.
3. A guess tells nothing: a filter, sort or save naming it is refused with the same words right or wrong. A save never empties what the person was not shown, on the record or its lines.
4. **Own records only:** the condition stands in the SQL, before count, page and search. Lines follow. Another person's record answers as one that does not exist, for a read and for an action.
5. A link to it says "not visible to you" and gives neither name nor ID; its name cannot be searched. A total over others' records says "not shown for your role", never 0 and never a part. A report, diary or plan over them is refused.
6. Rights add up, company by company (D1, D2): a second role that reads the type without the restriction lifts it where both are held. What is not known gets the stricter answer. An AI employee, scheduled work and a workflow are held to both sides.
7. A new record starts with the person; the form says before the save when it would be gone from their sight (D3).
8. **What cannot be withheld is refused in words**, naming the part and both ways out (D8), for every later change too. A place nobody has ruled on counts as "would still show it". By name among them (D6): paper sent by email, link to a customer, automatic step, reminder, printed paper.
9. An application without the choice compiles to the same bytes.

## Decisions
- Only fields the company added can be hidden. A built-in field is read by platform code that no list of the application names.
- A field a role must fill in, one records are found by, and the name of a record cannot be hidden.
- With own records these stay possible: stages, simple actions, time clock, work log, totals, rules on the record's own fields. Refused beside them: buttons that make another record, linked steps, approvals, bookings, stock, prepared bills, files and papers, due rules.
- A role with every permission, and the owner, cannot be restricted.
- Taking off the formula of a hidden field leaves its stored values; the approver reads that they will be seen.

## Limits
- Papers and files made before stay as they are, and so do an assistant's earlier answers.
- A field that was ever on a printed paper cannot be hidden: old versions of the paper stay in the design.
- Links and stages cannot be hidden. The person is always reached by a link, never by a text field.
- Lists of own types offer no download, so "export" is proved by the shared path alone, not by a file. No report over a restricted type was run on PostgreSQL.
- An action that gives a saved record to somebody else has no button in Customize today; the save that does it returns nothing (tested on create).
- ROLE-CHOICES-1's tick was not here to be tested beside this one (review's last point): test it at the join.

## Found
- The page's "open the linked record" button carried the linked record's ID. The gateway now states neither.
- The demo application names its roles anew at every go-live, so a demo person loses a company role then. Real roles are not touched by it.

## Company B (`company-rule-pins.json`)
Both texts were compared with main. Release, assistant's prompt and approver's text: the same bytes. New are only `roleReadsOffers`, this kind's schema and sentence, and its name in the lists of kinds.

## Numbers
Query reader 219. PostgreSQL shards 356 and 357. LOOKUP-KEEP-1 also takes shards from 356 on: run the packing command at the join. Two new parts in the pair list, `role.hides` and `role.own`: no crash and no silence; the refusals are all claim 8's sentence.
