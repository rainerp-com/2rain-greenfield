# HANDYMAN-CUSTOMIZE-GAPS · a handyman / appliance repair business built only through Customize

## December 12 integration update

The estimate line amount and job parts total now compile through the shared totals block (H20).
H46 still rejects the requested customer total across records with different company ownership.
A work log writes its own entries. Creating a separate log no longer disqualifies the job from totals.

The December 10 findings below describe the earlier build.

Gap discovery, 2026-12-10, from `origin/main` `1875077fb`. **No product code changed.** The record is `test/unit/handyman-discovery.test.ts` (51 steps plus 4 checks, all pass, about 35 s). Method copied from `rental-customize-discovery.test.ts` (RENTAL-CUSTOMIZE-GAPS.md) and `fab-project-discovery.test.ts` (FAB-PROJECT-GAPS.md, PR #250): every step runs through the real parser (`parseCustomizationPatch`), the real apply path (`applyCustomizationPatches`, publish-time link check on) and, where a step claims to work, the real compiler **in process** (no isolated worker). A refusal is asserted with its exact current text; the packet that closes it flips one assertion and one row here. **Rule used: a step that only works by hand-typed JSON is NOT closed** (no Customize screen form and no AI-drafter entry means the owner cannot do it). Open PRs are named, not counted as closed.

## What blocks a handyman / appliance repair business (2026-12-10)

**The short version.** The owner can build the *record-keeping* half of the business today: customers, appliances with warranty dates, jobs with an address, a status path, a technician diary and a van, a dispatch board and map, the time clock, diagnosis notes, before/after photos, an estimate the customer approves from a link, a signature, an invoice that posts to the ledger, cash payment, a maintenance-plan record and a counter sale. The owner **cannot** build the half that moves by itself or makes money rules: booking online, scheduling by skill *and* area, "my jobs", travel time, parts with an approval, billing the job from parts and clocked hours, no-charge warranty work, card payment, repeating maintenance visits, and reminder or review messages. The twelve below are what the owner hits first, in the order the day goes. Every item is Critical for this business unless it says otherwise. Step IDs are the test's.

1. **Customer books online (H06).**
   - Tries: a public "Request a visit" link that creates a Job.
   - Refusal: `purpose.kind: Invalid discriminator value. Expected 'view' | 'decide' | 'submitFiles' | 'sign'`. Customer links can look, decide, upload and sign on an *existing* record; none creates one.
   - Closes: **PORTAL-KIOSK** (design, PR #238): a customer-facing form that creates a record (and a booking request). Size L. Critical.
   - Also needed by: rental (delivery request), logistics (pickup request), fabrication (quote request), distribution (reorder).
2. **Dispatch by skill AND area (H10, H10b).**
   - Tries: only a technician with the skill the job needs, and who covers the job's area, can be booked.
   - Result: skill alone works (H10 accepted, compiles; X18 resource eligibility, in the drafter). The second rule for the same booking is refused: `Choose an offered hold with the requested rule state.` One match rule per booking. A match is an exact text match, so a technician with two skills ("washer, dryer") does not match a job that needs "dryer"; the many-skills-as-rows form is advisory only (X18 design note: "the compiler refuses a required child condition").
   - Closes: **more than one match rule per booking, and a required "has any of" over rows** (extend X18). Size M. Critical.
   - Also: rental (truck zone, driver licence), logistics (driver, lane), fabrication (machine qualification), distribution.
3. **"My jobs" for the technician (H15, H15b).**
   - Tries: a list of jobs filtered to the signed-in technician.
   - Refusal: `CUSTOMIZE_LIST_VIEW_INVALID: Job does not show that link. Show the link as a column first.` Arranging the list does not help: `CUSTOMIZE_FIELD_NOT_ON_LIST: Job has no column for northstar.app:relation.custom_job_technician.` A list shows its first 16 columns (`LIST_COLUMN_DISPLAY_LIMIT`); a Job with this many fields and links has already used them (the test asserts 16 columns without the Technician).
   - Closes: let a list view add any link or field as a column, or filter to "mine" without showing it. Size S. Critical (the technician's whole day).
   - Also: every business with a wide record (rental order, fab project).
4. **Travel to the site (H14, and the day's route).**
   - Tries: a travel time between jobs; the technician's working hours and breaks.
   - Refusal: `This version does not support patch kind "addTravelEstimate".` (a plausible name; nothing like it exists.) The route **map works** (H13) but the order is typed by hand.
   - Closes: **SHIFTS** (design PR #236, slice 1 PR #246) for hours, breaks and time off, plus a travel-time block on the diary. Size L. Not Critical for day one: the owner books a travel slot by hand or leaves a buffer.
   - Also: logistics, rental delivery, fabrication installs.
5. **Totals beside the time clock (H20, H46; and H45).**
   - Tries: the estimate's parts total on the Job; the customer's job count; actual clocked hours on the Job.
   - Refusal at compile, once the Job has a time clock: `A total cannot count records the server writes itself (postings, receipts, settlements, open items): it could not hold their line maximum.` (the same wall as FAB-PROJECT-GAPS row 2). Actual hours: `This version does not support patch kind "addActualHoursTotal".`
   - Closes: **ROLLUPS** (PR #247, "a total may add a total of the records that link to it") with a narrower rule: refuse a total only when the *counted* record is itself server-written. Size M. Critical.
   - Also: fabrication (the top fab gap), rental+repair, logistics.
6. **Parts from the van with a staff approval (H25, H25b, H28b).**
   - Tries: take parts off the van's stock when the Job has "staff approve before sending the estimate".
   - Refusal: `CUSTOMIZE_LINE_STOCK_INVALID: Job's lifecycle is also moved by an approval, so stock cannot be kept in step with it. Remove that, or choose another record type.` The counter sale (no approval) takes stock fine (H28). Cost of the part on the job: `Stock with cost is coming soon; choose quantity only for now.` Price from the item when it is picked: `This version does not support patch kind "addPriceFromItem".`
   - Closes: let a line-stock record also have an approval move (PARTS-FROM-STOCK follow-up, M); costed stock (PARTS-FROM-STOCK slice 3, L); price from item (G15-PRICE-SELECTION is the design on main, M). The screen form and drafter for line stock is **CUSTOMIZE-FORMS-1** (PR #254); re-recorded on TRAIN-6: drafted, quantity only.
   - Also: rental+repair, fabrication, distribution.
7. **Bill the job: parts and clocked labour (H37, H38).**
   - Tries: "Invoice job" putting the parts and the clocked hours at a rate onto the invoice.
   - Refusal (TRAIN-9, with X5-DOCGEN-2 "Bill" merged): `CUSTOMIZE_DOCUMENT_GENERATION_INVALID: Choose an amount of Parts to bill: a stored amount in a currency.` Hours at a rate: `roles.start: ... | source.kind: Invalid discriminator value. Expected 'agreedInterval' | 'bookingPossession'`. A draft invoice *record* can be raised (H37b, drafted since CUSTOMIZE-FORMS-2); it does not tax or bill.
   - Closes: **X5-DOCGEN-2** "Bill" (PR #234), plus a time-entries source for the rate plan. Size L. Critical.
   - Also: fabrication (rows 8, 9 of FAB-PROJECT-GAPS), rental+repair, logistics.
8. **Warranty and callback jobs at no charge (H30, H31).**
   - Tries: a no-charge flag that makes the invoice zero; "amount due is 0 when No charge".
   - Refusal: `This version does not support patch kind "declareBillingRule".`; the computed value language has no condition: `value.expression.kind: Invalid discriminator value. Expected 'field' | 'value' | 'decimalLiteral' | 'arithmetic' | 'duration' | 'shift'`.
   - Closes: **BILLING-RULES** (design PR #240, slice 1 PR #259: no charge, percent off, on Bill). Needs item 7. Size M after Bill. Critical.
   - Also: rental (damage waiver), fabrication (warranty rework), distribution (credit and replace).
9. **Card payment on site (H39).**
   - Tries: "Take payment" on the invoice with a card (Stripe), and a pay link.
   - Refusal: `This version does not support patch kind "declareCardCollection".` The design is on main (X15-CARD-PAYMENTS); the member is not. **Cash works** (H40: payment as a credit open item applied to the invoice, compiles).
   - Closes: X15 `declareCardCollection`. Size L. Critical for card; not for cash.
   - Also: rental counter, distribution walk-in, fabrication progress invoice, logistics freight.
10. **Maintenance plans that create the next visit (H41, H42).**
    - Tries: a plan record that raises a Job every N months on its date.
    - Refusal: `This version does not support patch kind "declareRecurrence".` The plan *record* works (H41); the button that raises one record by hand works (H26, H29b); nothing repeats by itself.
    - Closes: a generic **recurrence** block (a date on a record raises another record, then moves the date). The workflow vocabulary already has date triggers (`scheduledOnField`), but a workflow is code the AI drafter writes; there is no screen form. Size M-L. Critical for maintenance plans.
    - Also: rental (recurring rental), distribution (standing orders), logistics (regular routes), fabrication (preventive maintenance).
11. **Reminders, reviews and customer messages per type (H44, check H43).**
    - Tries: a message for "booked", "on the way", "estimate ready", "completed", "review please", by the customer's preferred channel; a reminder the day before.
    - Refusal: `This version does not support patch kind "declareCustomerMessage".` The check asserts that **no member of the vocabulary sends a message at all** (none is named message, notify, sms, email, remind, review or send). X15 names the missing block: "automated email/SMS delivery belongs to X16" (not on main). The AI drafter can write a date or move workflow (`saveWorkflow`), but it has nothing to send with.
    - Closes: X16 connector delivery plus a message-per-type member; the AI-EMPLOYEE routines design (PR #243) is the other way to a reminder. Size L. Critical for reminders; reviews are not Critical.
    - Also: all five businesses (rental reminders, logistics ETA, distribution order status, fabrication approvals).
12. **Return visit as another Job (H29, H29b).**
    - Tries: "Book return visit" on a Job raises a new Job linked to the original.
    - BUILTIN-LINKS-1: the Job raising a Job applies and is drafted when the button is limited to states a new Job does not start in (H29c); ungated it is refused: `Book return visit makes another Job from this one; limit the button to states a new Job does not start in, so a record just raised cannot raise again by itself.` This Job's compile is still refused by the parts total (raised record types' lines count as server-written). Workaround that works: a separate *Return visit* record (H29b).
    - Closes: allow "create" onto the same record type. Size S. Not Critical (workaround), but it doubles the diary setup.
    - Also: rental (second delivery), fabrication (next phase), logistics (return leg).

### Smaller blocks

- **Photos required before "Finish" (H19):** `This version does not support patch kind "requireFilesForMove".` Closes: **CROSS-RECORD-RULES** (design PR #239, slice 1 PR #260) extended to files. Size S. Not Critical.
- **A real purchase order to the supplier (H27):** `CUSTOMIZE_DOCUMENT_GENERATION_INVALID: Choose a link on Purchase order to Job, so the new record points back.` (TRAIN-9: X5-DOCGEN-3b admits the built-in purchase order; the declared back link does not exist on it.) The Parts order *record* works (H26); the built-in purchase order cannot be raised from a Job. Closes: docgen into a built-in type (X26-PURCHASING). Size M. Not Critical.
- **A link added later to the Parts lines (H07):** `A link can be added when a record type is first created, ...` The owner must make the Item link in the same change as the line table (the test does, H04). **FAB-GAPS-2** (PR #256) admits an optional link later on a line table: accepted on TRAIN-3.
- **Public booking needs the customer record first:** nothing in the vocabulary finds or creates a customer from a request; part of item 1.

### JSON-ONLY (accepted and compiled, but no screen form and no drafter entry; the owner cannot do it)

- Parts from stock and raise a record (H26, H28, H29b, H37b): moved to YES on TRAIN-6; CUSTOMIZE-FORMS-1/2 draft them.
- Signature slot and sign link (H33, H34): **SIGN-SLOT-CUSTOMIZE-S3** (PR #253).
- Estimate template and customer decide link (H22, H23): the decide link has a screen form (X14-S3); the template form exists.
- Time clock and work log (H16, H17): screen forms (TIME-CLOCK-1, WORK-LOG-1), not in the drafter.

### YES: the owner can build it (screen form or AI drafter)

Customer fields (H01); **Appliance** record with make, model, serial, purchase date, warranty end, a unique serial and an address (H02, H03); **Job** with problem, priority, type, warranty flag, no-charge flag, skill and area, service address, scheduled start and end, links to customer, appliance, original job, technician and the van's stock location, and a Parts line table with an Item link (H04); a ten-state **lifecycle** (H05); **Technician and Van** with diaries booked by the Job (H08-H09); skill match (H10); **dispatch rows** (H11); **booking set** technician + van together (H12); **route map** (H13); **clock in/out** and **work log** (H16, H17); **Before / After photo** categories (H18); **staff approval** of the estimate (H21); **estimate template** and **customer approve/decline link** (H22, H23); **status link** for the customer (H24); **Parts order** and **Return visit** records raised by a button (H26, H29b, H37b); **Counter sale** record that takes stock (H28); **signature and sign link** (H33, H34); **Invoice** as a receivable that posts to the ledger (H35, H36); **cash payment** applied to the invoice (H40); **Maintenance plan** record (H41).

## What this says in plain language (for the owner)

You can set up a handyman business in the app today and run the *paperwork* of a job end to end: the customer, the appliance and its warranty dates, the job with the address, who goes, what van they take, the day board and the map, the clock, the notes, the before and after photos, the estimate the customer approves from a link, the signature at the end, the invoice, and cash on the doorstep.

Five things you will want on day one are **not there yet**:

1. **Customers cannot book themselves.** Someone in the office types the job in.
2. **The app cannot pick the right technician by skill and area together.** It can check the skill. The area you check by eye. A technician with two skills does not match either exactly.
3. **A technician cannot see just "my jobs"** once the job record has many fields (it is a list-width limit, a small fix).
4. **The job cannot add up its own bill.** Parts and hours do not turn into an invoice by themselves, a warranty or callback job cannot be marked "no charge" so the bill comes out at zero, and the parts total on the job stops working once you turn on the time clock.
5. **Nothing happens by itself.** There are no automatic reminders, no "your technician is on the way" message, no review request, and a maintenance plan does not create next year's visit. Card payment on the doorstep is designed but not built; cash works.

Each of these is one *general* building block that the other businesses need too (the table above names which), so the fix is never a handyman-only feature.

## Step table

"Drafter" = `isDrafterKind` for the step's first kind (`packages/customization/src/ai-draft-kinds.ts`); "compile" = the in-process compile of the chain plus the step. Needed by: **R** rental+repair, **F** fabrication, **D** distribution, **L** logistics, **H** handyman.

| Step | What the owner tries | Result | Drafter | Needed by |
|---|---|---|---|---|
| H01 | Customer contact preference (party field) | accepted | yes | all |
| H02, H03 | Appliance: make, model, serial, dates, address; unique serial | accepted | yes | H R F |
| H04, H05 | Job with links, address, dates, Parts lines; ten-state lifecycle | accepted | yes | all |
| H06 | Customer books online (create-from-link) | invalid (item 1) | no | all |
| H07 | Item link added later to Parts lines | accepted (FAB-GAPS-2) | yes | all |
| H08, H08b, H09 | Technician and Van as bookable, booked by the Job | accepted, compile | yes | all |
| H10, H10b | Skill match; skill AND area | accepted, compile; second refused (item 2) | yes | R F D L H |
| H11, H12 | Dispatch rows; booking set technician + van | accepted, compile | yes | R F D L H |
| H13 | Route map of the day | accepted | yes | L H R |
| H14 | Travel time | unsupported (item 4) | no | L H R |
| H15, H15b | "My jobs"; arrange the list | refused (item 3) | yes | all |
| H16, H17 | Time clock; work log | accepted, compile | screens | all |
| H18 | Before / After photos | accepted | yes | all |
| H19 | Photos required before Finish | unsupported (smaller blocks) | no | F H R |
| H20 | Estimate line total and Job parts total | accepted, **compile refuses** (item 5) | yes | F R L H |
| H21-H24 | Staff approval; template; decide link; status link | accepted (H23 compile) | approval, status, template (DRAFTER-COVERAGE-S1): yes; decide: no | all |
| H25, H25b | Parts off the van; with cost | refused (item 6) | kind yes (CUSTOMIZE-FORMS-1); these variants not drafted | R F D H |
| H26 | Order a part: a Parts order record raised from the Job | accepted, compile | yes (CUSTOMIZE-FORMS-2) | all |
| H27 | Real purchase order from the Job | refused (smaller blocks) | kind yes; variant not drafted | D F H |
| H28, H28b | Counter sale takes stock; price from item | accepted, compile; unsupported (item 6) | H28 yes (CUSTOMIZE-FORMS-1); H28b no | D R H |
| H29, H29b | Return visit: Job raises a Job; as its own record | refused (item 12); accepted, compile | H29 not drafted; H29b yes (CUSTOMIZE-FORMS-2) | R F L H |
| H30, H31 | No-charge rule; zero amount if flagged | unsupported; invalid (item 8) | no | R F D H |
| H33, H34 | Signature slot; customer signs on the phone | accepted | no | all |
| H35, H36 | Invoice; receivable open item; ledger posting | accepted, compile | yes | all |
| H37, H37b | Bill the job; raise a draft invoice record | refused (item 7); accepted, compile | H37 not drafted; H37b yes (CUSTOMIZE-FORMS-2) | F R L H |
| H38 | Labour billed from clocked hours | invalid (item 7) | kind yes (CUSTOMIZE-FORMS-1); time entries not drafted | F R L H |
| H39 | Card payment on site | unsupported (item 9) | no | all |
| H40 | Cash payment applied to the invoice | accepted, compile | yes | all |
| H41, H42 | Maintenance plan; repeats by itself | accepted; unsupported (item 10) | plan: yes | all |
| H44 | Message per message type | unsupported (item 11) | no | all |
| H45 | Actual hours total | unsupported (item 5) | no | F R L H |
| H46 | Customer's job count (total on the party) | accepted, **compile refuses** (item 5) | yes | all |
| checks | Job list is at 16 columns without the Technician; no member sends a message; everything accepted compiles together | pass | | |

## Order the owner hits them

1. Item 1 (online booking), 2 (skill and area), 3 (my jobs). 2. Item 5 and 6 (totals beside the clock; parts with approval). 3. Item 7 and 8 (bill, no charge). 4. Item 9 (card). 5. Item 10 and 11 (repeat visits, messages). 6. Items 4 and 12.
