RULE ZERO COMES FIRST: GENERAL BLOCKS ONLY, NEVER A HAND-MADE PAGE. `git show origin/claude/lane-briefs:lane-briefs/RULE-ZERO.md`. It wins over this brief.
YOUR ID: MADE-COST-1
WHAT A THING COSTS WHEN YOU MAKE IT YOURSELF, AND WHEN YOU KEEP IT: hours and overhead go into what is made, and stock becomes own equipment and goes back.
THE OWNER, 28 December 2026: accounting questions follow the published standards, and each company can do it another way. Critical: money and stock.

BASE: branch packet/MADE-COST-1 from origin/packet/BATCH-286 at 3a11c645a. Merge packet/BATCH-286 again when its record says BUILT, later origin/main; never rebase. Migration number provisional (0420); whoever joins you renumbers by the scripts.
READ FIRST: in lane-briefs RULE-ZERO.md, OWNER-RULES-1225.md, CI-RULES-1227.md, "INSTALLS" and "POSTGRES IN THE SANDBOX" of FIELD-MEANING-1.md. In the tree AGENTS.md, docs/architecture/posting-kernel-guarantees.md, ADR-0093, the records of the lanes that built "Put into stock", LABOUR-COST-2, SHOP-RESULT-1A, BOOKS-GAPS-1, the fixed asset register (0191).

THE STANDARDS (settled, IAS 2.10, 2.12, 2.13, 2.16, 2.21; IAS 16.16, 16.19, 16.22, 16.55, 16.68A; ASPE 3031 and 3061 the same in substance; ASC 330-10-30)
- The cost of goods made holds materials, outside work, direct hours and a fair share of production overhead. While it is being made it is an asset, not a cost of sales.
- A machine kept for the own use costs the same, without a profit to oneself; wear starts when it is ready. A unit that a company regularly sells after renting goes back to stock at its book value.

THE EXAMPLES THAT MUST COME OUT
A. Two carts: 653.00 of parts and outside work, 247.00 of own hours. One cart is 450.00, not 326.50. The hours leave the wage account they were booked on and wait on "Being built" (247.00), so no wage counts twice; at the finish stock takes 900.00 and "Being built" is 0.00. An unfinished job at the month's end stands as an asset.
B. The same with overhead at 15.00 an hour over 6 hours a cart: 540.00 each. Without a rate the finish says "No overhead is in this figure".
C. Welding 2 hours at 40.00 and helping 1 hour at 25.00: 105.00. A cost rate may be found by any field of the hour, the closest match wins; with none it is the person's rate as today.
D. One of the carts goes to rent: out of stock at 450.00, into own equipment the same day, no profit, no trip through cost of sales. After 60.00 of wear it goes back into stock at 390.00.
E. Hours corrected, a finish undone, a bill that comes after the finish, 3 of 5 finished: every figure follows, nothing twice, nothing lost to the cent.

WHAT STANDS TODAY (read, not run): "Put into stock" books parts, supplier bills and added costs (0348_bill_price.sql:768-830); hours are left out on purpose (cost-plan.ts:78); cost rates per person from a date live on the job only and are never booked (0220); an engine for work in progress exists and is joined to nothing (packages/domain/src/inventory/costing/wip.ts:119): use it or say why not. An asset is only made from a posted entry on an equipment account (0191_fixed_asset_register.sql:335-362).

BUILD, in this order
1. The finish takes any cost gathered on the record: a chosen set of cost lines, hours among them. A record type may name the account on which its cost waits meanwhile; the company names every account, none is chosen silently.
2. A cost line a company works out itself: so much an hour, a percentage of a figure, or its own code (which only proposes the figure).
3. Cost rates by any field of the hour.
4. One confirmed act "becomes own equipment" and "goes back into stock", on any record that stands for a unit, as an entry of the shared button catalogue, with its opposite.
5. A write-off may go to any cost account the company allows, not only "other expense" (0-tax papers only; the share of tax in it is not yours).
DEFAULT AND CHOICE: a company that makes things and switches stock on in the books is OFFERED the standard way as the recommended one; a company that already runs changes nothing until it chooses, from a day on, and past entries are never touched. Leaving hours out stays possible and is said on the finish.
OUT: sales tax of any kind (tax on self-made goods, tax on a unit taken into own use): the review says nothing about it and the record lists where it would join. Standard cost with a difference account.

RIGHTS: no new role and no wider right. Who may not see what a person costs must not be able to work it out from the finish, a list, a report or an error. If a database function needs a grant, stop at the design and list it with one plain sentence each: the owner says yes first.
WAY OF WORKING: a design of at most 120 lines first (docs/execution/packets/MADE-COST-1.md, Status: DESIGN): the entries of A to E line by line, rounding, locks and their order, undo, a closed month, every refusal in words, the grants. Push it with a first line "DESIGN READY MADE-COST-1" and go on with part 3 while it is read. Then build, red first, with controls only for money, stock, rights and company separation. "CODE FINAL MADE-COST-1" when the gates of what you touched are green.

THE READ OF THE DESIGN: REVISE at 68206342b (28 December, 20:55Z). The full text: `git show origin/claude/review-MADE-COST-1-design` (the review file on that branch). A to E, rounding, closest match, part 5 and rule zero are right. All fourteen points are taken, with the cures the review names. The orchestrator's rulings where it left a choice:
- 1. What still waits may go back at any time, whole or in part, to the accounts it came from; what goods took is named, never booked. Nothing is ever added once nothing is left to finish. The unused model's `close` is the test's judge. Test each of 1a to 1d with its amounts.
- 2. The job's figure leaves out hours that wait or are in goods and names them in hours, without money.
- 3. The press asks a day, offered as the last day of the month before while that month is open. Only what is dated up to it counts.
- 5. A match on a link to a worker, or to a type that stands for people who sign in, names a person: never booked. Decided by the link's target.
- 6 and 12. As the review says; one function answers "own equipment now" and all places ask it, nothing decides for itself.
- 7. Write the reason codes, the claim, the reconcile and the closed asset's row into the design before code. If the register's function has to admit a stock source, exactly this one.
- 8. Functions 3 and 4 ask what the finish of that type asks and the right to see stock cost; 5 and 6 ask that cost right too; 1 may be read by who may set it up or press the finish.
- 9. The credit carries the shop marks of the record, never the job.
- 10. This lane gives the cash basis its answer, because it lands after it: waiting, its undo and a finish out of the waiting account are left out "when paid" and are "Costs moved into stock" "when sold or used". Stock that becomes equipment leaves the goods on that day and stands as "equipment", apart from the profit; the way back is the opposite.
- 11. Nothing posted since: the exact mirror, linked as a return. Otherwise a real change back, and the review says what each piece will then stand at.
- 14. A rate in another currency than the record's cost: those hours are left out and named. Hours of another company: left out and named. "Used for": not asked at the waiting. Changed accounts: what waits goes back to the account it left. A negative money field, and a percentage of a percentage: refused, the second when it is designed. A hand journal on the waiting account: the difference is named on the page. A piece at 0.00 or with movements not booked yet: refused in words.
Go on with part 3 (with point 5) and part 5, which need no yes. Write the design again (at most 150 lines), with every existing function you state again or whose answer widens in the list for the owner, one plain sentence each. Push "DESIGN READY AGAIN MADE-COST-1". The same reader reads only the difference. No code of parts 1, 2 and 4 that books before that, and no grant before the owner's yes.

THE SECOND READ OF THE DESIGN: ACCEPT at 3ccebbb163 (21:00Z). `git show origin/claude/review-MADE-COST-1-design-2`. Take T1 to T7 as that review says, into the design first, each with its test by name; no third read of the design. T2: two presses. If function 6 needs another granted name (T6), stop there and write it at the top of the record.
The owner is being asked for the seven functions now. Until a note FOR THE LANE says the owner said yes: write no grant and no function of the list; parts 3 and 5 go on.

FROM THE READ OF CASH-BASIS-1 (accepted at 7e301c0d0; it lands before you): your finish keeps the reason `stock.finished` and adds a line on "Being built". `when-paid-ways` goes red only on a NEW reason, so it would stay green while 247.00 of wages counts as 494.00 "when paid". Your waiting accounts must count as waiting in its `whole`, like the clearing account, and your cases A to E must join its drawn test. Do this when CASH-BASIS-1 is under you; until then it stands as open in your record.

THE READ OF THE CODE: REVISE at 2b49a8710 (29 December, 01:15Z). Full text: `git show origin/claude/review-MADE-COST-1-code`. T1 to T7, the locks, the rights and the arithmetic are right. Cure, each red first:
- F1 an amount an hour in another currency is refused (`stockFinish.currencies`), never counted as 0.
- F2 what waits may ALWAYS go back: `back` works from `cost_waiting` alone.
- F3 own equipment may change its place: both parts of the cure together; pieces and units agree at both yards after it.
- Take along: 1 (merged item, archived place: words), 2 (two corrections that cancel: say the way out), 4 (withdrawn assets do not stop a merge), 5, 6, 7 ("Hours" can be named by the company), 8 all four kinds of missing tests, two sessions at once among them, 3 one word in the review text, 10 the papers: put the accepted design back beside the record.
- 9: run the twelve new controls with the runner; the 66 older ones run on GitHub after the join.
- Take migration 0420 by the scripts (0402 is batch 286's, 0403 the cash basis').
- "Joining the three lanes" in the review: copy its lists into your record under "The join"; you join after CASH-BASIS-1.
Then push CODE FINAL AGAIN MADE-COST-1; the same reader reads only the difference.


## THE SECOND CODE READ, 29 December: REVISE at a116f0936, one cure, then done (no third read)
The whole read: claude/review-MADE-COST-1-code-2.
B1: put and finish refuse for another currency only when the choice of cost lines IN FORCE ON THE DAY OF THE PRESS has the other currency. Hours that fall under an older choice in the other currency are left out of the cost and NAMED in the review before the yes, with their day and why; they are never dropped in silence.
The test that settles it (PostgreSQL, a made-up type): overhead 15.25 USD from 1 June, a CAD job with 653.17 of parts, 4.50 hours on 10 June; on 15 June the press is refused; the choice is corrected to CAD from that day; 2 more hours: 653.17 + 30.50 = 683.67 goes into stock, the 4.50 hours are named, 0.00 waits; and its undo.
The record says for the owner that `unit_place_rests` and `require_record_archivable` allow slightly more, and what exactly.
Then Status BUILT and push BUILT MADE-COST-1. Merge nothing: it joins after batch 287, AFTER TAX-IN-COST-1 and BILL-FIRST-1; the join table is in the read.
