# RENTAL-CUSTOMIZE-GAPS · the rental + repair business built only through Customize

Gap discovery, 2026-12-06, from `origin/main` `ec5e1a62`. Owner ruling: the rental walkthrough must be self-built in Customize, not shipped as a first-party rental definition. **No product code changed.** The record is `test/unit/rental-customize-discovery.test.ts` (40 steps, passes; the next-to-last case compiles every accepted patch in the isolated worker, the last compiles the S18 and S22 binding probes). Each step was run through the real parser (`parseCustomizationPatch`), the real apply path (`applyCustomizationPatches`, with the publish-time link check on) and the real compile. A refused step is asserted with its **exact current text**, so the packet that adds the member flips one assertion in that file and one row here.

Step IDs (S01...) are the test's. "Drafter" = the AI drafter's registry (`packages/customization/src/ai-draft-kinds.ts`, `DRAFTER_KINDS`; two-stage drafter chooses kinds, then drafts them).

## What this says in plain language

A rental owner can build, in Customize today: the customer fields, sites, the equipment/truck/crew record types, a rental order with a Quote → Approved → Reserved → Out → Returned → Invoiced lifecycle and lines, staff approval of the quote, the rate plan's *shape*, a receivable invoice that posts to the ledger, a quote document and a read-only customer link, a POD upload category for staff, and a dispatch calendar with one dot per job. All of that compiles together.

The owner **cannot** make the dispatch loop work, and the money loop only by agreed dates. Five things are missing, and they are the same five things the other four businesses need:

1. **No way to say "this record is a bookable thing with its own diary" or "this job needs these slots".** The only booking member is a *class* reservation (interchangeable units, assigned later). There is no named unit/truck/technician slot, so no exact set (X17) and no unit-level "Down blocks booking".
2. **A rate plan is wired by agreed dates only.** Since BILLING-BINDINGS 1a, `bindRatePlan` binds a plan to the order's customer, currency and agreed start and end, quotes it, and with `drafts` adds a person-confirmed Generate charges action (and its record-page Task, so the owner can put it on the command bar). Two gaps remain: reading booking possession (slice 1b), and binding onto an invoice type created in an earlier change (the planner refuses relaxing its Name; bind in the same change for now).
3. **The customer can only *look*.** Approve/decline (X14-S3), customer upload (X14-S2) and signing (X14-S4) are not authorable. S3 is built and unmerged; S2 and S4 are not.
4. **No viewer-bound or status-filtered list.** "My jobs" and "On rent" are both refused because a tenant-built list declares no filters. X6-W5 shipped the mechanism and says so in its own record: "Customize cannot make one."
5. **A record cannot create another record.** Inspection → repair order, and repair lines landing on the same invoice, have no member (X5 document generation).

S04 is closed by CUSTOMIZE-LINK-LATER: an optional link can be added to a record type the owner built (records created before it keep it empty and cannot be given it yet; a required one is refused).

## Step table

Businesses: **R** rental+repair, **F** fabrication, **D** distribution, **L** logistics, **H** handyman. Size: S ≤ 1 day-ish, M one slice, L a vertical. "Accepted" means parse + apply + compile.

| Step | Patch kind | Accepted? | Refusal / gap (exact text where refused) · cite | Needed by | Size | Suggested packet | Drafter |
|---|---|---|---|---|---|---|---|
| S01 Customer billing terms | `addField` on party | yes | party is in `CUSTOMIZABLE_FIRST_PARTY_ENTITY_LOCALS` (`canonical-model/src/layout.ts:14`) | all | - | - | yes |
| S02 Customer/site address | `addAddressField` | yes | - | all | - | - | yes |
| S03 Site record, customer + contact links, address | `addRecordType` + `addLink` + `addAddressField` (one change set) | yes | links must ride with the type's creation | all | - | - | yes |
| S04 A link added later | `addLink` on a published type | yes (optional) | CUSTOMIZE-LINK-LATER: a later link must be optional; required is refused (`a required link on a published record type`); first-party types and published line tables stay refused. Records created before the link keep it empty and cannot be given it yet (owed: set an optional link on an existing record, a generic update-path packet) | all | - | CUSTOMIZE-LINK-LATER (built) | yes |
| S05 Equipment type, unit, truck, crew | `addRecordType` + `addLink` | yes | no field type says "this is a bookable resource" | all | - | - | yes |
| S07 Rental order + requested start/end | `addRecordType`, `addDateTimeField`, `addLink` | yes | first field must be text; 24-field cap (`patch.ts:212`) | all | - | - | yes |
| S08 Lifecycle Quote→Invoiced | `declareLifecycle` | yes | six states, five moves; 12-state cap | all | - | - | yes |
| S09 Lines | `addLineTable` | yes | - | all | - | - | yes |
| S10 Staff approves the quote | `requireApproval` | yes | - | R F D H | - | - | yes |
| S11 Equipment units as a bookable *class* | `declareBookingClass` (type → units, owner = order) | yes | class reservation only (G19): "reserve a quantity, assign units later" (`ai-draft-kinds.ts:181`, `booking-class.ts`) | R F D L H | - | - | yes |
| S12 Technicians (party Worker) as a class | `declareBookingClass` | yes | party already has a Worker role (X6-W2); the staff-account link is made by the identity process, not Customize (S15) | R F D L H | - | - | yes |
| S12b Unit "Down" blocks booking | `declareResourceBlock` | **yes** (BOOKING-SLOT-2) | Accepted once a role books the unit: the rental order books Equipment tracked, then the block on Status = Down (test D row S12b; Status made required, since a block offers only a required choice) | R F D L H | M | with BOOKING-SLOT | yes |
| S13 Named-unit slot: unit / truck / technician diaries | `declareBookableResource` + `declareBookingSlot` (one change set) | yes | **BOOKING-SLOT-1** (2026-12-06): scheduled role, Hold / Confirm / Cancel; the first role on a resource mints its availability read, received only by roles with every permission (`packages/customization/src/booking-slot.ts`). Tracked hand-over/return and role retirement are slice 2 | R F D L H | - | BOOKING-SLOT slices 2-5 | yes |
| S14 Exact set (X17): unit + truck + tech together | `declareBookingSet` | **yes (X17-S4b1)** | Scheduled roles of one owner held, confirmed and cancelled together through the X17-S3 writer, with three distinct permissions and a person confirming each action; a tracked role (the handed-over unit) is refused in plain words (owner ruling; Owed O2). `docs/execution/packets/X17-S4B1.md` | R F D L H | M | closed | yes |
| S15 Link a sign-in to a technician (X6) | **none exists** | **no** | `This version does not support patch kind "declareStaffLink".` By design: an owner-audited identity action, not a release member (`docs/design-notes/X6-WORKERS.md`, "Account and record") | R F D L H | - (not a Customize gap) | - | no |
| S16 Rate plan structure | `addRatePlanVersion` | yes | structure only (`patch.ts:443-451`) | R F D L H | - | - | yes |
| S17 Rate plan billed from booking possession | `bindRatePlan` with `source: bookingPossession` | **yes** (BILLING-BINDINGS-1B2) | Accepted on the tracked Unit role (S12b): the plan bills each hand-over to its return through the owner bookings read, the plan's unit `each`. A scheduled role, another unit or a quantity field beside possession is refused in words (R6, R7). Not kept in the test: S18/S22 bind the interval plan on the same type (one binding per type) | R L H (D F partly) | - | - | **no** (same exception) |
| S18 Quote over the agreed start and end | `bindRatePlan` (quote only) | yes | BILLING-BINDINGS 1a: a dedicated quote grant and query on the order, the three person-confirmed price actions and the terms field; compiles on top of the walkthrough (the test's last case). One binding per record type until the rebind design | R H D | - | - | **no** (dated exception until slice 2, `DRAFTER_EXCEPTIONS.bindRatePlan`) |
| S19 Invoice type, lifecycle, lines, customer link | `addRecordType`, `declareLifecycle`, `addLineTable`, `addLink` | yes | - | all | - | - | yes |
| S20 Invoice is a receivable open item | `declareOpenItem` | yes | counterparty can be the first-party party | all | - | - | yes |
| S21 Open item posts to the ledger | `declareOpenItemPosting` | yes | needs a document-date field declared on the open item (refused otherwise: `A live issuing type with a document date is required.`) | all | - | - | yes |
| S22 "Generate charges" drafts invoice lines from the plan | `bindRatePlan` with `drafts` | **yes** | Accepted and compiled (BILLING-BINDINGS-1B). The invoice was created in an earlier change (S19); the binding's relaxing of its Name and Line number is planned as `relaxNotNull` (`DROP NOT NULL`: stored values kept, nothing else about the column may move), no longer refused. Binding in the change that creates the invoice compiles too (`apps/api/scripts/examples/service-billing.json`, PostgreSQL `billing-binding-button`) | R D L H (F after X8) | S | BILLING-BINDINGS | **no** (same exception) |
| S23 Quote document template | `addDocumentTemplateRevision` | yes | the plan's pointer is made at activation | R F D L H | - | - | **no** (named exception, `ai-draft-kinds.ts:395`) |
| S24 Customer **view** link on the quote | `declareCustomerLink` (view) | yes | the owner-facing target list offers it only with a `recipientScope` contact link and a company-scoped header query (`targets.ts:463-476`) | R F D L H | - | - | yes |
| S25 Customer **approve / decline** on the quote | `declareCustomerLink` (decide) | yes | WALKTHROUGH-SETUP-1: the customer has its own step (Quote -(staff approves)-> Sent -(customer)-> Accepted / Declined; Accepted -> Reserved), the decide link names Accept and Decline, and it compiles with S08 + S10 in the walkthrough. | R F D H | - | - | no (drafter offers View only; owed by S3) |
| S26 Staff POD upload category | `addDocumentField` + `addUploadCategory` | yes | internal only | R D L H | - | - | yes |
| S27a Customer-visible POD category | `addUploadCategory` (customer) | yes | WALKTHROUGH-SETUP-1: the customer-visible category is declared with S26 and the files field lists it with room for both counts (10); compiles in the walkthrough. | R D L H | - | - | no |
| S27 Customer uploads POD / delivery request via link | `declareCustomerLink` (submitFiles) | yes | WALKTHROUGH-SETUP-1: kept; the submitFiles link uses S27a's category and compiles in the walkthrough. | R D L H | - | - | no (drafter offers View only; owed by S2) |
| S28 Contract signature slot | `declareCustomerLink` (sign) | **no** | `purpose.kind: Invalid input: expected "view"`. Design only: `packet/X14-SIGN-DESIGN`, `docs/design-notes/X14-CONTRACT-SIGNING.md` §7 (adds `declareConsentText`, `addDocumentField{type:'signature'}`, `declareCustomerLink{purpose:'sign'}`; slice 4a, after S3) | R F D L H | L | X14-S4 (design merged first) | no |
| S29 Consent text | **none exists** | **no** | `This version does not support patch kind "declareConsentText".` (same design) | same | in S28 | X14-S4 | no |
| S30 Dispatch calendar, one dot per job | `addCalendarViewRevision` | yes | one start point per job | R F D L H | - | - | yes |
| S31 Dispatch calendar with a row per resource | `addCalendarResourceRowsRevision` | **yes (X17-S4a)** | A row per resource from the owner's declared unit roles, bars at the agreed hours on the business calendar; mints the booking-detail read (behind See {Owner} bookings) and one day list per resource type. `docs/execution/packets/X17-S4A.md` | R F D L H | M | closed | yes |
| S32 "My jobs" (viewer operand) | `saveListView` | **yes (LIST-FILTERS-1)** | Accepted through a link to the workers (`{field, viewer: 'linkedRecord'}`); a link to any other record type is refused in words. Reader rung 94 (provisional). `docs/execution/packets/LIST-FILTERS-1.md` | R F D L H | M | closed | yes |
| S33 "On rent" (status = Out) | `saveListView` | **yes (LIST-FILTERS-1)** | Accepted: a status or choice value is pinned by its ID or label; a value the field does not have is refused with the ones it has | R F D L H | S-M | closed | yes |
| S34 Running charge column on that view | **none exists** | **no** | `This version does not support patch kind "addRunningChargeColumn".` Needs the quote read model (S18) on a list | R H D | M | after BILLING-BINDINGS | no |
| S35 Return inspection + repair order types | `addRecordType` + `addLink` + `addLineTable` | yes | - | R F L H | - | - | yes |
| S36 Inspection raises a repair order; its lines bill on the same invoice | **none exists** | **no** | `This version does not support patch kind "declareDocumentGeneration".` X5 (job/quote to invoice) is named as lane D's block in `docs/design-notes/BILLING-SUPPLY-SEAM.md:14`; one plan drafts one document (`BILLING-1-s3b.md:14`, "one service per draft") | R F D L H | L | **X5-DOCGEN** | no |
| S40 Delivery work order type | `addRecordType` + `addLink` + `declareLifecycle` | yes | linked to the rental order; Open -> Completed -> Checked in | R F D L H | - | - | yes |
| S41 Completing the delivery hands the unit over (the order's tracked Unit goes Out) | `addLinkedStep` | yes, **hand-typed JSON only** | LINKED-STEP-S1. Acts on the booking's hand-over (S12b), it does not move the order's own lifecycle state to Out. No screen form; drafter owed (LINKED-STEP drafter) | R F D L H | - | LINKED-STEP drafter | no |
| S42 Unit checked in (Return) as a linked step | `addLinkedStep` (return op) | **yes (LINKED-STEP-S2)**, hand-typed JSON only | Accepted and compiles beside S41: Check in does Return on the order's tracked Unit booking, with no quantity (the engine returns what is out), recorded when the person confirms; already returned counts as done only if the review showed it. `docs/execution/packets/LINKED-STEP-S2.md`. No screen form; drafter owed (LINKED-STEP drafter) | R F L H | - | closed | no |

`saveWorkflow` (`patch.ts`, drafter `ai-draft-kinds.ts:372`) can in principle create a repair order from code, and was **not** exercised: it needs a code body and fixtures. It does not give the owner a no-code "create from" and does not solve the shared invoice. Treat it as an unproven escape hatch.

## Ordered shortest build list

Goal: the whole walkthrough authorable in Customize. Numbers are build order; items at the same level run in parallel because they share no mount chain (AGENTS.md §3).

**Already in flight or landed (do not restart):**
- X17-S1 calendar resource rows (runtime) and X17-S3 exact-set writer: **merged** (#194). The authoring members are still missing (items 3, 4).
- X6-W1/W2/W5 (link, Worker role, viewer-bound lists): **merged** (#193). Authoring is missing (item 4).
- **X14-S3** decide link: built on `packet/X14-CUSTOMER-LINKS-S3`, not merged. It adds `purpose.kind: 'decide'` with `approveOperationId` and `declineOperationId` to `declareCustomerLink`, two drafter choice fields (`customer-link.ts`), and the target catalog's `moves` list (`targets.ts`, `decisionMoves`). It flips S25 and the drafter column.
- **X14-S2** (customer-visible category + customer upload): not started on main.
- **X14 signing**: design only on `packet/X14-SIGN-DESIGN`; slice 4a depends on S3.
- **X17-S2** (My jobs): its runtime/mechanism is X6-W5 (merged); **what remains is the Customize filter**, item 4 below.

**Build list:**

1. **CUSTOMIZE-LINK-LATER** (M). Let `addLink` run on a published type. Do it first: every later step (booking owner, inspection → order, invoice → order) is an owner adding a link they forgot. Independent of everything else. Parallel with 2, 3, 5.
2. **BILLING-BINDINGS** (L, Critical-adjacent: billing reader rungs). One member family that attaches a plan to a record: evidence source (service-use query over booking possession), quote query, agreed interval, `drafts` target (Generate charges) and its line roles/tax codes. Slice 1a (interval, quote, drafts) flipped S18 and S22 (2026-12-06); 1b made S22 compile onto an invoice from an earlier change; 1b part 2 flipped S17 (possession on a tracked slot); S34 next. Needs nothing from booking authoring for the *interval* path; the possession path needs item 3. Parallel with 1, 3, 5.
3. **BOOKING-SLOT** (L). `declareBookableResource` + named-unit slot on an owner type, producing the hold/confirm/cancel operations the fixtures hand-write. Also unlocks S12b (resource block). Parallel with 1, 2, 5. Serializes with 4 and 6 (all mount booking). **Slice 1 landed (S13 accepted); slice 2 landed (S12b accepted).**
4. **X17-S4b exact set** (M, after 3): `declareBookingSet` (owner, ordered slot IDs, ≤ 16 patches per change set, 2-20 positions). Parallel with 5, 6 once 3 lands.
5. **X14-S3 merge** (S, in flight) then **X14-S2** (M). Parallel with everything; S2 shares `customer-link.ts` with S3, so after S3.
6. **X17-S4a views** (M, after 3 for the slots; filter part has no dependency): (a) calendar-resource-rows member with multiple slot sources and a span; (b) let `saveListView` take the viewer operand and a status value on a tenant list (S32, S33). Part (b) can start now, in parallel with 1-3.
7. **X5-DOCGEN** (L): create-from (inspection → repair order; job → invoice), plus a second source on the same invoice. After 2 (it supplies lines through the same supply seam). Flips S36.
8. **X14-S4 signing** (L, after S3 and the design merge): consent text, signature field, sign purpose. Parallel with 6-7.
9. **Drafter parity** (S, last of each packet): every member above ships its drafter registry entry in the same slice (the coverage test fails closed otherwise, `ai-draft-kinds.ts` header), plus the template builder (`addDocumentTemplateRevision`, exception since 2026-11-21, `ai-draft-kinds.ts:395`).

Shortest path to a **demonstrable rental walkthrough**: 1 ‖ 2 ‖ 3 ‖ 6(b) ‖ 5, then 4 and 6(a), then 7. Signing (8) can trail; the rest of the walkthrough works without it.

## Notes for the orchestrator

- Fixtures still hand-edit authored JSON for billing bindings and booking operations (`role-binding-fixture.ts:1-9`, `billing-drafts-fixture.ts:1-8`, `booking-rule-fixture.ts:104-150`). Each fixture is a ready-made oracle for the matching member's output: the new member should compile to exactly the hand-written bytes (the pattern `open-item-customize.test.ts` already uses).
- Equipment "Down" only blocks booking once item 3 exists; today the status choice is cosmetic to booking.
- This audit's customer-link, dispatch and signing rows depend on branches not on `main`; their text is asserted from the files on those branches and the main-side refusal in the test, so S25, S27 and S28 flip when X14-S3, S2 and S4 merge.
- Pre-existing, unrelated: `test/architecture/repository-hygiene.test.ts` case "matrix lock and legacy-process waits fail busy at their bounded deadline" fails on a clean checkout when run as root (the X6 packet notes the same).
