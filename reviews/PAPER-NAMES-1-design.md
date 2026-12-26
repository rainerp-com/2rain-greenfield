Verdict: REVISE
714973f113d55337251d9116d458c06c356c14ea

Design read of PAPER-NAMES-1 on base 8ad8ed8eb, with the work in progress d6ebf48eeadd0650fd44786f13f0145e609a8c27 as far as it shows what the design means. Read by `git show`, `git grep`, `git diff` and `git log` only; nothing was run. The direction is right: one optional `via` on the existing block, read by the person's own list rights, a hundred records in one read, the question before the paper, the kept list of whose fields stand on it. The rights of the maker, the opener, a names-only reader and an own-records reader follow the page. Three points must stand in the record before "code final". All three are small.

## Blocking

**B1. The application's own slip, order and invoice still cannot print a name, and the form now offers a record number in its place.** The design follows `relations` only. The shipped types name the customer and the item by a stored ID in a text field: `shipment_line_item_id`, `sales_order_line_item_id`, `sales_order_customer_party_id`, `customer_invoice_customer_party_id`. The lists and pages turn these into names through `reference` on the column (`query.item_get`, `item_name`; `party_list`, `party_name`). This is the brief's "a slip's lines hold no words at all".
- Scenario: shipment of 3 out of an order for 6. The owner opens the template form for Shipment. "Item · Name" is not among the choices. What is offered through the order line is its text field "Item id" (`linkedFieldRefusal` admits every text field). Chosen, the slip that goes with the goods prints 36 characters of a record number where "Filter 10 inch" should stand. The same for "Default salesperson" of a customer and "Preferred supplier" of an item.
- Cure, two parts. (a) Never offer or compile, through `via`, a text field that the design declares as such a `reference` (form, drafter and compiler alike). (b) Choose and write at the top of the record: either a link may also be a stored ID with a declared `reference`, read by the list of the same type, so the shipped slip prints 3, F-10 and Maple Farm; or the shipped types stay without names, the form says so on them, and the distributor's example is shown on a slip type built from blocks whose line has a real link to the item. The owner's rule that orders and invoices become blocks allows the second. It may not stay unsaid.
- Red tests: the shipped shipment (the name, or the sentence); no choice of any shipped type prints an ID.

**B2. An issued bill printed again follows today's first link.** Point 6 promises the linked fields "as they stood at Issue". The code reads the second link through the history (`linkBefore`), the first one from the record of today (`nearOf`).
- Scenario: an invoice type of the company has a link "Site" that nothing posts by, and a button that sets it. Issued on 1 June for "Hill Road 12". On 10 June somebody sets the site to "Mill Lane 3": `refuseFrozenValueWrite` does not look at a link that is set, and a value nothing posts stays editable. Printed again, the old invoice says "Mill Lane 3". The approver's text says it prints what stood there when it was issued.
- Cure: read the first link through the same history, for the header and for lines. Red test with both links changed after Issue. If the rows of the bill itself are meant to follow today, the record and the approver's text must say so; then the promise is smaller than the brief.

**B3. One door of signed papers does not ask about the new records.** `north_star_internal.document_sources_held` (0301) answers whether a person may read every record type a paper was made from. `signature_record_lines` and `signature_staff_bundle` ask it. It walks `queries` only. The design's list of changed functions leaves it out.
- Scenario: a repair shop marks its type "Client" by name, so office staff with a full role cannot read it. A signed work order prints "Client · Name" and the site. Such a person opens the work order: the download and the bundle are refused by `mayOpen`, but the Signatures section names the paper, the signer ("Anna Maple") and the time. For a paper with a `linkedTable` of that type the same section stays silent, which is the rule 0301 made.
- Cure: state the function again from its text in 0301 with `linkedNames` added, by the design the paper was made with. A shared type is asked as `document_names_allowed` asks it, or a person who may see the names loses the section. A control for it (signing, permissions). Red test: this person, the lines empty, and full again when the right is given; the bundle by SQL alone.

## The nine questions, where the design holds
1. Doors that make a paper: the button and the email (`generate`), and the preview. No workflow, rule, assistant tool or list of papers makes one; the staff worker sends stored bytes. All read with the maker's view, and the email takes only a whole paper. A kept paper opens only for who may be told every record and field on it.
2. The middle record is asked first; names only, own records, a tick and withheld fields go through the gateway. Decimals and money are refused in the compiler, so costs, prices and credit limits stay out.
3. The bytes and their digest hold the names; a link or a signature is bound to them; `linkedNames` is never compared. Issued bills: B2. Slips, orders, work orders and contracts print today's words, said in point 6.
4. A place closed by the type is named whether or not a record is there.
5. The slip's own quantity is printed; the 6 of the order is a decimal of a linked record and cannot be chosen.
7. Old templates have no `via` and take the old path; the reader rung is new. A design that removes a printed list or field is refused by the compiler while the template is active.
8. `via` is closed in the worker and in 0346.

## Build in (no new round for these)
- **200 lines.** A slip's own table stops at 100 rows (`DOCUMENT_TEMPLATE_MAX_ROWS`, 0324, `LIMIT 101`), so the brief's 200 lines cannot be shown there. Either raise it in every one of those places, or refuse 101 lines in words with the count, and prove the reads on 200 lines under linked records. Count the reads in the test.
- **A name the PDF font cannot write** ("Łukasz", Greek, Arabic, an emoji) now stops the whole paper with "This template contains text the PDF font cannot render". Name the place and the character, as the template form does, and say it to a person only for a field they may read. Never drop or replace a letter. The same for a text over 1,024 characters or a row higher than a page.
- **A maker who sees a shared customer or item by a tick only.** The service lets them, but 0346 asks `document_granted` for the read right, which a tick is not, so the paper ends in "unavailable". The comment in 0346 says the opposite. Ask for the mark too, or treat the place as not readable and name it. Papers of such roles are closed today for another reason (the company's name), so nothing is lost meanwhile.
- **A number was drawn at Issue but no change document is found:** refuse in words; do not print today's name in silence.
- **A choice that no longer exists** prints its raw ID (`?? String(value)`). Print words, as the history page does.
- **The same field as its own and through a link** (a client and its parent client): `linkedLabelOf` gives up and the approver of the customer link reads "Name" once. Name both.
- **A later design closes old papers.** 0346 asks today's design for the list, its settings and the field. When the type "Site" is taken away or the design goes back, a signed work order that prints it opens for nobody and the open customer link dies. The blocks before do the same, so it may stay, but the opener must read a sentence (`access` throws "unavailable" today) and the record must say it.
- **More than eight second links behind one record** pass the limit of `relationLabels`; ask in groups, as the header does with four.
- **Tests still missing from the list:** the middle record not readable and the last one readable; own records only, for the maker and for the opener; a customer shared by two companies with a site of the other company (empty, nothing told); archived and merged customer on a slip and on an issued bill; a withheld field; the right taken away between the question and the second press; a customer's link open while the customer is renamed (same digest, still signable); email refused for a paper with an empty place; renamed twice after Issue; an address and a date with time as issued; both trades in a browser.

## Filed
- `stored_order` is given when a change is written, not when it is committed. A rename that is written before an Issue and committed after it counts as earlier.
- Whole numbers, texts and yes/no of a linked record are allowed, so "On credit hold" or a rate kept as a whole number can be chosen; the approver reads the label.
- A renamed choice or field label prints with today's label on an old bill.
- Changes a header save makes to its lines are kept on the header as `line.<id>.<field>`; those are worked-out amounts, which cannot be printed here.
- The new sentence in the drafter's guidance stands in the middle of the older one.
- The assistant's prompt grows for every company, also without the block; say by how much.
