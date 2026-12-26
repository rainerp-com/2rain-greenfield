Verdict: ACCEPT
cce70b7be681eba77bb3783c9b16ecd5e164fe0f

Independent reread of this piece's own difference since 1a813d5fe (71a3af96e and what its merges resolved by hand), against the rulings of 58967f6c3 and the notes of d21a3b24f. Code reading only: nothing was run, no case below was reproduced, and the record's gates still say GATES. `P` = `packages/postgres-provider/src`.
C1, C3, C4 and the build-ins are cured. C2 is cured where goods go out; what comes back is counted the wrong way round. That errs to the safe side (a refusal too many, no wrong bill), so it does not block, but it is **owed before BUILT**, both halves together. No further read is needed if it is done as written here.

## Owed before BUILT: what came back (C2)
1. **The sign.** A row of a document that gives back is stored NEGATIVE (0149: "Originals: consume > 0, reduce < 0"; `progress_allocations_sign`). `countedFor` (`link-rests.ts`) subtracts it: 12 - (-12) = 24. So 12 received and 12 sent back to supplier A never lets the order go to supplier B, and "take that one back first" is refused as well while the return stands. The ruled figure "12 and 12 nothing" does not hold. `link-later-counted.test.ts` is green because it feeds a positive 12 for the return, a row the table refuses.
2. **The doubles.** In 0348 the arm `UNION ALL SELECT 'counted'` is followed by two plain `UNION`s, and those remove equal rows from everything before them. Two lines of one delivery that count the same order line with 6 each come out as ONE row of 6. Harmless today, only because of 1. **With the sign put right alone it becomes wrong money:** 6 + 6 delivered to Maple Farm, 6 back: 6 - 6 = 0, nothing stands, the order goes to Oak Hill, and the 6 pieces Maple Farm still has, 51.00 at 8.50, are billed to him.

*Cure, in one commit:* in 0348 `sum(c.quantity)::text ... GROUP BY c.link_id, c.source_line_id, c.target_header_id`; in `countedFor` `one.left += units` for every row, and only a link that does not reduce puts its document into `on`.
*Test:* the unit rows with the sign the table has; on PostgreSQL, with a document that really gives back (`cap: { kind: 'reduce' }`, as "goods back to the supplier" makes it): 12 and 5 stands, 12 and 12 free, 6 + 6 on one delivery with 6 back stands.

## The four points
- **C1 cured.** What the record counts for is read before the first write, and asked once at the end if the customer differs or the amount rises, whichever link was changed. 102.00 to 108.00 with 105.00 allowed is refused, to 96.00 is not. It stands outside the tries that let an old price stay, so a refusal undoes everything. Lines cannot have such a link, so no amount goes around it.
- **C2** as above. Movements that name the record as what they are for are read too.
- **C3 cured.** A link to a type that is billed, priced for, sent to or ordered from asks everything; what it is copied into or starts is walked to the end; the exchange's record counts as an opened one, its three own links are `never`. The quote signed for 102.00 stays with Maple Farm.
- **C4 cured.** `linesFollowing` takes the lines of the link and of every link that followed, each line once; the review shows 102.00 and 108.00 by the same run.
- **Build-ins.** Hand-typed invoices make a type billed (450.00 stands). A "submit files" link ends with the change and is counted; `contact_live_grant` asks it at each use.
- **The four silent rules** of d21a3b24f hold in the code: lines without a rule of the order's own; `linkedAt` reads `startedLinks` first; the stop after a refusal, "Since then" and the entry; two equal prices refuse.
- **Rights cure of LINK-START-1:** merged whole. The review shows only fields that the person's own read answers with.

## What the join into batch 278 on top of 277 must watch
Wrong without a conflict, and perhaps without a red test:
1. **`contact_version_allowed` (rights).** 277's 0349 (PAPER-NAMES-1) states it again and checks `linkedNames` against what the customer link may disclose. This piece's migration states it from 0324's text. Renumbered behind 0349 as it is, it takes that check away: a customer's link opens a paper that prints a linked record's field nobody disclosed. Write it from 0349's text plus the one line `NOT platform.contact_paper_ended(v)`. Do the same for any function that LOST-SAYS-1 or another piece states later. Test both at once: an undisclosed linked name refuses, a paper of the old customer refuses.
2. **Do not let 277's text replace `linesFollowing`,** as the record says. 277's loop knows only prices by party. It drops line fields that start from a link of the order (the gate note), would write a line twice that two links price, and has no guard that such a record is a line at all. Keep this piece's `linesPricedBy`, `linesFollowing`, `above` and the `through` test in `startFromPlaces`, and let the joined save of 277 call them with all links that changed. Correct that sentence of the record.
3. **A quote that prints its customer's name closes "Change customer".** PAPER-NAMES-1 brings the paths `documentTemplateRevisions[].layout[].via[].relationId` and `...columns[].via[].relationId` (also under `lines`). No list rules on them, so the link is "unclassified": the choice is not offered, and where it is on already such a paper is refused. Rule on them in `LATER_RULES`: `confirm`, with `sent` and `signed`. Test: the shop's order with such a paper, then the 102.00 to 108.00.
4. **The reader number.** `LINK_LATER_OPERATION_READER` is 256 in a file 277 does not have; there 256 is BILL-PRICE-1 and 259 the last. It must be above all of them, or an older server takes a design with such links and asks nothing.
5. **The limit after a joined save.** The before-figure is read in `prepareLinkSet` and the limit asked at the end of the write. Whatever 277 or 278 adds to one save must stand between the two, and `following` must never be on for a save that has no question at its end.
6. **Order of locks.** Raise holds its source FOR SHARE, the issue of held money holds the record first. LOST-SAYS-1 changes `lockStepKeys` (booked units before the company). Look at the three together, with the two-session tests of both pieces.

Will be red, so only do it: the migration's number, and with it the paths in five controls; the schema picture (at this head it still shows `contact_change_stops` with four arguments and `link_rests` without `amount`); the shards.

## Filed
- By ruling C3 a salesperson, driver or worker kept in the same list as customers asks everything and ends open papers too: Ann cannot be put right to Bob once the order is billed. People in a list of their own are not touched. Say it in Customize when somebody asks.
- A supplier's bill typed with a link to a job makes that job "billed" for used bookings: a refusal too many.
- As before: the mark's secret is one process's; a draft of held money saved in the same moment; records an automation makes; links to outside systems and message threads.

---

# Code review of 1a813d5fe (kept)

Verdict: REVISE
1a813d5feae89b1578c3f7c474c8587c3e9a2696

Independent code review of this piece's own changes (its commits after 28d053356 and what its three merges resolved by hand). Read only, nothing was run; the cases below come from the code, none was reproduced. `P` = `packages/postgres-provider/src`.
B2 (bookings), B3, B4 (buttons and steps), B5 and B6 are answered as ruled. Four points remain, all of one kind: something goes by the link, and the code looks only where the design names the link itself.

## Blocking

**C1. A changed link that is not the customer's gets past the credit limit.**
`prepareLinkSet` sets `following` for every link that changes later, so `prepareMutationOnClient` asks no limit while prices follow. At the end `requireLinkedWithinLimit` (`credit-limit-kept.ts`) asks only when the changed link IS the customer of the limit (`work.customerRelationId === linked.relationId`). Before this piece each of those writes was asked.
*Figures:* Maple Farm may owe 105.00. An agreed job of 12 hours has a link "Rate" that may be changed later; its price starts from it: 8.50, 102.00. "Change rate" to the one of 9.00: 108.00 stands, nobody asked. The same edit typed by hand is refused. So does a suggested link that goes along as the second one of the press and moves prices.
*Cure:* read what the record counts for before the first write; at the end ask the limit when the customer is another one OR it counts for more (`raises`), whichever link it was. Still once.
*Test:* that job, 102.00 to 108.00 refused, 102.00 to 96.00 allowed; a control for it.

**C2. Goods that were delivered or received by a document that counts lines are not seen.**
"What stands" has no read of `platform.progress_allocations`; `press_touched` (0340) has. Such a delivery is typed by hand, so it is not in `docgen_raised_records`; the stock movement stands under the delivery, not the order; and `namedByOthers` skips it when it has no customer of its own (`!certain && !names.length`). The repository's own example is that: `count.delivered` in `part-pairs-parts.ts`, "Deliveries" with a link to the order and none to a customer. Receipts of a purchase order are the same.
*Figures:* 12 pieces of Maple Farm's order are delivered and counted, 12 of 12, not billed. The customer goes to Oak Hill, and Oak Hill is billed 108.00 for goods Maple Farm has. Or: 12 pieces at 5.00 received from supplier A; the order goes to supplier B, who is owed 60.00.
*Cure:* in `link_rests`: a live row (`compensates IS NULL` and none that compensates it) with one of these records as `source_line_id` or `source_parent_id` counts as stock, named by `target_header_id`; way out: take that delivery back. What a `reduce` link gave back counts against it by quantity, as for slips (12 and 5 leaves 7). The apply already holds the order's row, so no new lock is needed. Also `cost_object_record_id` of a movement, where a receipt names the order that way.
*Test:* `count.delivered` stands, taken back it does not; 12 and 5 back; a receipt of a purchase order.

**C3. The kinds that are asked come from the direct uses of the link only.**
The packet says "A link to a customer asks all". `laterLinkOf` gives ALL only to a link that a bill button, a collect, a rate plan, a price or the buying list names. Not asked:
(a) *A signed quote.* Prices typed by hand; "Make order" copies Customer. Its Customer has one use with kinds, `documentGenerations[].target.header[].from`: `made`, `billed`. `signed` hangs on the contact's link. *Figures:* Maple Farm signs 102.00; Customer goes to Oak Hill, nothing is refused, and the order is made for Oak Hill at 102.00 on Maple Farm's signature. Nor is `paper.ended` written, for `sent` is not asked: Maple Farm's paper stays on offer.
(b) *A record a step opened.* `operations[].opens.header[].from` has no kinds, the same thing done by a button has. A step "Send out" opens a delivery for Maple Farm that is billed from there: the order goes to Oak Hill, the 102.00 to Maple Farm.
(c) *The record of an exchange* (batch 276). `operations[].booking.asks.record.header[].to` and `.from` have no kinds, and `madeFrom` and `opened` read `op.opens` alone. The exchange slip of Maple Farm's hire goes to Oak Hill, and the 150.00 of damage billed from it with it. This is B4 for a maker that came later.
*Cure:* a link to the type of record that this design bills, prices for, sends to or orders from asks ALL, whatever uses it has itself; a link that is copied into, or starts, another one also asks what that one asks (`copiedInto` in `link-start.ts` walks it already). Give the exchange's paths the kinds of `opens`, and read `asks.record` (its owner link and header) in `madeFrom` and in `opened`.
*Test:* the three cases, and a unit test that goes through every path of the registry that names a customer.

**C4. Prices of lines do not follow a link that follows.**
`refillAfterLinkSet` takes the lines by `linesPricedBy(request, relinked)`: only the link the person changed. A link that starts from it (LINK-START-1) is changed in the same write (`startedLinks`), but the lines priced by THAT one, or with a field that starts through it, are not looked at. Such a link is allowed to follow by itself: `LINK_ONLY_A_NAME` takes every `resolvedValues[]` use for harmless, "whose price it is" too.
*Figures:* an order has Customer and "Prices as" (the chain he belongs to), which starts from the customer; lines are priced for "Prices as". Maple Farm to Oak Hill: "Prices as" goes along, the 12 pieces stay at 8.50, 102.00. A new order of the same is 108.00. The review shows the other chain and says nothing of the price.
*Cure:* after the record's own values, take the lines for every link that changed, `relinked` and `startedLinks`, once per line, and ask the limit and the kinds (C3) of them as well. Or count "whose price it is" as more than a name in LINK-START-1, so that such a link is only suggested and goes by its own press; that is the smaller cure.
*Test:* that order to 108.00 and back to 102.00, with a typed 9.75 that stays.

## Build in
1. **Free use.** `billsRecordsOf` knows buttons, collects and rate plans. A company that types its invoices by hand on a type with a link to the hire bills it too, and `namedByOthers` already counts such an invoice. 5 x 90.00 = 450.00 not billed is called free there. Count a type of bill with a link to these records as "bills them".
2. **A link to submit files stays open.** It shows no paper, so neither `contact_version_allowed` nor the count sees it. Until it runs out (at most a day) Maple Farm's man can put files on what is now Oak Hill's order. By ruling B5 it stops too, and is counted.
3. The exchange's `ownerRelationId`, `backRelationId` and `outRelationId` are `emit`; the same links of an opened record are `never`. With "May be changed later" a slip can be put on another hire. Make them `never` here.
4. Merge the coming head of LINK-START-1 (stored words with a cost, your note 898b4c5e5) and look at the review's rows for the same.

## In order
- **Reads.** 50.00 held, draft and issued; given back is free. 12 and 5 leaves 7 (slips). 5 x 90.00 not billed, where a button or plan bills. Bills in draft, issued, void. Emails that may have gone. A hold past its deadline.
- **Locks.** Raise takes its source FOR SHARE and compares the revision there; the issue of held money takes its record before the hold and the customer. Both agree with ADR-0094's order.
- **The mark.** HMAC with a server secret over person, time and a digest that holds record, link, target and revision; compared in constant time, one hour. No guess and no comparison of two looks is possible, and it fits no other person, record or link. The sentence about what may not be seen goes by design and rights.
- **Old papers.** Where `sent` is asked, neither offered nor opened, also after going back to the first one.
- **The look.** Refused outside a rehearsal, and no rehearsal commits; the comparison stands after everything, before the commit.
- **Doors.** The yes lives only around the page's own call; assistant, import, automation, company rule and a plain call find none.
- Required links, self, another company, archived; reader rung; older designs' bytes.

## Tests owed
C1 to C4 as named, with controls (all four are money or stock); a paper that ends by a change of the CUSTOMER, not the contact; posted, stock kept for a line and something held, each stands and is taken back; the repair shop's design with its bill button through one whole change.

## Filed
- The secret is one process's: with two servers behind one address, half of the yeses would say "look again". Safe, but it needs a shared secret by then.
- A draft of held money, or another record naming the same customer, that is saved at the very moment of the change is not found; its issue does not compare the two customers either.
- An automation that makes a record leaves no trace that `madeFrom` reads.
- Links to an outside system and message threads of the record are not told on the review.

---

# Design verdict of b7b738962 (kept)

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
