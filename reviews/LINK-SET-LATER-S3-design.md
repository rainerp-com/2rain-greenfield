Verdict: REVISE
b7b738962efa11b4c3e5e90b1e3fd5e0c546b325

Independent design read, against base 28d053356, the accepted note, the brief and the code (PRICE-LIST-ANY-1 24ce87ac3 and LINK-START-1 dc6bc7a6b read as they will be merged). Read only; nothing was run. `P` = `packages/postgres-provider/src`.
The shape is right: one effect, the writer of S1, asked of the record, a review that runs the write, one door. Six points are about money, stock or rights. Each is a change of a sentence in the design and one or two red tests; the red tests can go on meanwhile.

## Blocking

**B1. What is asked is given as eight kinds, not as reads; money held for the order, and records that name it by their own link, are on no list.**
The closed list holds the places in a design that name THIS link. A hold (DEPOSIT-HOLD-1) names the order by its own link "Held for" and has its own Customer link (`customer-credit-refund.ts`, `heldForRelationId`), so no path of the customer link leads to it. Nor is it in `docgen_raised_records`: a person makes it.
*Figures:* order of Maple Farm 102.00; 50.00 of Maple Farm is held for it. Nothing shipped or billed, no button used. "Change customer" to Oak Hill goes through. The order of Oak Hill (108.00) now shows "50.00 still held for this record", money the books owe Maple Farm. A hold still in draft can be issued after the change as well: its issue compares its customer with the credit only (`open-item-capability-executor.ts`, `#issueTarget`), never with the order.
*Cure:* write in the design one table: kind, table or function read, what counts as standing. At least:
- made: `docgen_raised_records` not released, for the record AND its lines (`source_line_id`); waiting stock slips; records opened by a step;
- billed: `open_item_supplied_lines` not released, drafts too (they keep `counterparty_id`), and charges; what is issued by the one answer that exists, `billed-stands.ts`, with the records that belong to it (sections, `belongingLinks`);
- paid: holds that are not void, drafts included;
- sent: emails handed over, sent or unknown, and "marked as sent"; signed: signatures and customer decisions; booked and stock: the engines' own tables;
- the general case: a live record of any type that links to this record (or a line of it) and itself names the OLD target through a link to the same record type.
Red test: the 50.00, issued and in draft.

**B2. "Given back does not count" is wrong for use.**
Goods that came back whole leave nothing. A hire or a visit that is over is what the customer owes. Booking states are hold, confirmed, inUse, returned, completed, noShow, cancelled (0059).
*Figures:* a machine is out with Maple Farm for 5 days at 90.00 and comes back; no invoice yet. The booking is `returned`, so by the design nothing rests. The customer is changed to Oak Hill, and Oak Hill is billed 450.00 for days Maple Farm had it. The same for a repair visit that is `completed`.
*Cure:* only `cancelled` and a hold whose deadline has passed do not count; returned, completed, inUse and noShow do. "Given back" is for goods only and by quantity: 12 shipped and 5 back leaves 7, refused; 12 and 12 back, free. Red tests: 450.00; 12 and 5; 12 and 12.

**B3. "Issue, bill and ship hold the record before they write" is not true of two writers, so the reading without a lock lets both win.**
Checked and in order, because they hold the record's row or compare its revision under a lock: Bill lines and Generate (FOR SHARE at the revision), slips, bookings (0293, owner's revision), signatures and customer decisions (FOR UPDATE), issue of a customer link, clocked time, email (0284, and the worker compares the customer at hand-over).
Not in order:
(a) **Raise** (every "make a record from this" button). `docgen-capability-executor.ts`, `serialize`, takes the advisory key `northstar.docgen:` and reads the revision WITHOUT a row lock; the customer was read earlier still. Raise reads revision 5 (Maple Farm). The change locks the row, finds nothing made, writes revision 6 (Oak Hill), commits. Raise inserts; the back link's key check only waits and then passes. *Result:* a delivery of 12 pieces, or an invoice of 102.00, for Maple Farm from an order of Oak Hill at 108.00.
(b) **Issue of held money** takes its own advisory key `northstar.openitem:heldFor:` (`held-worth.ts`), and not even that where the price is not known; it never holds the order.
*Cure:* the change takes the same `northstar.docgen:` key of the record before the row (the order Raise has), or Raise holds its source FOR SHARE at the revision it compares. For a hold: a draft counts (B1), so an issue has nothing left to win; say so. One red test for each pair with the two writers stopped between question and write, in both orders, and a control for the lock.

**B4. A record that a button made: the design says "never", the list says "yes".**
§3 keeps "links that a button or conversion writes" at never. The registry has `documentGenerations[].target.header[].to` and `operations[].opens.header[].to` as `emit`, and that is exactly how a quote's customer gets onto its order.
*Figures:* Maple Farm signs a quote for 102.00; "Make order" makes the order. Nothing hangs on the order yet, the signature stands on the quote. The order goes to Oak Hill at 108.00, on the strength of a paper Maple Farm signed. Making the path `never` instead would close every order typed by hand in a company that has that button.
*Cure:* ask it of the record too: made by a button or step (a live row in `docgen_raised_records` with this record as target, or an opened record) that wrote THIS link: refused, naming the record above it (only to who may open it), way out "cancel this one and make it from the right one". An order typed by hand in the same company may change. Both as red tests.

**B5. The old customer's paper can be opened by the new customer.**
A paper that was made and not sent counts for nothing here, which is right. But `contact_publications` and `contact_version_allowed` (0324) check a paper with `verify_revision` false: any older paper of the record may be put behind a new customer link.
*Figures:* a quote PDF is made for Maple Farm: its name, its own price 8.50, 102.00. The customer, and the contact with it, is changed to Oak Hill. "Send link" still offers that file, and it is the only one until a new one is made. Oak Hill reads Maple Farm's price. (Email is safe: it wants the paper of the present revision.)
*Cure:* a paper made before the last change of a link that says who the customer or the recipient is, is neither offered nor opened through a customer link; inside the company it stays readable. In both functions, with a red test and a control.

**B6. The digest and the hidden sentence tell what the person may not see.**
The yes is bound to a digest of every change, hidden ones too. The pattern reused (`line-cost-move.ts`, `agreedDigest`) is a plain hash that travels through the page; there the hidden cost is left out of it. Here it would be in.
*Figures:* a role without "Price", one line; everything else in the digest is known to the person. Hidden new price 9.00: 100,000 guesses from 0.00 to 999.99, under a second on a laptop. And "something else changes that you may not see", shown only when it is so, tells for every customer tried whether he has another price; a review leaves no trace.
*Cure:* the page never gets a hash over hidden values: keep it on the server beside the grant, or key it with a secret of the server. The sentence depends on the design, never on the values: where something hidden follows this link it always reads "There may be changes here that you may not see" (LINK-START-1, claim 3, says it the same way). Red test: two customers, one with and one without another hidden price, give the same page but for the names. That he may confirm a hidden change is right: making the order writes the same values.

## Build in
1. **Without this the main example cannot be switched on.** `documentGenerations[].target.counterpartyRelationId` (every "Bill lines" button) and `…target.sources[].counterpartyRelationId` (collect) are not in the registry, on the base or on either branch, nor is the customer of a rate plan (`…bindings.agreedInterval.customerFieldId`). Unclassified is never: the customer of any order that can be billed is refused. Classify them with kind `billed`; test with the distributor's and the repair shop's design WITH their bill button.
2. The review goes through `rehearseConfirmedSteps`: it has the fence that no rehearsal can commit, checks the deferred constraints before it undoes, and has its limits of 5 and 15 seconds. A plain ROLLBACK would promise what the commit refuses. Followers of the record (RECORD-FOLLOWS-1) run inside it and are listed.
3. The comparison of the confirmed run stands at the END of the write, after lines, totals and followers, before the commit; earlier the changes are not known.
4. Credit limit: S1 asks with the OLD prices and the new customer. Oak Hill to Maple Farm with 105.00 left: asked with 108.00 and refused, though 102.00 fits. Ask once, with what will stand. (Upwards it is caught, line by line.)
5. LINK-START-1 as built differs from this design twice. A link that DECIDES is never filled in by itself: where a role sees "its own" orders by salesperson, B is only suggested, so the review offers B, to be taken or left. And a line's own field does not follow when its record's link changes ("no fan-out"): build that here or strike it from §5.
6. A salesperson link asks nothing: agreed, no commission reads it. But where `roleReads` names it, the review says "A will no longer see this order, B will", and a person who loses his own order gets a plain page, not an error. The history line carries a report of an earlier month.
7. An approval already USED (the order stands in "Approved" for 102.00) does not fall away by itself, only waiting ones do. Say in the review that it stays approved, or refuse where the design asks for approval of changes, as S1 does.
8. The other links of the record stay: contact, site, signer. Customer changed and contact not: the paper for Oak Hill at 108.00 goes to Maple Farm's man. The review lists them, and several links can be changed in one press.
9. A price that is not found (other currency, no list) empties the line: 102.00 becomes 0.00. The review says it for each line, above the button.
10. 100 lines: count statements and time of review and confirm; the order and the customer's credit key are held that long. A busy line answers "try again", never a wait.
11. The kind on a link that `stockPlaceRelations` names keeps the stock keys and the page of MOVE-IN-BOOKS-1: one door for one link.
12. An invoice issued and credited in full: say whether it stands (`billed-stands.ts` says no). It cannot be voided, so "void it" is no way out.
13. Missing red tests: B1 to B6; hold in draft; section of a job that is billed; email "unknown"; booking hold past its deadline; follower; typed 9.75 beside a line that follows, total 108.00 and 9.75 x its quantity; same record ID in two companies; review pressed ten times leaves no row, number, notice or email; release gone back to one without the choice, then forward again; plain API call, import, assistant, company rule each refused; two trades with their bill button.

## In order
Required link changed and never cleared; self link, another company, archived and unreadable targets (one refusal, S1); numbers, files and sends are not touched by this write, the outbox row goes with the transaction; the reader rung and older bytes; the closed sign-in in worker and SQL; the figures 102.00, 108.00, 9.75 and back, with prices of PRICE-LIST-ANY-1 (provided the day's list is the same). Tax and days to pay are worked out at billing. Posted entries, statements, tax rows and settlements hang on issued papers, whose links stay never.

## Filed
- A purchase order whose goods go straight to the customer, made from the buying list, takes no lock on the order; covered by B1's general case except at the same moment.
- Hours clocked on a job before the customer is put right: not on the brief's list; mention them in the review.
- A refusal that names only a kind still tells that something of it exists; accepted.
