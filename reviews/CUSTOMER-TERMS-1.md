Verdict: REVISE
69326ce4f3663521db789281d1b694f9f96b239f

Design read against the code at f55ba1a51, by reading only; nothing was run. The core of the design is right: the missing link is real, the moment (Issue, in its own transaction, the date bound by the yes) is right, and the order of asking is clear. Three points would give a person a wrong date, a wrong sentence or a wrong bill. All three are small in the design.

## Blocking

**1. The order's days do not reach the two bills that hold several orders.** "Left out: an order found through a third record" (design line 33) removes the main case.
- Collect never bills an order. It bills rows below one: time, parts used, deliveries (`document-generation-schema.ts:99-130`), and the claim names only that row (`docgen-collect.ts:1198-1236`). Bill in shares claims the section, not the job (`docgen-bill.ts:2263`, `:2302`).
- Example: company 30, Mills 14, order 77 of Mills 45 days. Two deliveries of order 77, 400.00 and 600.00, are collected on a bill of 3 June. The design asks the delivery (nothing), then Mills: due 17 June. It must be 18 July. The same for a job of 45 days billed by its sections.
- With orders 77 (45 days) and 78 (no days) on one draft, both deliveries answer "14", so nothing is split and nothing is refused. Point 3 of the brief then never happens on the doors it was written for.
- Smallest repair: beside each record type that is billed, the owner may also name the link to the record it belongs to, one step up. Asked in this order: the billed record, the record above it, the customer, the company. The link is chosen in Customize, never guessed. Use the same answer in Collect, in shares and at Issue. Generate already claims both the row and its parent (`billing-generate.ts:2690-2705`); the same order fits there.

**2. A list of steps would tell the person and the approver "No due date."** The design counts the list step and the approval as covered because Issue is one executor. But both read the dates from the draft just before Issue (`semantic-operation-gateway.ts:4661`, `issued-invoice.ts:58`), and the draft's due date is still empty then (`step-actions.ts:276`).
- Example: "Finish" on a job bills 1,000.00 to Mills and issues it, dated 3 June. The page would say "Due 17 June" from the review and, in the same paragraph, "No due date." The approver reads the same. The warning "It is already overdue" (`step-actions.ts:283`) is lost too: dated 3 June, pressed on 20 June.
- It also breaks the words after a change: the due date's own part of the yes stays "none" (`step-actions.ts:308`), so "What changed" could not name the due date.
- Smallest repair: the list takes the due date from the review of Issue where that review worked one out. Everything else there stays.

**3. The extra drafts of Collect lose what the person typed on the first one.** Only period, name and date are copied (design line 27). Until now a person made that draft, so it may hold more, and Collect does not check the header's required fields (`document-generation.ts:2644` checks lines only; Bill does check, `:1664-1691`).
- Tax: the draft of 3 June has a tax point of 31 May typed on it. The rate is 5% to 31 May and 7% from 1 June. The 45-day delivery of 1,000.00 goes onto a new draft without that tax point and is taxed 70.00 instead of 50.00 (`0081_document_tax.sql`: the declared date, else the document date).
- Required field: the invoice needs a "Site" link. The new draft is a plain insert without it (`open-item-capability-executor.ts:5203`), so the database refuses it and the whole press falls, also for the records that agree.
- Smallest repair: copy every value and link a person may fill in on the first draft, except its due date; never the number, the figures or the stage.

## To mind while building
- **Pressing Collect again.** A 45-day delivery that is added later must join the 45-day draft of the same customer, currency and period, not start a third one. The customer key Collect already holds makes that safe.
- **Lines that stay.** Collect sees a line as moved only when its own record moved. After Mills goes from 14 to 60, a draft with one row on "Mills" and one row of its own 14 is refused at Issue, and pressing Collect must be able to part them. Ask the days of the staying lines too.
- **Rights.** A person who may issue but may not see the customer's days: never refuse for that, and say the date, which is the bill's own. Say who said it only with the right to that field and record; else "by the days that were agreed". When orders differ, name an order only to somebody who may read it. If the due date itself is hidden from them, "not shown to you", as the list says today.
- **A type without a due date.** The forms that make an invoice name none. Use what opening bills do: choose a date, or make "Due date" (`apply/opening-bills.ts:141-186`), and say that bills issued before keep an empty one.
- **Released lines.** `open_item_supplied_of` also returns released and withdrawn claims. Only those of live lines on this draft may be asked, or an order taken off the bill still decides.
- **The ready-made customer** has a choice list "Payment terms", set to Net 30 by default (`party/workspace.ts:360-369`). Where a bill is made out to that type, the page must say it is not read, or a person fills in the wrong one of two. The record's "Look first" should name it.
- **Two companies in one application.** One answer for both is a fair limit, but Customize must say it: "for every company here". Company A 30 and B 14 can only be said on each customer.
- **What is recorded.** The due date belongs in the list of changes Issue writes, beside the number and the total.
- **A blank document date** on a type that does not post: refuse in words; never take today.
- **Tests that pay for themselves:** two deliveries of two orders through Collect; three sections of one job; the list of steps with its approver; a tax point on the first draft; an application without the part, same bytes.

## Checked and in order
- Look first is true: a drafted bill is a plain insert that fills no starting value and works out no date, and Issue writes number, figures and stage only. Nothing is built twice.
- Doors: Issue, issue with a credit, list, approval and assistant share one executor. Generate, repeating and 28-day bills, rent in advance, Bill, Bill time and supplier bills from an order or its arrivals all name the order. After a void the lines are billed again and ask anew, from the new date. A draft typed by hand asks its own links and the customer. Opening bills keep their typed date.
- Readers: what is owed, the ageing, statements, the payment run and reminders read the bill's stored date. An empty one stays "no date" there and gets no reminder. The cash flow statement is made from the books and reads no due date, so nothing is missing there.
- Dates by hand: 3 June + 30 = 3 July; + 14 = 17 June; + 45 = 18 July; end of the next month from 3 June is 31 July, from 31 January 28 or 29 February; 0 days is the same day. The bill issued before 10 June stays 17 June, since an issued bill cannot be edited.
- Generic, closed in the real sign-in, no migration needed for the extra argument, nothing sent or posted without a yes.

## Filed
- "The ones it links to" in Customize can be read as the bill's links or the order's links; say "the ones the bill links to".
- The record says all pages read the date from the bill; the cash flow statement does not use one.
