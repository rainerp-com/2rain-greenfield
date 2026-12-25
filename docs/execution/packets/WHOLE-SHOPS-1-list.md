# WHOLE-SHOPS-1: two whole businesses, step by step

Status: BUILT (amounts written first; then both journeys passed, `whole-shop-rental` and `whole-shop-appliance`)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51684533364

The owner is alone, signed in on the real sign-in, and sets everything up on Customize from a blank company. "Clicks" = works by clicking. "By hand" = works, but the person has to type or remember what the system should do. "Missing" = no way; the words the person reads are quoted.

## 0. How much work the set-up is
Counted at the browser: every click, and every field typed or picked. "Wait" is the time of the test, which types at once; a person adds their own reading and typing to it. Most of the wait is the staff worker, 70 to 150 seconds for each design.

| Rental | Clicks | Entries | Wait |
|---|---|---|---|
| First warehouse | 4 | 3 | |
| Machines and rentals: stages, approval, stock, exchange, contract to sign | 18 | 19 | 1:41 |
| Price rule with its invoice | 19 | 9 | 1:52 |
| Customer receipt | 17 | 4 | 1:49 |
| Repairs | 23 | 9 | 2:26 |
| Supply orders | 21 | 15 | 2:32 |
| Arrivals | 20 | 9 | 3:18 |
| Books, accounts, items, contacts, second place | 43 | 33 | 0:19 |
| **Set-up in all** | **165** | **101** | **about 14 minutes** |
| The business itself: purchase, hire, repair, bills, payment, books | 203 | 85 | 2:48 |

| Appliance repair | Clicks | Entries | Wait |
|---|---|---|---|
| First warehouse | 4 | 3 | |
| Service jobs with parts, time, invoice and payment | 27 | 17 | 2:11 |
| Technicians and visits | 17 | 4 | 1:45 |
| Supply orders | 21 | 15 | 1:53 |
| Arrivals | 20 | 9 | 2:42 |
| Order for a job what it is short of | 17 | 1 | 2:49 |
| Books, accounts, items, contacts, one technician | 50 | 39 | 0:25 |
| **Set-up in all** | **156** | **88** | **about 12 minutes** |
| The business itself: visit, quote, parts, time, bill, payment, books | 135 | 67 | 2:49 |

An owner who goes this fast is stopped once: the sign-in service takes 30 requests from one address in 15 minutes, signing in and linking the owner's contact are six of them, an approval on Decisions four, a customer's access six. Six designs and one customer make 36. The count was read in a run (30 of 30 used); the words, from the code: "Too many requests came from this network address. Wait 5 minutes, then try again." Decisions also asks for "Find pending decisions" each time, although the link "Ready on Decisions" was followed from one change.

## 1. Rental: the amounts, before the first run
Two machines at 12,000.00 and 4 filters at 18.50 are bought: 24,000.00 + 74.00 = 24,074.00. Prices: 100.00 a day, 400.00 a week, 1,000.00 for 28 days.

| Step | Expected |
|---|---|
| Quote, approval, contract signed by the customer | prices 100.00, 400.00, 1,000.00 on the paper (not checked: the test sees only that it is a PDF); nothing in the books |
| Hand-over of machine 1 | 1 at home, 1 out; stock value stays 24,074.00 |
| Out 14 days and 23 hours (15 started days) | 2 x 400.00 + 1 x 100.00 = 900.00, below 1,000.00: nothing is billed yet |
| Out 15 days and 1 hour (16 started days) | 2 x 400.00 + 2 x 100.00 = 1,000.00: the whole 28 days are ready to bill, 1,000.00, while the machine is still out; a person presses |
| Exchange for machine 2 | still 1 at home, 1 out; no new charge, value stays |
| Return on day 33 | 2 at home, 0 out; 28 days 1,000.00 + 5 days min(500.00, 400.00) = 1,400.00 in all |
| Check, repair with 2 filters and clocked time | 2 x 18.50 = 37.00 on the repair; 2 filters left, 37.00 |
| Last invoice | 1,400.00 - 1,000.00 = 400.00 |
| Payment | 1,400.00, on both invoices; nothing owed |
| Books | Inventory 24,037.00, undeposited funds 1,400.00, cost of sales 37.00 = 25,474.00; accrued 24,074.00, revenue 1,400.00 = 25,474.00 |

### What happened
| Step | Result | What the person sees |
|---|---|---|
| Customer, items, books, stock accounts | clicks | the owner's Staff ID and their contact's record ID are copied by hand to link the two |
| Machine in stock with a cost | clicks | "Name" of the machine is also its serial number |
| Day, week and 28-day price | clicks | one rule, three prices, published together |
| Quote and approval, alone | clicks | "Approved by the person who asked; nobody else checked it." Works because the form lets the owner name a role nobody holds |
| Prices on the contract | by hand | the three prices on the paper are typed on the quote; the prices that are charged are published apart. Nothing compares the two |
| Contract signed by the customer | clicks | "Signed v1 by Customer A" |
| Hold, hand over | clicks | "1 EA of Compact loader moves from North depot to Out with customers." |
| 28 days ready to bill as soon as they are cheapest | clicks | not at 14 days 23 hours; at 15 days 1 hour "the 28-day price was reached", 1,000.00 |
| Exchange | clicks | "The hours, the price and this record do not change. Time is billed as one stretch." |
| Return | clicks | |
| Check of the machine | by hand | nothing opens a check. It is a clocked note on the repair, or a record type of the owner's own ("Unit checks", a yes or no for each question: tried, works by clicking), and the owner must remember it |
| A machine in check or repair cannot be hired out | **missing** | while its repair is open, Hold offers the machine and says nothing: "Hold one Machines for this Rentals for the hours you choose." The exchange says "If Loader 2 needs a check or a repair, set that on its own page afterwards", and its own page has no such place |
| Repair with a part and clocked time | clicks | Margin: Parts 37.00 |
| Green again | by hand | a second note, and the repair is closed; the machine's page shows neither the checks nor the repairs |
| Last invoice, payment, books | clicks | 400.00; one payment of 1,400.00 on both invoices; "Balanced" |

**The same circle when we set it up** (not by the owner's clicks): the return opens a check with the questions of the machine's kind, a failed check opens a repair, the machine cannot be booked until its parts are taken, the clocks are stopped and the check is passed. `returned-unit-repair.test.ts`: 1 of 1 on this tree. On the real sign-in no form makes these parts, so an owner cannot have it.

## 2. Appliance repair: the amounts, before the first run
| Step | Expected |
|---|---|
| Visit and diagnosis | charged as one line, 85.00 |
| Quote | visit 85.00, drain pump 95.00, labour 1.5 h 120.00, door seal under warranty 0.00 = 300.00 |
| Parts ordered for the job and received | pump 42.00 + seal 18.00 = 60.00 |
| Parts used | 60.00 on the job; stock 0, value 0.00 |
| Time | clocked on the job; no money in the books |
| Invoice | 300.00, with the warranty line shown at 0.00 |
| Payment | 300.00; nothing owed |
| Books | undeposited funds 300.00, cost of sales 60.00 = 360.00; accrued 60.00, revenue 300.00 = 360.00; inventory 0.00 |

### What happened
| Step | Result | What the person sees |
|---|---|---|
| Visit booked, gone, back | clicks | the words are those of goods: "Hand over Technicians", "Return Technicians". Afterwards the visit looks as before and offers "Hold Technicians" again |
| The visit belongs to the job | **missing** | the form links a booked record to a customer only; the job never names its visit |
| Diagnosis | by hand | a job has no field for it, and the job's page has no "Customize". It is written as the note of the clocked time |
| Quote line by line | clicks | the total of the quote, 300.00, is shown nowhere before the invoice |
| Quote as a paper, signed | **missing** | "Document to sign" is offered only for a record with a booked period |
| The customer's yes | clicks | "Open". With "Opening a record needs an approval" ticked an owner alone is stopped: "Another authorized person must decide this request." "Approval of a move" then refuses "The person who asks may also decide" ("This action already needs an approval; take it off first to change it.") and refuses to take it off ("Service jobs says what its lines may take or hold before the approval. Keep the approval, or first take those answers off under “How Service jobs holds stock”."). The way out that works: name the role "Admin", which nobody holds |
| Parts ordered for the job | clicks | "Order for this" fills in both lines; what arrives is "here and held for this record" |
| Parts used | clicks | 60.00 on the job |
| Time | clicks | the time clocked has no price; the 1.5 hours on the invoice are a typed line |
| Warranty line at 0.00 | by hand | "Door seal, under warranty on Washer of Customer A is 0.00 and was not billed." The owner types the line on the draft; it is issued at 0.00 |
| Invoice, payment, books | clicks | 300.00; "Balanced" |
| A quote nobody accepted | trap | unless "Billed in these stages" is ticked, "Bill lines" is offered on a Draft job and drafts 300.00 |
