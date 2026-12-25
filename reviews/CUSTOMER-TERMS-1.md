Verdict: ACCEPT
0013535c81d535201f8f657e3ebd165f6fd84b2a

Short reread of the difference from eb6779b6b, by reading only; nothing was run. The one blocking cause is gone and nothing new was found that is a product defect.

## The one cause, closed at its root
Issue, Collect and the shared draft now ask by live line (`due-terms.ts`, `dueAnswers` and `billedOn`): the first of the line's records that is ticked and says something, else the one above it, else the bill's own link, else the customer, else the company. No record type is filtered out any more.
- **(a)** Nothing ticked, company 30, Mills 14, sections of 2,400.00, 1,500.00 and 700.00: the draft says 14 and each new section says 14, so one draft of 4,600.00, due 17 June from 3 June.
- **(b)** 400.00 for order 77 (45 days) beside 600.00 of time that is not ticked: 18 July and 17 June, so Issue refuses and names both dates; Collect parts them.
- **(c)** The draft that holds only time now says 14 days, so later hours join it from either draft; no third one.
- The refusal that was not right is gone too: a line that names a row and its order gives one answer, the nearest.

**A line typed by hand** bills no record and is still passed over, as the last review asked for; the message to the lane says it should answer like the customer. As it is, freight of 50.00 typed on a bill of order 77 is due with that bill on 18 July. The other way every such bill would be refused. A bill of typed lines only asks its link, the customer, the company. I see no defect in this.

## The smaller points taken along
- A date typed on a job's draft holds for the sections that join it.
- Steps in one press look for the shared draft by the same question as the button, in one function.
- "What changed" names the due date alone: the words about the date left the total. Who said it is no longer told to an approver, and a change of only who said it no longer stops a list.
- Collect joins only a draft with the same tax point; a new one copies it, so it is found again.
- A typed due date is not written again at Issue, so the history shows no change that was none.
- What is wrong on another section's draft no longer stops this one.

## Nothing new broken
- **Two at once:** the keys are the same and are taken in the same order. Issue still works the date out again under the bill's lock and compares it with the one that was read. In a list the date is bound in what was told and in what is stored.
- **Rights:** a hidden due date stays hidden on the page, in a list and in a refusal. Less is told than before, nothing more.
- **Without the choice:** the shared draft is found as before and returned before any question; the review has the same text.
- The controls that moved still name what they protect. The text of `sob-mixed-draft-joined` stands once.

## Filed
- A link typed on a job's draft to a record with other days: the next section gets a draft of its own. No wrong date.
- The list for the join below still holds. With SEVERAL-UNITS-1: two units of a 45-day order, one draft, 720.00, due 18 July.

---

# The code review of round 1 (eb6779b6b), kept

Round 1 verdict: REVISE
eb6779b6becd47f91754868efd925eccbd52fb1a

Code review of the lane's own diff, f55ba1a51 to eb6779b6b, by reading only; nothing was run. The three points of the design read are built, and Issue itself is sound. One cause has to go before this can be accepted: a draft is asked only about the record types the owner ticked, and is silent about every other line on it.

## Blocking

**1. Lines of a type that is not ticked are left out of the question** (`packages/postgres-provider/src/due-terms.ts`: `billedOn`, line 289 returns nothing when no type is ticked, line 306 keeps the ticked types only; `draftAnswer`, line 427 then answers "nothing is billed on it"). Three things follow, all without a word or with an untrue one.

- **(a) A job in sections falls apart into a bill for each section, in the simplest set-up.** The owner says only "30 days" and ticks no record. Mills has 14. Job with sections of 2,400.00, 1,500.00 and 700.00. The first press makes a draft. At the second, the new section answers "14 days" and the draft that is there answers nothing, so they count as different (`docgen-bill.ts:2122`). Result: three drafts instead of one of 4,600.00, each with the sentence "what belongs together with it is due on another day", which is not true: all three are due 17 June. This undoes "one draft for the sections of one job" for whoever adds the part. The same happens when another record is ticked but not the section or its job. The lane's test ticks both, so it does not see this.
- **(b) A due date is taken from one line for the whole bill.** Ticked: the order a delivery belongs to. Not ticked: clocked time. A draft of 3 June holds a delivery of 400.00 for order 77 and time of 600.00, both on Mills's 14 days when they were collected (or collected before the choice went live). Then order 77 gets 45 days. Issue asks only the delivery: "Due 18 July: 45 days", for all 1,000.00. The 600.00 is due 17 June. Pressing Collect would part the two, so the two doors do not agree, and the brief says never a guess. With both types ticked it is refused as it should be.
- **(c) Every later press of Collect makes one more draft.** The first draft holds the delivery (45 days), the second only time (14 days). A new hour is collected from the first draft: the second answers nothing (`docgen-collect.ts:1313`), so a third draft is made; the next week a fourth.

Smallest repair, for all three: ask by live line. For each live line that bills something, take its claimed records, ask the first of them that is ticked, else the record above it, else what the bill links to, else the customer, else the company. A claimed line of a type that is not ticked then says what the customer says. A line typed by hand bills nothing and stays silent. `draftAnswer` answers nothing only where no line is claimed. This also ends a refusal that is not right: one claim that names a row and its order, both ticked but not the link between them, is now counted as two answers.

Tests to go with it: three sections with no record ticked, one draft; a delivery of 45 days beside time that is not ticked, refused at Issue; a second and third press with such time, still two drafts. The one control in this area, `ct-differing-refused`, can take case (b).

## Your three design points
1. The order one link up: closed for ticked types (18 July for two deliveries and for three sections), apart from the above.
2. The list of steps and its approver: closed. The date comes from Issue's own review, "It is already overdue" works, and "What changed" names the due date.
3. What was typed goes along to the other drafts: closed. Every value a person may fill in and every link; a field that must be different on each is left empty, or the press is refused in words.

## Smaller points, no round by themselves
- **A date typed on a job's draft.** For Collect it holds for everything on that draft, as the page says. For sections it does the opposite: the next section gets a draft of its own "due on another day" (`docgen-bill.ts:2122` compares with nothing). Best repaired together with 1.
- **A list of steps looks for the shared draft in a second place** (`step-locks.ts:380`) without asking about the days. It may lock the 45-day draft while the section goes to the 14-day one. No wrong amount; at worst "try again". Give it the same question.
- **The draft Collect joins** is chosen by customer, currency, company and period, not by its tax point or site. The page names what went there. If a colleague's draft for the same period has another tax point, the line is taxed by that one. Compare the tax point at least.
- **"What changed: the due date, the total."** The due date stands in the same summary as the total, so the total is named too although no amount moved (`step-actions.ts:322`). When only who said it changes and the day stays, the list is refused and names only the total.
- **The approver of a list** reads the asker's sentence "45 days, as the Job says", also when the approver may not read jobs. The days follow from the two dates he may read, so only the source is told. In a list say "by the days that were agreed".
- **A due date typed on the draft** is written into the history as changed at Issue, from a long text with time and zone to the same day (`open-item-capability-executor.ts:3606`). Leave it out when it is the same.
- One bad answer on another section's record (both filled in) stops the billing of this one, in words that seem to be about this one.

## Checked and in order
- **Order of asking.** By hand on the rule: typed, billed record, record above, the bill's link, customer or supplier, company. Empty is no answer, 0 is the same day, both filled in or a number outside 0 to 3650 is refused by name.
- **Kinds of bill.** A credit note and a type made only for deposits or money paid back are refused in Customize. A bill of the order's lines, of clocked time, of rent (the row, then its order) and a supplier's bill all name their record in the claim. A direct delivery moves goods only; the two bills that follow are ordinary ones. An opening bill keeps its own date. A repeating or daily-run draft is only prepared; a person issues it. After a void the claims are let go and the new draft is asked anew.
- **Doors.** Page, assistant, list, approval, API and issue with a credit all go through one executor. The date is a required argument there, so no door can issue without it. A yes given before the choice went live is refused and read again.
- **Shown is stored.** Worked out again under the bill's lock and compared. The bill's revision and its lines bind the customer, the link and the typed date. After Issue the bill cannot be edited.
- **Collect.** Two presses for one customer wait for each other. A line is taken off and drafted again in one transaction, each record on one draft only; what a person typed on a line goes with it. A draft issued in the meantime refuses the press whole.
- **Dates.** From the bill's own document date, a calendar day without a clock or zone. 3 June: 17 June, 3 July, 18 July; end of the next month: 31 July, from 31 January 28 February (29 in 2028), from December 31 January.
- **Rights and companies.** No new right. Who may not read the days is told the date only; who may not see the due date is told no date, also not in a refusal. Records are read in the bill's company only.
- **Without the choice** no argument, no text and no byte changes; customer B gains only the name and words of the kind, as with every new kind. Closed in the real sign-in by its own list entry.
- The five controls are in the money area and each fits its claim.

## For the join
- **Batch 273, text conflicts:** `document-posting-engines.ts`, `open-item-schema.ts`, `docgen-bill.ts`, `ci.yml`, `package.json`, `run-matrix.sh`, `repository-hygiene.test.ts`, `company-rule-pins.json`, `block-pairs.ts`, `reachability-producers.ts`, `staff-kind-fields.json`, `customization-upgrade.test.ts`, `line-host.test.ts`. Merged by themselves but worth reading: `open-item-capability-executor.ts` and `semantic-operation-gateway.ts`.
- **Batches 271 and 272:** `docgen-open-drafts.ts`, `open-item.ts`, `posted-amounts.ts`, `supplied-line-words.ts`, `part-pairs.json`, the pins and the staff list, for their later repairs.
- **SEVERAL-UNITS-1:** the same conflicts. Its one draft holds the order's own charge and those of each unit line; every claim must name the unit and its order. Ask by line, as above, and Customize must offer the unit and the order it belongs to. Test: order of 45 days, two units, 270.00 + 450.00, due 18 July; then one unit with 14 of its own: refused, and say what to do, since that press makes one draft for the order and "a draft for each" cannot be made there: a date typed on it is the way out.
- **RECORD-FOLLOWS-1:** the same shared lists and `semantic-operation-gateway.ts`. A press there may issue nothing, so no rule meets.
- **PLAN-DATES-1:** `reader-rungs.ts`, shard lists, pins. It also takes reader 235.
- **Reader numbers:** 234 and 235 are taken more than once among these lanes; renumber.

## Filed
- `needs a draft for each` is not possible for one order; the sentence at Issue could name the typed date first.
- The record says "Of To mind all are done"; joining a draft by its header is not.
- The gates of the neighbour suites were still running in the record.

---

# The design read (69326ce4f), kept

Design verdict: REVISE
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
