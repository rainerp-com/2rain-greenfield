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
