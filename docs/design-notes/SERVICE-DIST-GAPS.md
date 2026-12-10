# SERVICE-DIST-GAPS · Handyman, distribution and logistics built entirely in Customize

Design note and slice plan only; no product code. Cloud lane, 2026-12-10. Base `origin/main` `aae9fe1a` (migration top
`0137`). Packet record: `docs/execution/packets/SERVICE-DIST-GAPS-DESIGN.md`. Sources, each on its branch:
`docs/execution/audits/HANDYMAN-CUSTOMIZE-GAPS.md` + `test/unit/handyman-discovery.test.ts` (`packet/HANDYMAN-AUDIT-1`,
steps H..), `DIST-CUSTOMIZE-GAPS.md` + `dist-discovery.test.ts` (`packet/DIST-AUDIT-1`, steps M/C/S/P/I/K/N..),
`LOGISTICS-CUSTOMIZE-GAPS.md` + `logistics-discovery.test.ts` (`packet/LOGISTICS-AUDIT-1`, steps L..), and
`FAB-PROJECT-GAPS.md` (`packet/FAB-GAPS-2`). Owner rule: reuse a Customize block, else add **one generic block** with a
screen form and a drafter entry; no one-off screens; hand-typed JSON does not count as closed.

## 0. In plain words (for the owner)

A handyman, a distributor and a trucking company can each already set up their records, their people and trucks, a
dispatch board, a map, a clock, photos, estimates the customer approves, an invoice that posts and cash. What they
cannot do is the part that runs the day. This note designs **19 generic building blocks**; every one is used by at
least two of the three businesses, except four distributor-only ones (units, lots, back orders, approval on a
built-in move). In the order you would hit them:

- **Who does what:** "My jobs" / "My stops" for the person signed in (S3); the right technician or truck by skill
  **and** area **and** size (S2); a place's opening hours as a time of day (S4); the day's stops put in a sensible order
  with arrival windows, load and travel time (S5).
- **Getting the work in:** a public "Request a visit / Request a pickup" form on your website, no sign-in needed; the
  office accepts it (S1).
- **Money:** a price looked up from a table (by zone, weight, distance, customer contract or item) (S6); a rule that
  stops work for a customer on credit hold or over a limit, or a release past what a contract has left (S10); card
  payment on the doorstep or by a pay link (S15); a counter receipt (S14); "under warranty" and "callback within 30
  days" worked out by themselves so the bill comes out at no charge (S16).
- **Stock:** parts from the van even when the job has a staff approval (S12); a transfer that also puts stock in at the
  other warehouse (S12); boxes on the receiving, shipping, counting and payment records, and links from your orders to
  your own records such as contracts (S8); sell by the case, stock by the each (S7); lot and serial numbers (S9); a
  back-order list (S11).
- **One thing makes the next:** a job raises a purchase order, a return raises a credit, a contract release raises a
  sales order, a job raises its return visit (S13); a maintenance plan raises next visit by itself, a truck is flagged
  when it passes its service mileage (S17); the customer gets a message when something happens (S18).

**Already designed or being built elsewhere, so not redesigned here:** totals beside a time clock, actual hours, parts
with cost, time-and-materials billing, totals of only some stages (FAB-GAPS-3); totals of totals (ROLLUPS-S1); a
Gantt timeline (TIMELINE-VIEW-S1); a move that waits for a linked record (CROSS-RECORD-RULES-S1); shifts and days off
(SHIFTS-S1); lines onto an invoice (X5-DOCGEN-2); no-charge and percent-off rules (BILLING-RULES-S1); a linked record
moving with it (LINKED-STEP-MOVE-S1); list search (LIST-SEARCH-1); customer approve/upload/sign links (X14).

**Two things only you can decide (§4):** the distributor freeze (R2, `current-plan.md:6`) parks units, returns, drop
ship and "no new distributor features"; four blocks here are distributor-only and wait for you to lift it. And a public
form on the internet (S1) is a new kind of door into the system.

## 1. Corrections found while grounding in code

1. **Credit hold on the built-in sale order already works** (dist S05 is the wrong probe). First-party Confirm refuses a
   customer on hold or over the limit: `packages/postgres-provider/src/receivables-capability-executor.ts:103-112`
   (`customerOnHold`, `creditLimitExceeded`), reading `party_credit_limit` / `party_credit_hold` at `:118-123`. S05's
   rule is redundant there; the real gap is a credit rule on a record type the owner built (a Job, a Shipment): S10.
2. **"One match rule per booking" is the schema, not a drafter limit:** a hold binding has one `resourceEligibility`
   (`packages/canonical-model/src/booking-binding-schema.ts:18-31`, read singular at `booking.ts:430`); a second
   declare is refused because `t.current` is set (`packages/customization/src/booking-rules.ts:521-522`). Numbers are
   refused because the candidate field must be text or choice (`packages/canonical-model/src/booking.ts:318-323`).
3. **"Mine" needs the link shown as a column**, and the list shows 16 columns (`packages/customization/src/apply/
   shared.ts:71`; check at `apply/list-view.ts:453-459`); "mine" must be a to-one link whose target is a worker account
   (`list-view.ts:447-452`). Both are filter rules, not authorization: nothing about who may read the row depends on them.
4. The workflow runner is **off** for real companies (`docs/design-notes/X42-RUNNER-ON.md:23`); every block that acts
   on a date or by itself (S17, S18) waits for X42 S5. Date and condition triggers already exist in the workflow
   vocabulary (`packages/canonical-model/src/schemas.ts:3624`, `:3705`).
5. PORTAL-KIOSK's create form (`addCustomerPortalForm`, PR #238 §3.2) is for **enrolled, named contacts only**
   ("no anonymous intake", its door D3, `PORTAL-KIOSK.md:904-906` on `packet/PORTAL-KIOSK-DESIGN`). A first-time customer booking from a website is not covered: S1.

## 2. The blocks

Format per block: serves (H handyman, D distribution, L logistics; R rental, F fabrication also use it) · patch kind ·
compiler / runtime / SQL · Critical · migration · size · depends on · form + drafter · discovery steps it flips.
"Rung" = a new reader rung (an older runtime refuses the release by name).

### S1 · Public request form (book or request online) — H L D (R F)
- **Kind:** `addCustomerPortalForm` gains `audience: 'public'` (PORTAL-KIOSK's member; `'contact'` stays the default),
  plus optional `preferredWindow: { dateField, fromField?, toField? }` (time of day from S4).
- **What it does:** a link the owner puts on a website creates one record (Service request, Shipment request) in its
  landing state; the visitor types name, phone, e-mail, address and the owner's chosen fields. **No customer is created
  or matched automatically** (matching would disclose who is a customer); staff press *Accept* (an ordinary move) and
  link or create the customer. No diary slot is shown or held (it would disclose the diary); a preferred window is data.
- **Compiler:** all PORTAL-KIOSK P4 refusals (no workflow trigger on the landing state, no unique field as input, no
  posting create); in addition no link input at all and no files beyond 4 images (anonymous). **SQL:** a writer on
  PORTAL-KIOSK's `north_star_portal` role with a public, per-form rate limit and a proof-of-work/turnstile token;
  append-only `public_form_submissions` (digest, form, created record, IP hash, day). **Critical:** permissions (new
  unauthenticated door). **Migration:** 1. **Size L.** **Depends:** PORTAL-KIOSK G0 + P4 merged.
- **Form:** "Let customers request online" on a record type (fields to ask, landing state, link to copy). **Drafter:**
  choice over record types with a create and a lifecycle. **Flips:** H06 (`invalid` → accepted, compiles; re-pointed
  from `declareCustomerLink request` to the real member), L18 (same).

### S2 · Match rules: several, any-of, at least — H L (R F)
- **Kind:** `declareResourceEligibility` revision: `conditions` (1-4, all must hold) replaces the single condition;
  each condition gains `match: 'equals' | 'anyOf' | 'atLeast' | 'atMost'`. `anyOf` = the work's choice is one of the
  candidate's **multi-select or child rows** (a technician's skills as rows; X18's advisory form becomes enforceable);
  `atLeast/atMost` compare a decimal/quantity of the same unit (truck max load ≥ trip load; `related` source reads a
  trip total from ROLLUPS-S1).
- **Compiler:** `booking-binding-schema.ts:18-31` becomes an array; `booking.ts:318-323` admits decimal/quantity for the
  two order matches; the rows form needs a child relation with `joinEligibility: 'query'` (`booking.ts:277`). **Runtime:**
  the availability query and the named-admission check AND the conditions (one SQL predicate each); the hold re-checks
  at confirm. Rungs: operation + query (`BOOKING_ELIGIBILITY_*_READER`, `booking.ts:61-62`). **Critical:** bookings.
  **Migration:** none. **Size M.** **Depends:** none (ROLLUPS-S1 for a total as the compared value).
- **Form:** "Who can be booked" gains *Add another rule* and the match choice. **Drafter:** the eligibility choice
  catalog lists number fields. **Flips:** H10b (`Choose an offered hold…` → accepted, compiles), L28b (`Choose comparable
  fields…` → accepted, compiles); new H10c (technician with "washer, dryer" rows matches a "dryer" job).

### S3 · "Mine" without a column, and through one link — H L (R F)
- **Kind:** `saveListView` filter `mine: { relationId, through?: relationId }`. `through` = one to-one link on the
  listed type whose target has the worker link (Stop → Trip → Driver).
- **Compiler:** drop the "show the link as a column first" rule (`list-view.ts:453-459`): the filter compiles to a
  relation predicate, not a column. `through` reuses G16-LINKED-READS (built, `docs/design-notes/G16-LINKED-READS.md`):
  the join runs in the reader's company and the hop's target must be readable by the viewer, else the view is empty
  (never a wider read). **Runtime:** one join in the list query. **SQL:** none. **Critical:** yes (a linked read: company
  isolation), no money. **Migration:** none. Query rung. **Size S-M.** **Depends:** none.
- **Form:** the list "Show only mine" picker lists worker links and "worker of the linked {Trip}". **Drafter:** same
  catalog. **Flips:** H15 (`CUSTOMIZE_LIST_VIEW_INVALID … column first` → accepted, compiles), H15b (no longer needed;
  re-pointed to assert the 16-column list still filters), L34b (`Only a link to your workers…` → accepted, compiles).

### S4 · Time-of-day field type — L H D (R)
- **Kind:** `addField` `type: 'timeOfDay'` (minutes 0-1439, shown in the company's 12/24 h setting, no zone: it is a
  wall-clock time at the place). **Compiler:** a new logical type in `CUSTOM_FIELD_TYPES`
  (`packages/customization/src/patch.ts:103-114`) and the canonical field type; compares and sorts like a number;
  `timeOfDay − timeOfDay` = a duration. **Runtime/SQL:** stored as `smallint` with a check; materializer mapping
  (`module-storage-materializer.ts`, Critical pathspec, no logic change). **Critical:** pathspec only. **Migration:**
  none (release storage). Rung: field reader. **Size S.** **Form/drafter:** one more type in *Add a field*.
- **Flips:** L04 (`field.type: Invalid option…` → accepted, compiles); used by S1 and S5.

### S5 · The day's route: order, windows, travel, load — L H D (R)
- **Kind:** new `declareRoute` on a stop-like record type: `groupBy` (a to-one link: Trip; or a booked resource + day:
  the technician's jobs), `address`, `sequence` (a whole-number field the block writes), `window: {from, to}` (date-time
  or S4 time of day), `serviceMinutes?`, `load?` (a quantity field, with a capacity read through `groupBy`), `eta?` (a
  date-time field it writes), `speed` (km/h the owner sets, default 50).
- **What it does:** a *Propose order* button on the group (humanRequired) orders the stops: nearest-next from the start
  address, then a window-repair pass; straight-line distance from the stored pins (`packages/postgres-provider/src/
  address-storage.ts:91`) × 1.3 ÷ speed. It shows the order, ETAs, late stops and load against capacity **before**
  writing; *Apply* writes sequence and ETA through the generic update (each record's lock and revision; a stale stop
  refuses the batch). The dispatch board and "My jobs" sort by sequence and show travel minutes between bars. No
  booking hold is moved (a route never changes a diary); a road-distance provider is a later connector (outbound, no
  customer data beyond addresses: owner Q4).
- **Compiler:** a new member (route catalog); runtime: a pure ordering function + a batch update. **Critical:** no (no
  money, no booking, no permission; writes two fields under the record's own update permission). **Migration:** none.
  **Size L.** **Depends:** S4 (windows), S3 (my day). **Form:** "Plan routes" on a record type with an address.
  **Drafter:** choice over types with an address and a to-one group link. **Flips:** L39 (`proposeRoute` unsupported →
  `declareRoute` accepted, compiles), H14 (re-pointed from `addTravelEstimate`; accepted, compiles).

### S6 · Look up a price, and bill a usage — L H D (R F)
- **Kind A:** `addDerivedValue` kind `lookup`: "take *field* from the *Rate* record (a type the owner built, or the
  built-in price list) whose keys match": up to 3 keys, each `equals` (zone pair, customer, item, contract) or `band`
  (weight from/to, distance from/to); effective dates optional; tie → highest `priority` field, else refuse "two rates
  match". **Frozen:** the value is stored and taken at a named move (default: create; G15's "frozen with its evidence":
  the matched rate's ID and revision are stored beside it), never re-priced on read. A missing match leaves it empty and
  the named move refuses "No rate for Zone A → Zone C, 1,200 kg".
- **Kind B:** `bindRatePlan` `source.kind: 'usage'` (`fieldId`: a quantity/decimal on the billed record or a total from
  ROLLUPS-S1: miles, stops, pieces) beside `agreedInterval` / `bookingPossession`
  (`packages/customization/src/billing-binding.ts:75-80`); and up to 3 plans per record (lifts L13b, `apply/billing-
  binding.ts:247`), each with its own drafts.
- **Compiler:** lookup keys type-checked (band = two ordered numbers of one unit); the rate type's read permission is
  required for the writer, and the stored copy is what readers see (no read of the rate table at view). **Runtime:**
  one indexed query at the move. **Critical:** money. **Migration:** none. Operation rung. **Size L.**
  **Depends:** S16 (shared derived-value expression files, serial), BILLING-RULES-S1 merged (billing-binding files).
- **Form:** *Add a value* → "Look up from a table". **Drafter:** catalog of rate-like types (types with a money field).
  **Flips:** L15 (`addRateTable` → `lookup` accepted, compiles), L14 and L13b (accepted, compile), H28b
  (`addPriceFromItem` → lookup on the item price list), C11/P05 (agreement price, after S8's link).

### S7 · Units of measure — D (L H R F)
- **Reuse:** X39-UNITS (accepted design on main, `docs/design-notes/X39-UNITS.md:148-160`): slice 1 (save a measured
  quantity), slice 2 is **the** Customize block (declare a unit catalogue and quantity-entry groups, by form and
  drafter), slice 3 binds the built-in PO/SO/receipt/shipment. Plus G4-S1's exact decimal on the built-in item (PR #155).
- **Critical:** stock. **Migration:** 1 (X39 slice 1). **Size L.** **Depends:** owner lifts R2 for UNITS (Q1).
- **Flips:** M05b (`Add these fields…` → accepted, compiles, via G4-S1), M06 (`declareUnitConversion` → X39 member).

### S8 · Side fields and links on built-in records — D L (H R F)
- **Reuse + extend:** G4-S1/S2 (PR #155, built 2026-11-29 but never merged; re-cut from main) admits scalar fields and
  source links on item, location, party, PO and SO headers. Extend to the records the audit hit, refused today at
  `packages/customization/src/apply/shared.ts:96-106` (tier B): **goods receipt, shipment, stock count, payment, price
  list, and the PO/SO lines**, as a **side record**: a one-to-one table keyed by the built-in row, written by the
  generic update only, never read or written by the capability (plan §10.6 holds: the capability still reads its record
  "as a whole", and the side row is not part of it). Links from a built-in header to an owner-built record (order →
  contract, payment → till session) are optional side-record links (`apply/link.ts:53` lifted for these targets).
- **Compiler:** a side entity per built-in target, admitted in `CUSTOMIZABLE_FIRST_PARTY_ENTITY_LOCALS`'s neighbour
  list (`packages/canonical-model/src/layout.ts:14-20`); forms, detail and lists join it. **SQL:** materialized side
  tables (`module-storage-materializer.ts`, Critical), RLS like the parent. **Critical:** yes (first-party storage).
  **Migration:** release storage only; none numbered. **Size L.** **Depends:** G4-S1/S2 re-cut.
- **Form/drafter:** unchanged; built-ins appear in the record picker. **Flips:** P06, I01, K05, M12, S02, M07-M09 (as
  plain fields until S9), L02 (`Add these fields…` → accepted, compiles), C05, P04, K04, L69 (link refusal → accepted).
- **Order-to-contract is S8 + S6 + S10, not a block of its own:** the order links to the agreement (S8), its line
  price looks up the agreement line (S6), a release past "remaining" is refused (S10).

### S9 · Lot and serial numbers — D (L R F)
- **Kind:** `declareStockTracking` on the item type: `none | lot | serial`, with expiry optional; a `lot` input on
  receipt, shipment, count and `declareLineStock` lines for tracked items (required; serial = quantity 1, unique per
  item). **Kernel:** stock-dimension set v2 = (legal entity, item, location, lot) by ADR-0016's own versioning; earlier
  movements read `unspecified` (ADR-0016 §"`unspecified` is a member"). Balances, reservations and counts split by lot.
- **Critical:** stock, kernel (`inventory-posting-service.ts`, `stock-serializer.ts`). **Migration:** 1. **Size L.**
  **Depends:** S8 (lines take inputs), S7 (quantity per unit). Owner Q1 (R2). **Flips:** M11 (`declareStockDimension`
  → real member), M07-M09 (lot as a dimension).

### S10 · Limit rules: credit and "what is left" — H L D (R F)
- **Kind:** new `addLimitRule` on a record type: `when` (create, or named moves), `amount` (a money field or total of
  this record), `limit` one of: `{ credit: partyLinkId }` (the party's credit hold, and limit − open receivable balance,
  the same reads as first-party Confirm, `receivables-capability-executor.ts:118-123`), or `{ remaining: linkId, total }`
  (a total on the linked record, e.g. agreement Remaining). Refusals in one sentence, reusing first-party words.
- **Compiler:** the rule binds to the named moves (today a rule must bind create and update,
  `packages/canonical-model/src/formula-validation-bindings.ts:744`); the limit is read through one link (G16) in the
  writer's company. **Runtime:** the move locks the linked parent (agreement or party credit row) before reading, so two
  releases cannot both pass (FAB-GAPS-3 §3's filtered-total lock). **Critical:** money. **Migration:** 1 (a definer
  read of the party's open balance for owner-built types; RLS-safe). **Size M-L.** **Depends:** CROSS-RECORD-RULES-S1
  (move-bound rule plumbing), S8 (links on built-ins), ROLLUPS-S1 (remaining as a total).
- **Form:** "Stop when over a limit". **Drafter:** limit catalog. **Flips:** C10 (`Choose a visible field…` → accepted,
  compiles), new H47 (Job refused Start for a customer on hold), S05 re-pointed to first-party Confirm (§1.1).

### S11 · Open quantity and the back-order list — D (L R)
- **Kind:** `addDerivedValue` kind `remaining` on a line: ordered − progressed, where progressed is the first-party
  shipped/received progress (sale and purchase lines) or a ROLLUPS total (owner-built). Lists gain the filter "has
  remaining" and the column. **No lifecycle states are added to a built-in machine:** S03 stays refused (capabilities
  read the machine) with the new words "Use the Back orders list; built-in stages are fixed".
- **Critical:** no (displayed). **Migration:** none. Query rung. **Size M.** **Depends:** S8 (line side fields), R2 (Q1).
  **Flips:** S06 (list of lines with remaining), S03 (refusal text changes).

### S12 · Line stock beside an approval; put in at a second place — H D L (R F)
- **Kind:** `declareLineStock` (CUSTOMIZE-FORMS-1 form + drafter): (a) admit a machine with an approval move. Today
  `foreignMover` refuses it (`packages/customization/src/apply/line-stock.ts:262-264`, text at `:83`); an approval only
  gates a **staff** move, so a slip's take/return still runs on the record's own moves. Rule: no take, return or slip
  state change while an approval is pending on the record (the slip waits). (b) `putIn: { locationLinkId }`: the same
  slip posts a take at From and a put-in at To in one posting (a transfer).
- **Critical:** stock (posts through the existing kernel; no kernel change). **Migration:** none. **Size M.**
  **Depends:** CUSTOMIZE-FORMS-1, FAB-GAPS-3 F5 (same files: serial). **Flips:** H25 (`…moved by an approval…` →
  accepted, compiles), S08, new I04b (To warehouse balance rises).

### S13 · Raise any record: built-in targets and the same type — H D L (R F)
- **Kind:** `declareDocumentGeneration` `create` (CUSTOMIZE-FORMS-2 form + drafter): (a) the target may be a built-in
  PO, SO or customer credit, created **through its own create operation** with header and lines mapped field to field
  (never a posting, an issue or a confirm: the record lands in Draft); (b) the source may be a built-in header (SO line
  → PO for drop ship); (c) source = target is allowed with a back link (return visit). Today refused at
  `packages/canonical-model/src/document-generation.ts:323-331` and `:338-339`.
- **Critical:** money (draft documents of record), permissions (the button needs the target's create permission).
  **Migration:** none. **Size L.** **Depends:** X5-DOCGEN-2 merged (same file), S8 (back links on built-ins); drop ship
  and returns wait for R2 (Q1); the H and L uses do not. **Flips:** H27, H29, S09, S10, S11, P08, L68 (refusal → accepted).

### S14 · Receipt document kind — D H (R)
- **Kind:** `addDocumentTemplateRevision` `documentKind: 'receipt'` (enum at `packages/canonical-model/src/document-
  template-schema.ts:18-25`), narrow layout (till width), printable from a payment or counter sale. **Critical:** no.
  **Migration:** none. **Size S.** **Flips:** K01 (`documentKind: Invalid option…` → accepted, compiles).

### S15 · Card payment on site and by pay link — H D L (R F)
- **Reuse:** X15 (design on main, slice 1 built: `db/migrations/0117_hosted_card_collection.sql:51-70`, binding read at
  `:162`). New member `declareCardCollection` on an owner-built receivable (`declareOpenItem` type): the receipt type,
  the apply operation and the *Take card* button (staff hosted page on the technician's phone; or a pay link). Form +
  drafter. **Critical:** money. **Migration:** none (0117). **Size M-L.** **Depends:** X15 slice 1 on main.
- **Flips:** H39, K02, L65 (`declareCardCollection` unsupported → accepted, compiles).

### S16 · Condition values: warranty, callback, if-then — H D L (R F)
- **Kind:** `addDerivedValue` expression kind `condition`: `if (compare) then a else b`, compare = `=, ≠, <, ≤` over
  two fields or a field and a value, `and`/`or` up to 4 terms, through one link (G16). Examples: *Under warranty* =
  Appliance.Warranty end ≥ Job.Opened; *Callback* = Opened − Original job.Finished ≤ 30 days; *No charge* = Under
  warranty or Callback. BILLING-RULES-S1's no-charge rule then reads *No charge* (it does not change).
- **Compiler:** a new `value.expression.kind` (the list refused at H31). **Critical:** no by itself; yes when a billing
  rule reads it (BILLING-RULES controls apply). **Migration:** none. Operation rung. **Size M.** **Depends:** none;
  serial before S6. **Flips:** H31 (`Invalid discriminator value…` → accepted, compiles); H30 closes with BILLING-RULES.

### S17 · Repeat and due: plans that raise the next record — H D L (R F)
- **Kind:** new `declareRecurrence` on a plan type: `trigger` = `{ every: n days|weeks|months, from: dateField }` or
  `{ when: condition (S16) }` (odometer ≥ next due; on hand ≤ reorder point); `raise` = an S13 generation; `then`
  advances the date field by the interval (or a named move). **Runtime:** X4 triggers (`scheduledOnField`,
  `conditionOnRecord`, `schemas.ts:3624`, `:3705`) on the workflow runner; one occurrence per (plan, due date): a unique
  key in `recurrence_occurrences`, so a retry or a double fire raises once.
- **Critical:** yes (creates records; a raised Job may book). **Migration:** 1. **Size L.** **Depends:** X42 S5
  (runner on), S13, S16. **Form:** "Repeat" on a record type. **Drafter:** choice draft. **Flips:** H42, C12, L55, I05.

### S18 · Customer messages by type — H D L (R F)
- **Kind:** new `declareCustomerMessage`: `on` (move into a state, N days before a date field, a link issued),
  template (fields the record discloses through X14's `customer_disclose_*`), channel from the party's preference,
  per-party opt-out, quiet hours. Sends through an outbox; delivery is X16 (connector, not on main).
- **Critical:** yes (sends outside the company; consent). **Migration:** 1 (outbox, opt-out). **Size L.** **Depends:**
  X16 delivery design, X42 runner. **Flips:** H44, N01, L47; the "no member sends a message" check flips.

### S19 · Approval on a built-in move — D (all)
- S04 applies and then fails compile with `COMPILER_PERMISSION_EVALUATOR_UNBOUND`
  (`packages/compiler/src/conformance.ts:2163`) for `sales_order_approve_confirm_order`, while P02 on the PO compiles.
  Find why the SO approval permission gets no evaluator; fix and test both. **Critical:** permissions. **Size S.**
  **Flips:** S04 (compile refuses → compiles).

## 3. Not designed here, and why

- **Driver and technician pay** (L51): payroll is a money and identity one-way door; it needs its own design, after
  SHIFTS and FAB-GAPS-3 F4 give hours. **Statements** (L64, D F08): X38-STATEMENTS (main) + REPORTS-HOME (#34).
  **One invoice per customer per month** (L63): X5 slice 3 (gathering). **Signing on the driver's phone** (L44c): X14
  family. **Photos before Finish** (H19, L45): CROSS-RECORD-RULES. **Hours of service** (L52): ROLLUPS date-time windows.

## 4. Owner questions (each has a recommendation)

1. **R2 freeze.** S7, S9, S11, S19 serve only the distributor (S14 mostly); S12-b and S13's drop-ship/returns uses are R2's
   parked RETURNS and SPECIAL-ORDER + DROP-SHIP. *Recommend lifting R2 for these as Customize blocks*, after the
   H and L blocks; until then they stay designed, not built.
2. **Public form (S1):** an unauthenticated door. *Recommend* yes, with no automatic customer match, no diary shown,
   per-form rate limit, staff Accept.
3. **Frozen lookup (S6):** *recommend* the price is taken once at a named move and never re-read.
4. **Route distances (S5):** *recommend* straight line × 1.3 now; a road-distance connector later (addresses leave).

## 5. Slice plan

Ordered by how many of the three target businesses a block unblocks, then by what each owner hits first. **Parallel**
= its own files and no migration; **serial** = shares a file, a rung family or a migration slot with the slice named.

| # | Block | Biz | Size | Critical | Mig. | Depends on | Runs |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | S3 "mine" | H L | S-M | yes (isolation) | — | — | **parallel** |
| 2 | S2 match rules | H L | M | yes (bookings) | — | — | **parallel** |
| 3 | S4 time of day | L H D | S | pathspec | — | — | serial before S8 (field apply, materializer) |
| 4 | S16 condition values | H D L | M | no | — | — | serial before S6 (derived-value files) |
| 5 | S12 stock beside approval + put-in | H D L | M | yes (stock) | — | CUSTOMIZE-FORMS-1 | serial with FAB-GAPS-3 F5 |
| 6 | S15 card member | H D L | M-L | yes (money) | — | X15 S1 | **parallel** |
| 7 | S13 raise any record | H D L | L | yes (money) | — | X5-DOCGEN-2 | serial after X5-DOCGEN-2 |
| 8 | S8 side fields + links | D L H | L | yes (storage) | — | G4 re-cut | serial after S4 |
| 9 | S6 lookup + usage | L H D | L | yes (money) | — | S16, BILLING-RULES-S1 | serial after S16 |
| 10 | S10 limit rules | H L D | M-L | yes (money) | 1 | S8, CROSS-RECORD-S1, ROLLUPS-S1 | serial after S8 |
| 11 | S1 public request | H L D | L | yes (permissions) | 1 | PORTAL-KIOSK G0+P4; Q2 | serial with PORTAL-KIOSK |
| 12 | S5 day route | L H D | L | no | — | S3, S4 | **parallel** (new files) |
| 13 | S17 repeat and due | H D L | L | yes | 1 | X42 S5, S13, S16 | serial after S13 |
| 14 | S18 customer messages | H D L | L | yes (consent) | 1 | X16, X42 | serial after S17 (runner) |
| 15 | S19 approval on built-in | D | S | yes (permissions) | — | Q1 | **parallel** |
| 16 | S14 receipt kind | D H | S | no | — | Q1 | **parallel** |
| 17 | S11 back orders | D | M | no | — | S8; Q1 | serial after S8 |
| 18 | S7 units (X39) | D | L | yes (stock) | 1 | Q1 | serial before S9 |
| 19 | S9 lot and serial | D | L | yes (kernel) | 1 | S7, S8; Q1 | serial last (kernel) |

What each owner hits first: **handyman** S3, S2, S12, S16, S15, S1, S17; **logistics** S4, S3, S2, S6, S5, S1, S15;
**distribution** S8, S10, S13, S12, then the R2 set (S19, S14, S11, S7, S9). Rows 1, 2, 6, 12, 15, 16 can start at once
in separate worktrees. Migrations are renumbered at merge (`scripts/renumber-migrations.mjs`).

**Test it yourself after slices 1-4 (under ten minutes).** Customize a Job with a Technician link (worker), skill rows
and area on Technician, a Stop with a Trip link and Trip → Driver, a Place with *Opens* (time of day), and *Under
warranty* on Job (condition). Publish. Signed in as a technician, "My jobs" shows only theirs with the Technician column
hidden; booking a "dryer, North" job offers only technicians with a dryer row who cover North; a 13-ton trip refuses a
10-ton truck; *Opens 07:00* sorts before *09:30*; a job on an appliance under warranty shows *Under warranty: Yes*.

## 6. One-way doors

S1 (an unauthenticated entry), S8's side-table shape, S9's dimension set v2, S10's credit read, S15 and S17's stored
member shapes close at the first tenant (ADR-0066). None closes before it; pre-tenant, a refused storage change is a
re-baseline.
