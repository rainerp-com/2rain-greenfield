# SMALLEST-CAPABILITY-SET · the fewest reusable capabilities for 80% of target applications

Design only, no product code. Base `origin/claude/batch-240` `3071170a5`. Branch `packet/SMALLEST-CAPABILITY-SET`.
In-flight branches read 2026-12-18 (heads in §4.1).

**What exists today.** 66 Customize change kinds (`packages/customization/src/patch.ts:722-789`, 65 kinds + `changeSet`).
60 of them have an AI-drafter entry. The other 6 carry dated exceptions (`ai-draft-kinds.ts:580-620`). Five discovery
records walk real businesses through the real parser, apply path and compiler: `test/unit/{rental-customize,fab-project,
handyman,dist,logistics}-discovery.test.ts`, audited in `docs/execution/audits/*-GAPS.md`. The protected engines that
already exist: booking (`apply/booking-*.ts`), stock (`apply/line-stock.ts`, `item-flow.ts`, `structure.ts`), billing
(`apply/billing-binding.ts`, `apply/document-generation.ts`), posting (`apply/open-item-posting.ts`, `document-tax.ts`,
`ledger-cost-object.ts`), sandboxed workflow bodies (`workflow-draft.ts`, `sandbox.ts`), reports (`report-pivot.ts`).
**What is missing.** The kinds are mostly **one shape per business case**. Each has its own source enum and its own
refusals, so they do not combine. For example, `bindRatePlan` bills only `agreedInterval|bookingPossession`
(`billing-binding.ts:77-79`). Derived values have no conditional (H31). An approval on a record forbids stock on it
(H25, S08). There is no messaging anywhere (H44). Built-in records cannot be linked to (C05, L69).
**Smallest generic slice (this packet).** Nine capabilities (§1). Every kind is mapped onto them (§2). 40 requirements
are scored (§3): 6 buildable today with zero platform code, 5 more JSON-only. Once the 14 in-flight packets land, 28
are unlocked. With five more packets (§4.2), all 40 are covered on paper (38 firm). §5 lists what to stop building.
**Follow-ups left listed:** route optimisation and travel time (CONNECTED tier), hours-of-service law, payroll, card
acquiring (connector), and a time-of-day field type.

## 1. The capability set

Each capability is defined by what an owner supplies (in), what the platform produces (out), and the protected engine
that alone writes the consequence. Relationships and permissions are not separate capabilities. Every capability
reads its source **through a declared link** (path operands, linked steps, back links). Every capability acts **as a
published operation under the actor's grant**. Making relationships a tenth capability would duplicate both.

| # | Capability | In (owner/AI supplies) | Out | Protected engine it calls |
|---|---|---|---|---|
| C1 | **Calculations** | one typed expression: fields, paths along links, totals over lines/linked records, if/else, min/max, dates and durations, lookup in an owner table, units, explicit rounding | a stored or displayed value, a condition, or an input slot of C2-C7 | compiler binder (`derived-value.ts`, `formula-validation*.ts`); posted amounts are frozen at issue |
| C2 | **Document from source** (create, bill, collect) | a source (one record, its lines, or every open billable record of N types for a party and period), a target type, field/line map, quantity and price as C1 expressions | a draft record or invoice lines, each source billed once and freed on void | docgen executor (`docgen-capability-executor.ts`, `docgen-collect.ts`); open-item poster for the invoice |
| C3 | **Resource allocation over time** | any record as a resource (capacity, calendar, blocks, attributes); any record/line allocates a range; eligibility as C1 conditions | holds/confirmations, conflict refusal, first available, board rows | booking engine (`apply/booking-slot.ts`, exact set, eligibility, blocks) |
| C4 | **Inventory use by any document** | which lines take, receive, hold or plan stock; when (move, line, button); costing; entered unit; lot/serial dimension | reservations, slips, receipts, costed issues, planning figures | inventory posting kernel (`inventory-posting-service.ts`, Critical) |
| C5 | **Posting rules for owner documents** | on a named step: Dr/Cr by **account role**, amount as C1, optional party, dimension, open item | balanced journal, open item, mirror reversal | ledger kernel (`posting-kernel-guarantees.md`); roles resolved by company designation |
| C6 | **Rules: triggers and actions** | trigger (transition, field change, date relative to a field, condition true, engine fact) + ordered actions that are published operations (create-from, move linked record, allocate, reserve, set field, request approval, send message) + guards | atomic or step-wise run, replay-safe, audited | workflow runtime (`workflows.ts` triggers), linked-step runner, `guardMove` |
| C7 | **Sandboxed logic** | a pure TypeScript function with typed inputs/outputs and examples | a value usable wherever C1 is accepted; never a write | compile sandbox (`sandbox.ts`); no posting or approval authority |
| C8 | **Reporting by dimension** | measures (C1), dimensions (field, link, cost object, period), filters | pivot, statement, profitability, metric card | report gateway (`report-pivot.ts`), ledger reads (`ledger_read_cost_object_pl`) |
| C9 | **Party communication and requests** | a message template + recipient path; a request link that creates a draft record | message sent on a C6 action; a customer-created draft for staff review | communication-delivery family (plan §5.9.1); customer links (`customer-link.ts`) |

Why nine and not fewer. The question for each one was whether its engine can be reached through another
capability's engine. It cannot. Booking, inventory, ledger, message delivery and the sandbox are each a separate
trusted writer (plan §5.9.1 families: scheduling, inventory posting, ledger posting, communication delivery).
Billing is **not** a separate capability. It is C2 with an invoice target plus C1 prices plus C5 posting.
`BILLABLE-SOURCES-1` already builds it as a `collect` target of `declareDocumentGeneration`. Rate plans become a C1
price over a C2 quantity. Why not more. Every other request in the five audits splits into these nine plus the record
foundation (the decomposition rule in plan §5.13).

## 2. Capability by capability: today, collapsed kinds, missing

The **record foundation** is not a business capability. It stays as it is, and every capability uses it.
- Records and fields: `addRecordType`, `addField`, `addChoice`, `addDateTimeField`, `addAddressField`,
  `addDocumentField`, `addUploadCategory`, `addLineTable`, `addLink`.
- Lifecycle: `declareLifecycle`, `extendLifecycle`, `requireApproval`.
- Screens and views: `arrangeLayout`, `addLayoutRevision`, `addPresentationRevision`, `addPopupActionRevision`,
  `saveListView`, `addBoardViewRevision`, `addCalendarViewRevision`, `addMapPlacement`, `addMapViewRevision`,
  `addTimelineViewRevision`.
- Templates, links and signatures: `addRecordTemplateBindingRevision`, `addDocumentTemplateRevision`,
  `retireDocumentTemplate`, `declareCustomerLink`, `amendSignatureConsent`, `retireSignatureSlot`.
- Permissions and grouping: `narrowPermission`, `unNarrowPermission`, `changeSet`.

That is 31 kinds. The other 35 collapse into the nine capabilities (`guardMove` is counted under C1, `requireApproval` under the foundation).

**C1 Calculations.** *Today:*
- `addDerivedValue` v6 has field, value, literal, arithmetic (add/subtract/multiply/divide), duration, shift and path
  operands (`derived-value.ts:82-112`).
- Totals take `where` and `stages` filters and a time-entries source (`derived-value.ts:171-178`).
- `addValidation` handles literal checks and transition guards (X3). `addCalculatedDisplayField` gives display-only
  values.

*Collapses:* `addDerivedValue`, `addCalculatedDisplayField`, `addValidation`, `guardMove` (its condition), and the
pricing triple that BILLING-RULES-REDO-1 adds to `addDerivedValue`.

*Missing (exact refusals):*
- No conditional: "expression kind must be field|value|decimalLiteral|arithmetic|duration|shift|path" (H31).
- No total of a total (B09). No two-hop total (B10).
- No total over a value of stored fields: "A derived total reads a total or another derived total" (L42d).
- Currency is fixed per field (L42c, C07b).
- No lookup table or rate band: `addRateTable` unsupported (L15).
- No running "as of now" value: `addRunningChargeColumn` unsupported (S34).

*In flight:* UNIVERSAL-CALCULATIONS-1 (charter `lane-briefs/L25.md`, no branch) covers if/else, lookups and dependency
order.

**C2 Document from source.** *Today:* `declareDocumentGeneration` supports `create` (once or each press, per line,
with a back link) and `bill` (`document-generation.ts:62-97`). `declareLineFill` fills lines from a linked record.

*Collapses:* `declareDocumentGeneration`, `declareLineFill`, `bindRatePlan`, `addRatePlanVersion` (the plan becomes a
C1 price table that C2 reads).

*Missing:*
- Gathering onto one invoice is refused (`apply/document-generation.ts:318`, L63).
- Billing quantity sources are fixed (H38, B26, L14).
- A record type cannot raise a record of its own type (H29).
- A built-in record cannot be a source, and a built-in target cannot carry a back link (S09-S11, L68, H27).
- A second binding on a type is refused: "Changing a binding is not available yet" (L13b).
- Billing and create-from collide on one invoice type (L62, duplicate permission).

*In flight:*
- DOCUMENT-FROM-SOURCE-1 `d4e355f`: built-in sales/purchase order target, shortfall-only lines.
- BILLABLE-SOURCES-1 `9257630`: a `collect` target with 8 sources, quantity from a field or a duration, price from a
  field or a linked field. No screen form or drafter yet.
- AI-BUILDER-PARITY-1 `084c077`: drafter `billMapping`.

**C3 Resource allocation.** *Today:* bookable resources, named slots, classes, blocks (Down), eligibility, exact sets,
slot tasks, state limits and resource rows (S12b, S13, S14, H08-H12, L23-L29b).

*Collapses:* `declareBookableResource`, `declareBookingSlot`, `addBookingSlotTasks`, `declareBookingClass`,
`declareResourceBlock`, `declareResourceEligibility`, `limitBookingStates`, `declareBookingSet`,
`addCalendarResourceRowsRevision`, `addTimeEntries`, `setTimeClockRules`, `addWorkLog`. Time and work capture are
the "done" end of an allocation.

*Missing:*
- Only one eligibility rule per hold (H10b).
- No numeric comparison (L28b).
- No availability calendar: `declareAvailability` unsupported (L30).
- No travel time (H14).

*In flight:* RESOURCE-ALLOCATION-1 (charter L28, no branch) covers calendars, capacity, first available and
filter-based skills.

**C4 Inventory use.** *Today:* `declareLineStock` (button; quantity or moving-average cost), receive on a lifecycle
(`apply/lifecycle-receive.ts`), `declareItemFlow` for planning, and `declareStructure` for multi-level lists.

*Collapses:* `declareLineStock`, `declareItemFlow`, `declareStructure`, and `declareLifecycle.receiveStock`.

*Missing:*
- Stock on a move or per line: "coming soon" (`apply/line-stock.ts:89`). Moves that wait for stock (`:93`).
- Stock on a record that also has an approval (H25, H25b, S08).
- Lot or serial dimension (M07-M11). Selling unit (M06).
- Fields on stock documents held as a whole by a platform capability (`CUSTOMIZE_TARGET_IN_TIER_B_DEPENDENCY_SET`,
  M07-M09, S02, P06).

*In flight:*
- CUSTOM-RESERVATION-SOURCE-1 `88ae97b` (WIP): hold and release on moves.
- INVENTORY-FOR-CUSTOM-APPS-1 `e4ebe3a`: entered units on receipt, `withCost` in both drafters. Lot and serial are
  not built.

**C5 Posting rules.** *Today:* `declareOpenItemPosting` posts open items with roles, with the refund carve-out
(`apply/open-item-posting.ts:83-91`). `declareDocumentTax`, `declareJournalCostObject` and `declareDocumentMatch`
also exist.

*Collapses:* `declareOpenItem`, `declareOpenItemPosting`, `declareOpenItemApplication`, `declareOpenItemCarryIn`,
`declareDocumentTax`, `declareJournalCostObject`, `declareDocumentMatch`.

*Missing:*
- A non-open-item posting such as driver pay, accruals or internal charges: `declarePayRule` unsupported (L51).
- A posting amount from a calculation.
- An invoice that is not a declared receivable refuses billing (B24).

*In flight:* POSTING-RULES-1 (charter L30, no branch).

**C6 Rules: triggers and actions.** *Today:*
- `saveWorkflow` supports five triggers (`workflow-trigger-events.ts:155-200`). Its body is a TypeScript function
  that calls `query`, `operation`, `requestApproval`, `waitForEvent` and `sleep` (`workflow-draft.ts:48-55`).
- Only the AI drafts the body. The Customize screen reviews it but cannot author it (`customize-screen.ts:1308-1356`).
- `addLinkedStep` covers Hand over and Return. LINKED-MOVE-REDO-1 adds a move of the linked record (BUILT).
- `guardMove` holds a move until a linked record is ready.

*Collapses:* `saveWorkflow` (its trigger and action list), `addLinkedStep`, `guardMove`, and `requireApproval` (as an
action).

*Missing:*
- Recurrence: `declareRecurrence` unsupported (H42). Reorder: `addReorderTrigger` unsupported (I05).
  Expiry: `addDateTrigger` unsupported (C12). Due by meter: `declareDueTrigger` unsupported (L55).
- `requireFilesForMove` unsupported (H19). POD before Complete compiles but is JSON-only (L45).

*In flight:* WORKFLOW-ACTIONS-1 (charter L27): one rule shape that the screen and the drafter both author. Its
charter says "no messaging" (that is C9).

**C7 Sandboxed logic.** *Today:* the sandbox exists only for workflow bodies and isolated compiles (`sandbox.ts:16-20`).

*Collapses:* the computational half of `saveWorkflow`.

*Missing:* a pure function block that can be used where C1 is. *In flight:* SANDBOXED-LOGIC-1 (charter L26), which
must STOP if determinism cannot be proven.

**C8 Reporting by dimension.** *Today:* `addReportRevision` (grouped v4 pivot, link groups: `report-pivot.ts:15-27`),
`addMeasureRevision`, `addMetricCard`, and a cost object on journals.

*Collapses:* `addReportRevision`, `addMeasureRevision`, `addMetricCard`.

*Missing:* `declareStatement` unsupported (L64). F08 (statements) is not shipped. There is no period comparison.

*In flight:* JOB-PROFITABILITY-1 `a210bf4`: record P&L with migration 0184. Its statements part is not built.

**C9 Party communication and requests.** *Today:* customer links can only view, decide, submit files or sign
(`declareCustomerLink`). Nothing in the vocabulary sends a message (handyman check beside H44).

*Collapses:* nothing yet. It widens `declareCustomerLink` with a `request` purpose and adds a send-message action to
the C6 rule.

*Missing:*
- `declareCustomerMessage` unsupported (H44, N01, L47).
- `purpose.kind must be view|decide|submitFiles|sign` (H06, L18).
- `declareCardCollection` unsupported (H39, K02, L65); that is a connector.

*In flight:* none. **This is the only capability with no owner.**

## 3. Forty requirements, scored

Column **Today** has three values:
- **Yes**: zero platform code; screen form or drafter.
- **JSON**: accepted and compiles, but has no form or drafter entry. The owner cannot do it.
- **No**: refused or unsupported.

Column **Unlocked by** names the capability, then the packet (in flight, or §4.2 P1-P5). Steps are from the discovery
tests.

| # | Industry | Requirement | Today | Step | Unlocked by |
|---|---|---|---|---|---|
| 1 | Rental | Weekend rate, minimum 2 days, 10% customer discount | No | L15, H31 | C1+C2: UNIVERSAL-CALCULATIONS-1 (if, min, lookup) + **P3** |
| 2 | Rental | Bill actual possession, out to back | Yes | S17 | - |
| 3 | Rental | Unit marked Down cannot be booked | Yes | S12b | - |
| 4 | Rental | Check-in work order returns the unit | JSON | S42 | C6: AI-BUILDER-PARITY-1 |
| 5 | Rental | Inspection raises a repair order | Yes | S36 | - |
| 6 | Rental | Repair parts and hours on the same rental invoice | JSON | S36b, B26 | C2: BILLABLE-SOURCES-1 (+ form/drafter) |
| 7 | Rental | Running charge on the On-rent list | No | S34 | C1: UNIVERSAL-CALCULATIONS-1 (as-of-now value) |
| 8 | Rental | Hold consumables for a rental order's lines | No | (L11 brief) | C4: CUSTOM-RESERVATION-SOURCE-1 |
| 9 | Repair | Technician dispatch by skill **and** area | No | H10b | C3: RESOURCE-ALLOCATION-1 |
| 10 | Repair | Labour (clocked hours × rate) + materials invoice | No | H37, H38 | C2: BILLABLE-SOURCES-1 (duration quantity) |
| 11 | Repair | Warranty or callback job billed at no charge | No | H30, H31 | C1: BILLING-RULES-REDO-1 (no-charge field) |
| 12 | Repair | Parts off the van, with cost, on an approved job | No | H25, H25b | C4: **P1** (approval composes with stock) |
| 13 | Repair | Photos required before Finish | No | H19 (L45 JSON) | C6: WORKFLOW-ACTIONS-1 guard authoring |
| 14 | Repair | Maintenance plan creates the next visit | No | H42 | C6+C2: WORKFLOW-ACTIONS-1 (date trigger → create) |
| 15 | Repair | Appointment reminder and review request | No | H44 | C9: **P4** |
| 16 | Repair | Customer books online (creates a draft job) | No | H06 | C9: **P4** |
| 17 | Repair | Callback job raised from the original job | No | H29 | C2: **P2** (same-type target) |
| 18 | Repair | Estimate approved by the customer | JSON | H23 | C6: AI-BUILDER-PARITY-1 |
| 19 | Repair | Customer signs on site | JSON | H33, H34 | C6: AI-BUILDER-PARITY-1 (+ retire exception) |
| 20 | Distribution | Low stock raises a purchase order | No | I05 | C6+C2: WORKFLOW-ACTIONS-1 + DOCUMENT-FROM-SOURCE-1 |
| 21 | Distribution | Sell by the case, stock by the each | No | M06 | C4: **P5** (receipt side: INVENTORY-FOR-CUSTOM-APPS-1) |
| 22 | Distribution | Lot numbers on receipt, shipment and count | No | M07-M11 | C4: **P5** |
| 23 | Distribution | Release price taken from the blanket agreement | No | C11, P05 | C1+C2: BILLABLE-SOURCES-1 linked price + **P2** (link to built-in) |
| 24 | Distribution | Agreement expires on its end date | No | C12 | C6: WORKFLOW-ACTIONS-1 |
| 25 | Distribution | Customer return puts stock back and raises a credit | No | S08, S09 | C4+C2+C5: **P1** + **P2** + POSTING-RULES-1 |
| 26 | Distribution | Drop ship: sale order line raises a purchase order | No | S10 | C2: **P2** (built-in source) |
| 27 | Distribution | "Shipped" and "back ordered" customer messages | No | N01 | C9: **P4** |
| 28 | Distribution | Blanket agreement committed and remaining totals | Yes | C04, C08 | - |
| 29 | Logistics | One consolidated monthly freight invoice | No | L63 | C2: BILLABLE-SOURCES-1 (`collect` + period) |
| 30 | Logistics | Zone and weight-break rate table | No | L15 | C1: UNIVERSAL-CALCULATIONS-1 lookup + **P3** |
| 31 | Logistics | Fuel surcharge = linehaul × percent | Yes | L42b | - |
| 32 | Logistics | Shipment total = linehaul + fuel + accessorials | No | L42c, L42d | C1: UNIVERSAL-CALCULATIONS-1 |
| 33 | Logistics | Last stop delivered marks the shipment Delivered | No | L46 | C6: LINKED-MOVE-REDO-1 |
| 34 | Logistics | Driver days off block dispatch | No | L30 | C3: RESOURCE-ALLOCATION-1 |
| 35 | Logistics | Driver pay per mile and per stop, to payables | No | L51 | C1+C5: POSTING-RULES-1 |
| 36 | Logistics | Odometer reaches service interval: open a shop order | No | L55 | C6: WORKFLOW-ACTIONS-1 (condition → create) |
| 37 | Fabrication | Time-and-materials project billing | No | B26 | C2: BILLABLE-SOURCES-1 |
| 38 | Fabrication | Project cost of issued material vs plan | JSON/No | B15, B16 | C4+C8: INVENTORY-FOR-CUSTOM-APPS-1 + JOB-PROFITABILITY-1 |
| 39 | Fabrication | Project material cost rolled up over phases | No | B09, B10 | C1: UNIVERSAL-CALCULATIONS-1 |
| 40 | Fabrication | Bay booked by a phase | Yes | B22b | - |

Two more requirements are Yes today: customer view and tracking link (L17, S24), and staff quote approval (S10, B03).
They are not counted, to keep the table at 40.

**Tally.**
- Today, within the 40 rows: 6 Yes (2, 3, 5, 28, 31, 40), 5 JSON (4, 6, 18, 19, and 38 in part), 29 No.
- After the 14 in-flight packets land, if each meets its charter: 28 of 40 (the 6 Yes plus 4, 6-11, 13, 14, 18-20,
  24, 29, 32-39 except 38's statements part).
- After P1-P5: the remaining 12 (1, 12, 15-17, 21-23, 25-27, 30) are covered, so 40 of 40 on paper.
- 38 are firm. Two rows carry a risk. Row 13 holds only if the guard gets a file-count operand, which
  WORKFLOW-ACTIONS-1 does not chart (fold it into C1). Row 38 depends on JOB-PROFITABILITY-1 finishing its
  statements part.
- Not in the 40 (follow-ups): travel time (H14), route optimiser (L39), hours of service (L52), card on site (H39),
  time-of-day field (L04).

## 4. Ordered build list

### 4.1 In flight: finish order (do not duplicate)

The order is set by how many rows of §3 each packet unlocks, and by dependency.
1. **UNIVERSAL-CALCULATIONS-1**. No branch. Rows 1, 7, 30, 32, 39. It is an input to 2, 3 and 7 below.
   **Start it first.**
2. **BILLABLE-SOURCES-1** (`9257630`). Rows 6, 10, 29, 37. Owed: the screen form and drafter (§5 rule).
3. **WORKFLOW-ACTIONS-1**. No branch. Rows 13, 14, 20, 24, 36. It must give `saveWorkflow` a visual author. Today
   only the AI can write a body, which is the parity gap in reverse.
4. **RESOURCE-ALLOCATION-1**. No branch. Rows 9, 34.
5. **POSTING-RULES-1**. No branch. Rows 25 (part) and 35.
6. LINKED-MOVE-REDO-1 (`8859de0`, BUILT; row 33).
7. BILLING-RULES-REDO-1 (`a046751`, BUILT; row 11).
8. DOCUMENT-FROM-SOURCE-1 (`d4e355f`; row 20). Owed: PostgreSQL test and controls.
9. CUSTOM-RESERVATION-SOURCE-1 (`88ae97b`, WIP; row 8).
10. INVENTORY-FOR-CUSTOM-APPS-1 (`e4ebe3a`; rows 21 receipt side, 38).
11. AI-BUILDER-PARITY-1 (`084c077`; rows 4, 18, 19).
12. JOB-PROFITABILITY-1 (`a210bf4`; row 38).
13. SANDBOXED-LOGIC-1 (no row needs it in the 40; keep it as the EXTENSION tier and do not prioritise).
14. COMBINED-BUSINESS-1 (`fd4b289`; it measures, it unlocks nothing).

### 4.2 Five new packets that unlock the most remaining requirements

Ranked by rows unlocked that no in-flight packet covers. Each one widens an existing kind. None adds a kind except P4,
which adds one action to the C6 rule shape.

**P1 APPROVAL-COMPOSES-1** (C4 × lifecycle). Unlocks rows 12 and 25, plus S04 (sale order approval) and S08.
- Outcome: a record with `requireApproval` can also take, hold or return stock, because approval becomes a gate on a
  move and no longer co-owns the lifecycle.
- Widens `declareLineStock` and `requireApproval`. Removes the refusal "lifecycle is also moved by an approval"
  (`apply/line-stock.ts:84-85`).
- Engine: inventory kernel unchanged. The slip is still made only by the draft step, and the approval is checked in
  the same transaction.
- Controls: an unapproved record cannot issue; a replayed approval issues once; a revoked approver is refused.
- Lease: `apply/line-stock.ts`, `apply/approval.ts`, compiler admission. No migration.
- Size M. Must wait for CUSTOM-RESERVATION-SOURCE-1 (same files).

**P2 BUILTIN-LINKS-1** (foundation × C2). Unlocks rows 17, 23, 25 and 26, plus C05, P04, K04, H27, L68 and L69.
- Outcome: an owner type can link to a built-in sales order, purchase order or payment. A built-in record can be the
  source of document from source. A type can raise its own type.
- Widens `addLink` (target built-in; the link is stored on the owner side only) and `declareDocumentGeneration`
  (source built-in, self target).
- Engine: the built-in definition stays untouched, and the link column lives on the tenant table. Removes "links on
  built-in record types are not supported yet" and "Job cannot raise itself".
- Controls: link to another company's record refused; a self-raise loop refused at compile.
- Lease: `apply/link.ts`, `apply/document-generation.ts`, `packages/domain/src/*/definition.ts` (minimal).
- Size L. Must wait for DOCUMENT-FROM-SOURCE-1 (same member).

**P3 RATED-SOURCES-1** (C1 into C2; collapses `bindRatePlan`). Unlocks rows 1 and 30, plus L14 (odometer miles) and
L13b (a second rate sheet).
- Outcome: a rate plan is a C1 price expression (a band lookup in an owner rate table) evaluated per billable source
  of a `collect` target.
- The quantity is any C1 value: a duration, a meter delta, clocked hours or possession. `bindRatePlan` stays readable
  and is drafted as `collect` from then on.
- Engine: the billing reader and the open-item poster are unchanged. The price is frozen at issue and rounded once,
  half-even.
- Controls: a band edge is billed once; a re-press does not double-bill; a changed table does not reprice an issued
  invoice.
- Lease: `apply/billing-binding.ts`, `docgen-collect.ts`, the drafter catalog.
- Size L. Must wait for BILLABLE-SOURCES-1 and UNIVERSAL-CALCULATIONS-1.

**P4 PARTY-MESSAGES-1** (C9). Unlocks rows 15, 16 and 27, plus L18 and L47.
- Outcome: a C6 rule action "send message" (a template plus a recipient path to a party's contact) through one
  delivery connector. A customer link gets a `request` purpose that creates a draft record staff review.
- Widens `declareCustomerLink` (purpose `request`) and the WORKFLOW-ACTIONS-1 action list.
- Engine: the communication-delivery family (plan §5.9.1) is outbound only, rate-limited, and audited per message.
  A request link creates drafts only, never a confirmed record.
- Controls: no message to a party outside the company; a replayed rule sends once; a request link cannot set a
  protected field.
- Lease: `customer-link.ts`, a new delivery adapter behind a connector seam.
- Size L. Must wait for WORKFLOW-ACTIONS-1. STOP at design if a real provider credential is needed (secrets rule).

**P5 STOCK-DIMENSIONS-1** (C4). Unlocks rows 21 and 22, plus M07-M09, M11 and the appliance serial on a job.
- Outcome: a lot or serial dimension and a selling unit on every stock document, built-in and owner-built, captured
  by the same line-stock binding.
- Widens `declareLineStock` (dimension) and `declareLifecycle.receiveStock`. It also turns
  `CUSTOMIZE_TARGET_IN_TIER_B_DEPENDENCY_SET` into a declared extension point for these fields only.
- Engine: the inventory kernel keys balances by dimension, and availability counts per dimension.
- Controls: issue from the wrong lot refused; a serial issued twice refused; unit conversion exact and never rounded
  twice.
- Lease: Critical (`inventory-posting-service.ts`, `stock-serializer.ts`), so a read is owed. Migration likely.
- Size L. Must wait for INVENTORY-FOR-CUSTOM-APPS-1.

The order is P1 then P2 (the cheapest per row, and P2 is foundation), then P3, P4 and P5. P1, P4 and P5 share no files
and can run in parallel once their predecessors land. P2 and P3 both touch `apply/document-generation.ts`, so they
run one after the other.

## 5. What to STOP building

Rule: **no new change kind whose source, quantity, price or trigger is a closed enum of business cases.** Each of
those becomes a C1 expression or a C6 trigger.

1. **New source enums on `bindRatePlan`** (`agreedInterval|bookingPossession` plus a third and a fourth). Stop. The
   quantity is a C1 value of a C2 source (P3).
2. **Single-purpose trigger kinds**: `addReorderTrigger`, `addDateTrigger`, `declareDueTrigger`, `declareRecurrence`,
   `requireFilesForMove`. Each is one C6 trigger plus one action. Do not add any of them.
3. **Single-purpose totals**: `addIssuedCostTotal`, `addActualHoursTotal`, `addRunningChargeColumn`. Each is a C1
   expression over an existing source.
4. **Bespoke pricing fields** beyond BILLING-RULES-REDO-1's triple. Header or customer percent, tiers and conditional
   discounts go into C1, not new keys on `pricing`.
5. **Hand-over/Return-only linked steps.** Every new linked effect is a published operation inside a C6 action list.
   LINKED-MOVE-REDO-1 is the last widening of `addLinkedStep` as its own member.
6. **Members that land JSON-only.** No member merges without its screen form and its drafter entry from one shared
   catalog (`targets.ts`). The six dated exceptions stay frozen, and BILLABLE-SOURCES-1's `collect` must not become
   a seventh.
7. **AI-only authoring.** The reverse also counts as a gap: `saveWorkflow` bodies that only the AI can write.
   WORKFLOW-ACTIONS-1's rule shape must be visually editable.
8. **"Coming soon" refusals that block combination.** Approval with stock, billing beside create-from (L62) and a
   second binding (L13b) are each a defect of composition, not a missing feature. They are fixed as such (P1, P3),
   never by a new option.
9. **Industry nouns in runtime code.** Rental, repair, freight and lot names stay in tests and examples (brief rule).
