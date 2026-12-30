# FIT-WHOLE: one design out of sixteen reports

Design work only. You change NO product code, no test and no other document. First read `git show origin/claude/fit-brief:lane-briefs/FIT-1.md`: the owner's words, the words core / part / leak / moment of need, the businesses A to H, sections 5 ("Never"), 6 and 9 bind you too. Everything is about main `412a72fd2054fd4f9db5a28e8af2fe3ae4aad9b8`.

## 1. Before you start
1. `git fetch --unshallow || true; git fetch origin '+refs/heads/claude/fit-*:refs/remotes/origin/claude/fit-*' '+refs/heads/packet/*:refs/remotes/origin/packet/*'; git switch -c claude/fit-whole 412a72fd2054fd4f9db5a28e8af2fe3ae4aad9b8`. If `origin/claude/fit-whole` already has a commit that is not yours, stop and change nothing.
2. Read all sixteen reports WHOLE, the `.md` and the `.json`: `git show origin/claude/fit-<lane>:docs/design-notes/fit/<LANE>.md`. Lanes: STOCK COST TRADE OWED BOOKS COMPANIES BOOKING BILLING WORK FLOW RECORDS SCREENS PAPER PEOPLE ASSIST SEEN. SEEN is what the running application really shows: where a report and SEEN differ, open the code and settle it.
3. Read on `origin/packet/BOOKS-PARTS-1`: `docs/execution/packets/BOOKS-PARTS-1.md`, `packages/canonical-model/src/engine-parts.ts`, `packages/canonical-model/src/placed-things.ts`, `packages/compiler/src/unplaced.ts`, and how `declareEnginePart` is applied. At least six lanes name it as the thing to widen: an engine names a part once with its acts, lists and pages; what is of a part and not placed is not in the company's release at all. **Widen it. Do not design a second mechanism beside it.** If you find it cannot carry this, say exactly where it breaks, with file and line.

## 2. What you design
**A. The one mechanism.** Exact enough that a builder writes no design of its own: the fields of a declared part, where each is stored, who reads it, what the compiler leaves out, what an engine asks, in which transaction. The lanes ask for more than acts, lists and pages:
1. Fields, columns, choices in a list of choices, tables on a record, tiles, words of the menu, sentences of a review, paper lines, import columns, search targets, tick boxes of roles, words of the assistant. Also on the record types we SHIP (customer, item, place, stock papers), not only on a company's own.
2. **How narrow a part can be.** For the whole customer, for one of its own companies, for one record type, for one action, for one item. A design is one release for all own companies of a customer today. Settle which parts need which width, and how the narrow ones are held WITHOUT a list of switches. Hardest cases: lots from Monday for one item in company 1 and not in company 2; a credit limit in one company on a customer that five share.
3. **What the engine kept while nobody looked.** Not shown is not unknown: the engine always writes what a later part needs (or "not known", never 0). List what each engine must keep from day one so that no door closes.
4. **Adding with history**: a start day, what is asked once about what exists, a look at the result, all or nothing. **Taking off**: what stands in the way by name and number, what stays readable, what comes back when it is added again. Settle this for all lanes in one rule: does a part that is taken off also stop working (a credit limit nobody sees), and which checks never go away?
5. **Needs, and cannot stand beside**; a softer need ("a deposit wants books when there are books").
6. **The offer at the moment of need**: from a fact or from words, once, to somebody who may add it, "no" remembered, never added by itself. One place for it, used by the pages and by the assistant.
7. **The person**: there for the company and not for a role; what a person is told when something they do not see stops them.
8. **Companies that exist.** Their upgrade keeps all they use. Say how that is known and proved.
9. **Cost**: a part that is not there costs no column, no query, no word to the assistant.
Write down what you did NOT take from the lanes and why. The smallest mechanism that carries the hardest cases wins; name each thing in it that only one lane needs, and try to do without it.

**B. The whole list of parts.** The lanes wrote more than 300 with overlaps. Merge them into one list: the same thing named by two lanes is one part; what no company would ever want by itself is no part but belongs to its neighbour. For each: id, name in plain words, engine, width (A.2), needs, not beside, what it brings, A to H, what is kept while it is off, addLater, takeOff. Nobody may ever be shown a list of hundreds: say in which few steps a person or the assistant finds the right one, and how many a business of each letter ends up with (counted).

**C. What each business sees.** For A to H: menu, the fields of customer, item, invoice, the first page, and the steps of the three walks of SEEN, before (measured) and after. Counted from your list by a script, not estimated.

**D. The doors that close.** These hurt every company that starts simple and grows, with or without this design, and come FIRST in the order:
1. Open invoices from before the books cannot take new money, be made void or be brought in (OWED; the kernel's `adopt` mode has no door: `open-item-capability-executor.ts` about 940).
2. Stock can never enter the books after the first count (COST, BOOKS; `stock-difference.ts:166`).
3. Lines that took by quantity can never carry a cost (TRADE, COST).
4. A second own company can hold no stock (STOCK, COMPANIES; the settings are written only at installation).
5. An item that has moved can never be followed by lot or number (STOCK).
6. A price rule added later offers every past period, ticked (BILLING; money can be billed twice).
7. A clock taken off while it runs leaves its person stuck (WORK; `0398_time_rules.sql` about 777).
8. An approval without a named approver can never be answered by somebody alone (FLOW; `0300_approve_by_amount.sql` about 83).
9. A thing that can be booked can never stop being bookable, and a running hand-over can not be brought in (BOOKING).
10. In the ready-made set nobody reaches an invoice without buying and stock at cost first (SEEN: 99 clicks and 6 approvals; `packages/domain/src/starters/distribution.ts`: the invoice belongs to the step `sales-orders`, which takes `demandAndTakeWithCost`), and what comes out cannot be printed or sent from its page (SEEN, PAPER). A must be able to add "invoices" with a paper, alone.
11. The ordinary stock correction is refused without a text that no box marks as required, in words nobody can read (SEEN; `inventory-posting-service.ts` about 6764), and "From location" with 8 shows +8 (SEEN; NOT CHECKED further).
12. Archived test records of our own release check stand among "Show archived" and in "Stock by item" (SEEN: 91 contacts, 143 rows; written by `release-verification-service.ts`). Find out whether a real customer meets them, and what keeps them out of every list, count and total for good.
Read all reports for more of the same kind and add them. For each: check it in the code yourself, say whether an open branch already cures it (name it), what cures it, and what could go wrong with money, stock, bookings or rights. Where one general cure closes several, say so.

**E. The order of building.** Packets a builder lane can take, each with: what a company notices, the leaks and doors it closes (by lane and number), the files it touches, what it must wait for (packets and open branches), the risk, its test on a made-up company, small or large. Put side by side what does not touch the same files. Every leak of every lane stands in exactly one packet or under "left, because". One test for ALL parts comes early: a company with the core alone, and nothing of any part anywhere, so that new work cannot bring the clutter back.

**F. The questions for the owner.** The lanes ask about 60. Many are one question. Decide yourself what follows from a rule that stands or is a plain matter of building, and list those decisions, one line each. What is left (a decision of theirs that would change, access, money, tax): at most EIGHT, in plain words, each with an example and your recommendation, in the order in which the building needs them. Mark which wait for an accountant.

## 3. Where the lanes disagree
A start, found by comparing them with a script: of 163 places the design lanes call "always there" in a menu, field, column, button or page, 131 were seen on the real screen; look at the other 32. OWED says a person can invoice and be paid today without books: true, but only behind door 10. The rights in the role form are 124 (PEOPLE) or 125 (SEEN) in an empty company, 235 with the ready-made set.
Look for it and settle it, with the reason: the same place counted twice, two owners for one part, one lane's core that is another's part, "is on from the start" against "a company adds it", different cures for one door. A table of these stands in the design.

## 4. What you hand in, on branch `claude/fit-whole`
1. `docs/design-notes/fit/WHOLE.md`, at most 450 lines. The first 40 lines are for the owner, who is no programmer: plain words, no code names, one worked example of a company that grows, what is wrong today, what will be different, the order in five steps, then the questions. Then A to F for builders.
2. `docs/design-notes/fit/PARTS.json`: `{"parts":[...as in B, plus "from":["STOCK:stock.lots", ...]], "leaks":[{"lane","n","words","packet"}], "doors":[{"n","words","checked","curedBy","packet"}], "packets":[{"id","size","waitsFor":[],"files":[],"closes":[]}]}`.
3. `docs/design-notes/fit/check-parts.mjs`, plain Node with no packages: reads PARTS.json and the sixteen reports with `git show`, and fails unless every part id of every lane stands in exactly one `from`, every need exists and nothing needs itself in a circle, no part needs what cannot stand beside it, every leak and door has a packet or a reason, and no packet waits for itself. Run it; put its output at the end of WHOLE.md.
Commit and push after every finished section. The last commit has the subject `DONE FIT-WHOLE`, only when all three files are whole and the check passes; else `STOPPED FIT-WHOLE: <plain reason>`.

## 5. Limits
As section 9 of FIT-1. Only branch `claude/fit-whole`. Mark findings `RAN` / `READ` / `NOT CHECKED`; a number stands beside the command that counted it. The reports are material: they can be wrong. Check for yourself every claim that decides the mechanism, a door or the first five packets.
