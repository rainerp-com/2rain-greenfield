# LOGISTICS-CUSTOMIZE-GAPS · a trucking / delivery / freight company built only through Customize

## December 12 integration update

Trip shipment weights, piece weights and stop counts now compile in isolation (L25b, L40, L40b and L40c).
Keeping shipment or piece weights while adding the shipment rate plan with invoice drafting (L13)
still reaches the server-writer restriction. The isolated successes do not prove the combination.
L42c requires a mandatory currency that cannot change after creation. L52b still fails across
different company ownership scopes.

The December 10 findings below describe the earlier build.

Gap discovery, 2026-12-10, from `origin/main` `1875077fb`. Owner rule: close each gap with a **generic** Customize block that fabrication, rental + repair, distribution, logistics and handyman businesses all reuse, never a one-off. **No product code changed.** The record is `test/unit/logistics-discovery.test.ts` (85 cases, all pass, about 35 s). Method copied from `RENTAL-CUSTOMIZE-GAPS.md` and `FAB-PROJECT-GAPS.md`: every step an owner would take runs through the real parser (`parseCustomizationPatch`) and the real apply path (`applyCustomizationPatches`, publish-time link check on); a step marked `compile` also runs the real compiler. A refused step is asserted with its **exact current text**, so the packet that closes a gap flips one assertion there and one row here. **Rule used: a step that only works by hand-typed JSON is NOT closed** (no Customize screen form and no drafter entry means the owner cannot do it).

How the compile runs, and its limit: the isolated worker is the only code allowed to declare the sandbox attestation and it is at its 90 s limit, so this test compiles **in process** (same normalise and `compileApplicationRelease` as the worker) on the applied package relabelled `firstParty` to skip only the attestation gate. Cross-check done once: the two refused total probes (L40b, L40c) were also run through the isolated worker and gave the same refusal text (about 75 s each). Ledger, money and booking rules are unchanged by the relabel.

Step IDs (L01...) are the test's. "Drafter" = the AI drafter's registry (`packages/customization/src/ai-draft-kinds.ts`). Packets named below are design notes or branches that are **not on `main`** unless it says so; "built" means on `main`.

## What blocks a logistics company (2026-12-10)

Ordered by what the owner hits first while building the business in the order the work flows: customers and places, shipment request, rates and quote, dispatch, stops, delivery proof, status to the customer, driver time and pay, truck upkeep, invoicing and cash, supplies. Every item is **Critical** unless it says otherwise (Critical = money, ledger, consent or authority, per the rental audit's use).

1. **Small field gaps on the first page (not Critical).**
   - Tries: a place that "opens 07:00 and closes 16:00"; a credit limit on the customer.
   - Refusal: `field.type: Invalid option: expected one of "text"|"number"|"date"|"yesNo"|"choice"|"decimal"|"money"|"quantity"|"longText"|"currency"` (L04, no time-of-day type); `Add these fields to your own record types for now.` (L02, money on the built-in customer).
   - Block: a **time-of-day field type** (size S) and **extension fields on built-in types** (G4, size M, already listed in the rental and fab audits). Needed by: R D L H (time of day); all five (extension fields). The window fields on a shipment work (four date-times, two addresses, L05).
2. **Customer asks for a shipment through a link.**
   - Tries: a customer link that creates a shipment request.
   - Refusal: `purpose.kind: Invalid discriminator value. Expected 'view' | 'decide' | 'submitFiles' | 'sign'` (L18).
   - Block: **PORTAL-KIOSK** (design, amended, branch `packet/PORTAL-KIOSK-DESIGN`; its customer "request" form creates a record). Size L. Not Critical for the build, Critical to ship (identity and permissions). Needed by R F D L H.
3. **Price by the mile, per stop, by zone and weight.**
   - Tries: the rate sheet with a per-mile charge billed from the trip odometer, and a zone-pair / weight-break table.
   - Refusal: `source.kind: Invalid discriminator value. Expected 'agreedInterval' | 'bookingPossession'` (L14); `This version does not support patch kind "addRateTable".` (L15). The sheet itself (pickup fee, per pallet, per-mile meter, fuel percent) is accepted as structure (L11, L12) and per pallet / per stop can ride the quantity field, but nothing bills the miles.
   - Block: a **usage source for a binding** (miles, stops, pieces read from the record) under **BILLING-RULES**-style rules (its five gaps do not include it), and **price selection** as a block (the G15 note on `main` is design only). Size M + L. Needed by R D L H F.
4. **Totals refuse on any record that links to a booked or server-written type.**
   - Tries: trip load = sum of its shipments' weights; stops per trip; accessorials total; driver drive hours.
   - Refusal at compile (apply accepts): `A total cannot count records the server writes itself (postings, receipts, settlements, open items): it could not hold their line maximum.` (L40, L40b, L40c, L42c, L52b). The control L22b compiles the same total before the trip is booked and the control L25b, right after the trip books its truck, trailer and driver, is refused, so booking the trip is what triggers it. The rule reads every record type with a link into a booked type "at any depth".
   - Block: **ROLLUPS** (design, branch `packet/ROLLUPS-DESIGN`) names this refusal as a present fact but does not lift it; the build must lift it for records that only link to a booked or server-written type, or give totals a safe line maximum. Size M. Needed by F R D L H (the fab audit reports the same wall beside time clock, work log and bill).
5. **Totals of totals and money display.**
   - Tries: shipment total = linehaul + fuel + accessorials.
   - Refusal: `A derived total reads a total or another derived total; a value of stored fields alone is a derived value.` (L42d). Linehaul = miles x rate and fuel = linehaul x percent work (L42, L42b).
   - Block: **ROLLUPS** (totals of totals). Size S-M. Needed by F R D L H.
6. **Dispatch beyond the board: availability, days off, timeline.**
   - Tries: driver time off and availability; a timeline of trips grouped by driver.
   - Refusal: `This version does not support patch kind "declareAvailability".` (L30); `This version does not support patch kind "addTimelineViewRevision".` (L31).
   - Block: **SHIFTS** (work schedules, breaks, time off; design, branch `SHIFTS-S1`) and **TIMELINE-VIEW** (design, branch `TIMELINE-VIEW-S1`). Sizes L and M. Not Critical. Needed by R F L H. What works: truck, trailer and driver diaries, "Down blocks booking", class match, a row per truck, the truck + trailer + driver set (L23-L29b).
7. **"Capacity" and "mine" rules that cross a link.**
   - Tries: a truck eligible only if its max load is at least the trip load; "My stops" for the signed-in driver.
   - Refusal: `Choose comparable fields from the work and candidate or related list. Unavailable ID: northstar.app:field.custom_trailer_max_load_kg` (L28b, eligibility compares text and choices only); `CUSTOMIZE_LIST_VIEW_INVALID: Only a link to your workers can mean 'mine'. Trip is not one.` (L34b, the driver is on the trip, not the stop). The capacity check itself works as a rule typed in full (L41).
   - Block: eligibility on numbers (S-M) and a "mine" through one link (S-M, the G16 linked-reads family). Not Critical. Needed by R F L H.
8. **Route order from stops, windows and load.**
   - Tries: ask the system to propose the route.
   - Refusal: `This version does not support patch kind "proposeRoute".` (L39). Stops in sequence, a map in route order, minutes at the stop = departed - arrived all work (L32-L38).
   - Block: **ROUTES-1** (design only; the branch is thousands of commits behind `main`). Size L. Not Critical. Needed by L D R.
9. **Proof of delivery and the receiver's signature.**
   - Tries: a photo and a signature at the dock, required before a stop can be Completed.
   - Result: photos with a customer-visible category work (L43). The signature slot is accepted **only as typed JSON** (L44b) and the compiler refuses a slot whose template belongs to another record type: `A signature slot signs an active document template of its own record type.` (L44). The sign link needs a contact link on the record and a token page; **signing in person on the driver's phone is not built or designed** (PORTAL-KIOSK excludes signature fields from its portal in v1). "No Complete without a photo" is an X3 guard accepted only as a rule typed in full; the screen rule form binds create and update only (L45).
   - Block: **SIGN-SLOT-CUSTOMIZE** slices 3-4 (screen form, drafter), an in-person signing block (new, M-L), and a guard form under **CROSS-RECORD-RULES** (design, branch). Critical (consent and evidence). Needed by R F D L H.
10. **Status moves that follow other records.**
    - Tries: completing the last stop marks the shipment Delivered; completing a shop order puts the truck back to Ready.
    - Refusal at compile: `A linked step does Hand over or Return on a unit or pool booking of the linked record type.` (L46, L56).
    - Block: **LINKED-STEP-MOVE** (design amended; branch `LINKED-STEP-MOVE-S1`). Size M. Not Critical (a button). Needed by R F D L H.
11. **Tell the customer at each status change, per message type.**
    - Tries: e-mail or text when a shipment is picked up, late or delivered.
    - Refusal: `This version does not support patch kind "declareCustomerMessage".` (L47). The tracking link (view) works (L17). COMMS-1 is staff notices and reminders only.
    - Block: **customer messages** (new block: message type, trigger, template, consent and opt-out). Size L. Critical (sends outside the company). Needed by all five.
12. **Driver pay and hours of service.**
    - Tries: pay = hours x rate + per mile + per stop; drive hours of one driver over 7 days.
    - Refusal: `This version does not support patch kind "declarePayRule".` (L51); `CANON_DATE_TIME_CONSUMER_UNSUPPORTED` (thrown at compile; a total windowed on a date-time, L52). Clock in / out and driver notes work from the screen (L49, L50).
    - Block: **pay rules** (new; BILLING-RULES (e) covers labour cost against charge rate only), and **ROLLUPS** windows over date-times plus **SHIFTS**. Size L + M. Pay is Critical; hours of service is not. Needed by F R L H (D).
13. **Truck upkeep trigger.**
    - Tries: "due at odometer" warning to the shop.
    - Refusal: `This version does not support patch kind "declareDueTrigger".` (L55). Plan, next-due arithmetic, shop order, parts off stock all work (L53, L54, L57; parts off stock is drafted since CUSTOMIZE-FORMS-1, TRAIN-6 re-record).
    - Block: **X4-CONDITION-TRIGGERS** (design note on `main`) as an owner block. Size M. Not Critical. Needed by R F D L H.
14. **Invoice per load works only by typed JSON; period invoices, lines onto an invoice, statements and cards are missing.**
    - Tries: raise an invoice from a shipment (L61), draft rate-sheet charges onto it (L13), bill the accessorial lines onto an open invoice (L62), one invoice per customer per month (L63), statements (L64), pay by card with Stripe (L65), a second rate sheet beside the first (L13b).
    - Refusals: L61 and L13 accepted, drafted since CUSTOMIZE-FORMS-1/2 (TRAIN-6 re-record). `CUSTOMIZE_DOCUMENT_GENERATION_INVALID: Billing lines onto an invoice is not available yet; a later version adds it.` (L62). `This version does not support patch kind "declarePeriodInvoice".` (L63), `"declareStatement"` (L64), `"declareCardCollection"` (L65). `CUSTOMIZE_BILLING_BINDING_INVALID: Shipment already bills under rate plan freight-rates. Changing a binding is not available yet.` (L13b).
    - Block: drafter entries (X5-DOCGEN slice 4, BILLING-BINDINGS slice 2), **X5-DOCGEN slice 2** (branch `X5-DOCGEN-2`), a period grouping for it (no design found), **X38-STATEMENTS** (design on `main`, slices on branches), **X15-CARD-PAYMENTS** (slice 1 built; the `declareCardCollection` member is not), and rebind. Sizes S, L, L, L, M-L, M. All Critical (money). Needed by R F D L H.
15. **Supplies and pallets bought and sold.**
    - Tries: a supply contract that releases a sales order.
    - Result: the contract with lines and an item link works (L67); an extra field on the built-in item works (L66). `CUSTOMIZE_DOCUMENT_GENERATION_INVALID: Choose a link on Sales order to Supply contract, so the new record points back.` (L68; since DOCUMENT-FROM-SOURCE-1 a button can create a draft first-party sales order with no link back, filling the customer from a stored field only, so the contract's Party link and a link back on the order stay open); a link on the built-in sales order is refused (L69). Buying and selling at the counter use the first-party purchase and sales orders as they are.
    - Block: **generate onto first-party documents** (sales order target built in DOCUMENT-FROM-SOURCE-1; a link copied into the order's customer is not) and G4 links on built-in types. Size M. Critical (writes a sales order). Needed by D L R F.

**Works today (closed, from the screen or drafter):** customer and place records with addresses, shipment with four time windows, ten states, pieces and accessorial line tables, five links (the old four-link cap is gone), rate sheet structure, quote template and tracking link, truck / trailer / driver diaries with Down and class rules, dispatch board with a row per truck, an exact set of truck + trailer + driver, stops in order with a map and a status list, "My trips", minutes at the stop, photos with customer-visible category, clock in / out, driver notes, truck maintenance plan, freight invoice as a receivable that posts to the ledger.

## What this says in plain language

A freight owner can set up the customers, the places, the shipments with their pickup and delivery windows and special handling, the trucks, trailers and drivers with their own calendars, a dispatch board with one row per truck, trips with stops in order and a map, photos as proof of delivery, drivers clocking in and out, a truck maintenance record, and an invoice that goes to the books. All of that fits together and builds.

What they **cannot** build is the part that makes it a trucking business rather than a filing cabinet. They cannot get the system to add up a trip's load or count its stops (it refuses as soon as the trip has a truck booked), cannot bill by the mile or look a price up by zone and weight, and cannot add an accessorial total to the shipment total. A driver cannot have days off or hours of service in the system, nobody can sign on the driver's phone at the dock, and the customer cannot ask for a shipment, get a text when it is picked up, or pay by card. Finishing a stop or a shop job does not move the shipment or the truck on its own. One invoice per customer per month, statements, and a second rate sheet are missing too. Several of these exist as written designs that are not built yet; the list above says which.

Each item is a block that other businesses need as well (the "Needed by" letters), so closing them closes gaps for fabrication, rental, distribution and handyman shops together.

## Step table

Businesses: **R** rental+repair, **F** fabrication, **D** distribution, **L** logistics, **H** handyman. Size: S ≤ 1 day-ish, M one slice, L a vertical. "Accepted" means parse + apply (with the link check); "compile refuses" means apply accepts and the in-process compile refuses with the quoted text. "typed" means accepted only as hand-typed JSON (no screen form, no drafter entry). Steps L22b, L25b, L28b, L34b, L40b, L40c, L42c, L42d, L44, L44c, L52, L52b are probes and controls; they are not kept in the owner's tenant.

| Step | Patch kind | Accepted? | Refusal / gap (exact text where refused) | Needed by | Size | Suggested packet | Drafter |
|---|---|---|---|---|---|---|---|
| L01 customer account terms and credit (party fields) | `addField` | yes | a party field is allowed (`CUSTOMIZABLE_FIRST_PARTY_ENTITY_LOCALS`) | all | - | - | yes |
| L02 customer credit limit as money on the built-in party | `addField` | no | `Add these fields to your own record types for now.` Money, decimal, long text on the built-in party are refused (G4). | F R D L H | M | extension fields on built-in types (G4) | yes (would be) |
| L03 pickup / delivery place: customer, contact, address, dock notes | `addRecordType + addLink + addAddressField` | yes | place with customer, contact, address, dock notes, appointment flag | all | - | - | yes |
| L04 place opens / closes at a time of day (a "time" field) | `addField (time)` | no | `field.type: Invalid option: expected one of "text"|"number"|"date"|"yesNo"|"choice"|"decimal"|"money"|"quantity"|"longText"|"currency"`: no time-of-day field, so a place cannot say "opens 07:00". | R D L H | S | TIME-OF-DAY field type | yes (would be) |
| L05 shipment: weight, pieces, pallets, special handling, two addresses, four time windows, customer + two places | `addRecordType + addDateTimeField + addAddressField + addLink` | yes | weight, pieces, pallets, handling, two addresses, four windows, customer + two places in one change | all | - | - | yes |
| L06 a fourth link on the shipment (the trip it rides) is added later | `addLink` | yes | 4th link added later (optional) | all | - | - | yes |
| L07 a fifth link on the shipment (the carrier / agent) | `addLink` | yes | 5th link accepted and compiles: the old four-link cap is gone | all | - | - | yes |
| L08 shipment lifecycle with ten states (Requested ... Failed delivery, Cancelled, Returned to sender) | `declareLifecycle` | yes | ten states accepted (older notes said 8) | all | - | - | yes |
| L09 pieces on the shipment as lines (description, pieces, weight) | `addLineTable` | yes | pieces as lines | all | - | - | yes |
| L10 accessorials as a second line table on the shipment (detention, liftgate, waiting) | `addLineTable` | yes | second line table (accessorials) | all | - | - | yes |
| L11 rate sheet: pickup fee, per pallet | `addRatePlanVersion` | yes | rate sheet: pickup fee + per pallet (fixed, per quantity) compiles | R D L H | - | - | yes |
| L12 rate sheet with a per-mile meter and a fuel surcharge on it (plan structure) | `addRatePlanVersion` | yes | plan with a per-mile meter and a fuel percentage compiles as structure only | R D L H | - | - | yes |
| L14 bill the per-mile meter from the trip odometer on the shipment (a meter source on the binding) | `bindRatePlan (miles plan)` | no | `source.kind: Invalid discriminator value. Expected 'agreedInterval' | 'bookingPossession'`: a binding bills by time, not by miles or stops. | R D L H | M | BILLING-RULES (usage source) - not covered by its five gaps | no |
| L15 price per stop and per zone pair / weight break (a lookup table) | `none exists` | no | `This version does not support patch kind "addRateTable".` No zone / weight-break rate lookup. | D L H R F | L | G15 price selection (design on main) as a Customize block | no |
| L16 quote document template (delivery receipt / quote) | `addDocumentTemplateRevision` | yes (typed) | template form exists; drafter exception dated | all | - | AI-BUILD-1 slice 3 | no |
| L17 customer tracking link (view) on the shipment | `declareCustomerLink (view)` | yes | customer tracking (view) link; the customer link on the shipment must be made with `recipientScope` when the record type is created | all | - | - | yes |
| L18 customer requests a shipment through a link (the link creates the record) | `declareCustomerLink (request)` | no | `purpose.kind: Invalid discriminator value. Expected 'view' | 'decide' | 'submitFiles' | 'sign'`: a customer cannot request a shipment. | R D L H F | L | PORTAL-KIOSK (customer portal "request" form) | no |
| L19 truck and trailer record types with capacity and status | `addRecordType` | yes | truck, trailer with capacity and status | all | - | - | yes |
| L20 driver licence class and medical expiry on the built-in party | `addField (date)` | yes | date field on party (not money) | all | - | - | yes |
| L21 trip record: truck, trailer, driver, start / end odometer, lifecycle | `addRecordType + addLink + declareLifecycle` | yes | trip with truck, trailer, driver, lifecycle | all | - | - | yes |
| L22 shipment rides a trip (link added to the published shipment) | `addLink` | yes | shipment link to trip added later | all | - | - | yes |
| L22b control, before any booking: trip total weight = sum of the shipments that link to the trip | `addDerivedValue (total)` | yes | control: total of shipment weights on the trip compiles before the trip is booked | - | - | - | yes |
| L23 truck diary: the trip books a truck (scheduled slot) | `declareBookableResource + declareBookingSlot` | yes | truck diary (scheduled slot) | R F D L H | - | BOOKING-SLOT (built) | yes |
| L24 trailer diary (second scheduled slot on the trip) | `declareBookableResource + declareBookingSlot` | yes | trailer diary | R F D L H | - | - | yes |
| L25 driver diary: the built-in party (Worker) as a bookable resource, and a Driver slot on the trip | `declareBookableResource + declareBookingSlot (party)` | yes | driver (party) as bookable resource, Driver slot | R F D L H | - | - | yes |
| L25b control, right after the trip books its truck, trailer and driver: the same total of shipment weights | `addDerivedValue (total)` | yes, compile refuses | control: the same total right after the trip books its truck, trailer and driver is refused with the L40 text, so the booking is the trigger | - | - | - | yes |
| L27 truck marked Down / In shop cannot be booked (declareResourceBlock on a scheduled role) | `declareResourceBlock` | yes | truck Down / In shop blocks booking (scheduled role) | R F D L H | - | - | yes |
| L28 a truck is eligible for a trip only if its class matches the class the trip needs (declareResourceEligibility, choice to choice) | `declareResourceEligibility` | yes | truck class must match the class the trip needs (choice to choice) | R F D L H | - | - | yes |
| L28b the truck must also be big enough: truck max load at least the trip load (a number compare) | `declareResourceEligibility` | no | `Choose comparable fields from the work and candidate or related list. Unavailable ID: ...trailer_max_load_kg`: numbers are not comparable in eligibility. | R F L H | S-M | eligibility on numbers (BOOKING-ELIGIBILITY follow-up) | yes (would be) |
| L29 dispatch board: a row per truck and trailer, bars at the trip hours (calendar resource rows) | `addCalendarResourceRowsRevision` | yes | dispatch board with a row per truck / trailer (X17-S4a) | R F D L H | - | - | yes |
| L29b truck + trailer + driver held, confirmed and cancelled together (an exact set, X17) | `declareBookingSet` | yes | set: truck + trailer + driver together (X17-S4b1) | R F D L H | - | - | yes |
| L30 driver availability and days off (shifts / availability windows) | `none exists` | no | `This version does not support patch kind "declareAvailability".` No driver days off or availability. | R F L H | L | SHIFTS (design amended; S1 branch open, not on main) | no |
| L31 a timeline of trips grouped by driver, drag to reassign | `none exists` | no | `This version does not support patch kind "addTimelineViewRevision".` No timeline by driver. | R F L H | M | TIMELINE-VIEW (design; S1 branch open) | no |
| L32 stop record: trip, shipment, place, sequence, window, arrived / departed, address | `addRecordType + addLink + addDateTimeField + addAddressField` | yes | stop with sequence, window, arrived/departed, address, lifecycle | all | - | - | yes |
| L33 stops listed in sequence order on a saved list | `saveListView` | yes | stops in sequence order (saved list) | all | - | - | yes |
| L34 "My trips": filter to the signed-in driver through the Driver link | `saveListView` | yes | "My trips" through the Driver link | R F L H | - | - | yes |
| L34b "My stops": the driver is on the trip, not on the stop, so the filter goes through the Trip link | `saveListView` | no | `CUSTOMIZE_LIST_VIEW_INVALID: Only a link to your workers can mean 'mine'. Trip is not one.` The driver is on the trip, not the stop. | R F L H | S-M | linked reads in list filters (G16 follow-up) | yes (would be) |
| L35 "Open stops" list: status is Pending | `saveListView` | yes | "Open stops" by status | all | - | - | yes |
| L36 map of the stops in route order | `addMapViewRevision` | yes | map of stops in route order (PLANNER-1) | R F D L H | - | - | yes |
| L37 window closes must be after it opens (compare two date-times; rule typed in full, the screen form offers number and text compares) | `addValidation` | yes (typed) | window closes after it opens: rule typed in full compiles; screen compare form not verified here | all | S | verify the compare form lists date-times | kind yes, this form no |
| L38 minutes at the stop = departed - arrived (dwell, detention) | `addDerivedValue (duration)` | yes | minutes at the stop = departed - arrived (duration term) | R F L H | - | - | yes |
| L39 route proposed from the stops, windows and truck load (route optimiser) | `none exists` | no | `This version does not support patch kind "proposeRoute".` No route order from stops, windows and load. | L D R | L | ROUTES-1 (design, branch very old) | no |
| L40 trip total weight = sum of its shipments weight (total over the shipments that link to the trip) | `addDerivedValue (total)` | yes, compile refuses | `A total cannot count records the server writes itself (postings, receipts, settlements, open items): it could not hold their line maximum.` Trip load = sum of shipment weights. Control L22b compiles before the trip is booked. | F R D L H | M | ROLLUPS + lift the booked-owner refusal | yes |
| L40b pieces weight total = sum of the first line table (Pieces) | `addDerivedValue (total)` | yes | apply accepts; compile refuses with the same text (lines of a shipment) | F R D L H | M | ROLLUPS | yes |
| L40c stops count on the trip (count of the records that link to the trip) | `addDerivedValue (total)` | yes, compile refuses | same text: count of stops on a trip | F R D L H | M | ROLLUPS | yes |
| L41 load must not exceed the truck capacity (trip load compared with the truck max through the truck link) | `addValidation` | yes (typed) | load must not exceed the truck capacity (compare across the truck link); a stored load field typed by hand | L R F D | S | - | kind yes, this form no |
| L42 linehaul = miles x rate per mile (same-row derived money) | `addDerivedValue (derived)` | yes | linehaul = miles x rate (derived money) | all | - | - | yes |
| L42b fuel surcharge = linehaul x fuel percent (derived over a derived value) | `addDerivedValue (derived)` | yes | fuel = linehaul x percent (derived over a derived field) | all | - | - | yes |
| L42c accessorials total = sum of the Accessorials lines amounts (a total over the second line table) | `addDerivedValue (total)` | yes, compile refuses | same total text: accessorials total | F R D L H | M | ROLLUPS | yes |
| L42d shipment total = linehaul + fuel charge (a derived total over two derived values) | `addDerivedValue (derivedTotal)` | yes, compile refuses | `A derived total reads a total or another derived total; a value of stored fields alone is a derived value.` Shipment total of two derived values. | F R D L H | S-M | ROLLUPS (totals of totals) | yes |
| L43 proof-of-delivery photos on the stop (driver and customer categories) | `addDocumentField + addUploadCategory` | yes | proof-of-delivery photos on the stop, customer-visible category | R D L H | - | - | yes |
| L44 the receiver signs at the dock (signature slot on the stop; the template is of the shipment) | `addDocumentField (signature)` | yes, compile refuses | `A signature slot signs an active document template of its own record type.` Slot on the stop needs a stop template. | R F D L H | S | - | kind yes, this form no |
| L44b the receiver signs on the shipment (slot on the shipment, its own delivery-receipt template, signer = the customer contact) | `addDocumentField (signature)` | yes (typed) | receiver signature slot on the shipment with consent words: typed JSON only, no screen form, no drafter entry | R F D L H | M | SIGN-SLOT-CUSTOMIZE slice 3-4 | kind yes, this form no |
| L44c the signing page for the receiver at the dock, on the driver phone (sign link with a signer who is not the customer) | `declareCustomerLink (sign)` | yes (screen link form offers a listed slot) | sign link; signer must be a contact link on the record. In-person signing on the driver phone is not built. | R F D L H | M-L | in-person signing (PORTAL-KIOSK covers kiosk sign-in, not sign-on-glass) | kind yes, this form no |
| L45 a stop cannot be Completed without proof of delivery (a rule on the Complete move; typed in full, not offered by the screen) | `addValidation (on the Complete move)` | yes (typed) | POD required to Complete: an X3 guard typed in full; the screen rule form binds create / update only | R F D L H | S-M | CROSS-RECORD-RULES (guard form) | kind yes, this form no |
| L46 completing the last stop also marks the shipment Delivered (a linked move) | `addLinkedStep (lifecycle move)` | yes, compile refuses | `A linked step does Hand over or Return on a unit or pool booking of the linked record type.` Last stop cannot move the shipment to Delivered. | R F D L H | M | LINKED-STEP-MOVE | no |
| L47 customer is told at each status change, per message type (e-mail / text) | `none exists` | no | `This version does not support patch kind "declareCustomerMessage".` No message per message type. | all | L | customer messages (COMMS-1 is staff notices only) | no |
| L48 customer approves or declines the quote on a link (decide) - shipment that also has the rate-sheet quote binding | `declareCustomerLink (decide)` | yes | customer approve / decline link applies (screen form from X14-S3); probe, not kept | R F D H L | - | - | kind yes, this form no |
| L49 driver clocks in and out on a trip (addTimeEntries + setTimeClockRules) | `addTimeEntries` | yes | driver clocks in / out on the trip (screen form, TIME-CLOCK-1) | R F D L H | - | - | no |
| L50 driver notes on each trip (addWorkLog) | `addWorkLog` | yes | driver notes (work log, screen form) | R F D L H | - | - | no |
| L51 driver pay: hours x hourly rate + per mile + per stop (pay rules) | `none exists` | no | `This version does not support patch kind "declarePayRule".` No driver pay. | F R L H D | L | pay rules (BILLING-RULES (e) is labour cost vs charge only) | no |
| L52 hours of service: a driver total of drive hours over the trips of the last 7 days (total on the built-in party, windowed on the trip start date-time) | `addDerivedValue (total with window)` | yes, compile refuses | `CANON_DATE_TIME_CONSUMER_UNSUPPORTED` (thrown): a total windowed on a date-time. Hours of service over 7 days. | L (F R H) | M | ROLLUPS (windows over date-times) + SHIFTS | yes |
| L52b control: the same driver total with no window (all trips of the driver) | `addDerivedValue (total)` | yes, compile refuses | same text as L40: a total on the built-in party counting trips is refused even with no window | L F R H | M | ROLLUPS | yes |
| L53 maintenance plan and shop order record types linked to the truck | `addRecordType + addLink + addLineTable` | yes | maintenance plan, shop order with parts lines | R F L H | - | - | yes |
| L54 next service due = last service + interval | `addDerivedValue (derived)` | yes | next service due = last + interval | R F L H | - | - | yes |
| L55 warn the shop when the odometer passes the next due km (threshold trigger) | `none exists` | no | `This version does not support patch kind "declareDueTrigger".` No "due at odometer" reminder. | R F D L H | M | X4-CONDITION-TRIGGERS (design note on main; no owner block) | no |
| L56 completing the shop order puts the truck back to Ready (a linked lifecycle move) | `addLinkedStep (truck move)` | yes, compile refuses | `A linked step does Hand over or Return...` Shop order completed cannot put the truck back to Ready. | R F D L H | M | LINKED-STEP-MOVE | no |
| L57 shop parts taken off stock on a person-confirmed slip (declareLineStock) | `declareLineStock` | yes | parts off stock for a shop order: screen form and drafter since CUSTOMIZE-FORMS-1 (TRAIN-6 re-record) | R F L H | S | PARTS-FROM-STOCK slice 5 / CUSTOMIZE-FORMS-1 | yes |
| L58 freight invoice record type, lifecycle, lines, customer link | `addRecordType + addLineTable + addLink + declareLifecycle` | yes | freight invoice type | all | - | - | yes |
| L59 invoice is a receivable open item | `declareOpenItem` | yes | invoice is a receivable open item | all | - | - | yes |
| L59b the invoice posts to the ledger | `declareOpenItemPosting` | yes | invoice posts to the ledger | all | - | - | yes |
| L61a invoice links back to the shipment it bills (a link added to the invoice built earlier) | `addLink` | yes | invoice link back to the shipment (added later) | all | - | - | yes |
| L61 shipment raises its invoice (create-from, header copied) | `declareDocumentGeneration (create)` | yes | shipment raises its invoice (create-from): screen form and drafter since CUSTOMIZE-FORMS-2 (TRAIN-6 re-record) | R F D L H | S | X5-DOCGEN slice 4 | yes |
| L13 quote the rate sheet on the shipment and draft its charges onto the invoice (bindRatePlan with drafts; pallets as quantity, pickup to deliver-by as the interval) | `bindRatePlan` | yes | quote the rate sheet and Generate charges on the invoice: screen form and drafter since CUSTOMIZE-FORMS-1 (TRAIN-6 re-record) | R D L H | S | BILLING-BINDINGS slice 2 | yes |
| L13b a second plan on the same shipment (the per-mile sheet beside the per-pallet sheet) | `bindRatePlan` | no | `CUSTOMIZE_BILLING_BINDING_INVALID: Shipment already bills under rate plan freight-rates. Changing a binding is not available yet.` | R D L H F | M | rebind (BILLING-BINDINGS follow-up) | no |
| L62 the shipment lines (pieces, accessorials) billed onto an open invoice (bill) | `declareDocumentGeneration (bill)` | no | `CUSTOMIZE_DOCUMENT_GENERATION_INVALID: Billing lines onto an invoice is not available yet; a later version adds it.` | R F D L H | L | X5-DOCGEN slice 2 (branch X5-DOCGEN-2) | no |
| L63 one invoice per customer per period, from all delivered shipments (consolidated billing) | `none exists` | no | `This version does not support patch kind "declarePeriodInvoice".` No invoice per customer per period. | D L R F H | L | X5-DOCGEN bill + a period group (no design found) | no |
| L64 statements and aging per customer | `none exists` | no | `This version does not support patch kind "declareStatement".` No statements or aging as a member. | all | L | X38-STATEMENTS (design on main; S1/S2 branches open) | no |
| L65 customer pays the invoice by card (Stripe) from the invoice or a pay link | `none exists` | no | `This version does not support patch kind "declareCardCollection".` No card payment (Stripe) member. | all | M-L | X15-CARD-PAYMENTS (slice 1 built, not authorable) | no |
| L66 pallet / supply size and reorder note on the built-in item | `addField (item)` | yes | extra field on built-in item | D L | - | - | yes |
| L67 supply contract: customer or vendor, lines of item and agreed price, lifecycle | `addRecordType + addLink + addLineTable + declareLifecycle` | yes | supply contract record with lines | D L R F | - | - | yes |
| L68 a release against the contract raises a first-party sales order (create-from onto a built-in type) | `declareDocumentGeneration (create on sales_order)` | no | `CUSTOMIZE_DOCUMENT_GENERATION_INVALID: Choose a link on Sales order to Supply contract, so the new record points back.` Since DOCUMENT-FROM-SOURCE-1 a contract raises a draft sales order with no link back, its customer from a stored field; the Party link cannot fill the customer and the order cannot link back (L69). | D L R F | M | generate onto first-party documents (link copies), links on built-in types (G4) | no |
| L69 sales order (walk-in sale) carries the shipment it came with | `addLink (sales_order)` | no | `A link can be added when a record type is first created, or later to a record type or line table you built (optional only); links on built-in record types are not supported yet` | D L R | M | links on built-in types (G4) | yes (would be) |

## Notes for the orchestrator

- **Order to build** (by what unblocks the most owners): ROLLUPS with the booked-owner lift (item 4, 5) and the usage source for bindings (item 3) first; they share the totals and billing mounts, so serialize. Then SIGN-SLOT-CUSTOMIZE slice 3 + in-person signing and the guard form (item 9), customer messages (item 11), PORTAL-KIOSK (item 2), LINKED-STEP-MOVE (item 10), SHIFTS and TIMELINE-VIEW (item 6) in parallel, since they share no mount chain with each other. Money items 14 and 15 follow X5-DOCGEN slice 2.
- The refusals in L40-L42d come from `packages/canonical-model/src/filtered-aggregates.ts` (`directlyWrittenEntityIds`, "every record type with a relation of ANY kind into a server-written record type, at any depth"). A booked owner becomes a write target; any type with a link into it, and its line tables, are then uncountable.
- L52 throws (`CANON_DATE_TIME_CONSUMER_UNSUPPORTED`) instead of returning a diagnostic: a plain-words refusal at apply time is owed whoever builds the date-time window.
- The test's compile helper is in-process on purpose (the worker is at its 90 s limit); if the worker's limit is lifted, `compileInProcess` can be replaced by `compileInSandbox` without changing any step.
- Pre-existing, unrelated: `test/architecture/repository-hygiene.test.ts` case "matrix lock and legacy-process waits fail busy at their bounded deadline" fails on a clean checkout when run as root (the rental audit notes the same).
