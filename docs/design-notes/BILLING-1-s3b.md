# BILLING-1 s3b: a period charge becomes invoice draft lines (gap G9)

Base: main c682adf1e plus G1-ENGINE-ROLE-BINDING 1672a3c6f. Critical (money), build mode (rule 24).
Rung: surface reader 65 (`BILLING_DRAFT_READER`). Migration 0082 (provisional; the branch file is 0080, the loader refuses gaps). No operation floor.

## 1. The general form (rule 17)
(a) A **charge supplier**: any billing enrollment (a billed record and its plan) drafts its due charges as
lines of a DECLARED receivable open-item type, through the open-item core, and keeps per occurrence how
much it has drafted (its coverage). The core issues, numbers, voids and fences; Billing never writes an
invoice row itself and never numbers one.
(b) Unchanged users: rental rent (time, advance or arrears), a subscription (a recurring fee), a service
contract (a fee plus a meter), any tenant record type G1 binds (agreements, lines, desks, rooms, care plans).
(c) Narrower on purpose: one service per draft; no manual adjustment operation (a person may add a line); no
credit for a negative difference (refused by name, s4a); no credit hold on Generate; no Customize member (G2).

## 2. Declaration
- Plan `bindings.drafts {generateOperationId, documentEntityId}` (optional; absent keeps every plan's bytes,
  digest and floor). Present: surface floor 65; older readers refuse by name (rule 13; rule 21c: no binary proof).
- Compile refusals (`BILLING_DRAFT_TARGET_INVALID`, `billingDraftProblem`): the target is not a bound open item,
  or is payable, or credit-side, or has no lines; the plan's customer role is not a required link to the
  counterparty's record type (a typed code can never be the counterparty); the header or line type has a
  required field or link the supplier does not write; the Generate operation is not an active registered
  `northstar.billing:capability.generate` effect reading back the plan's quote query, under a dedicated create
  grant on the header type (R4: a transition grant is a write too, so it counts as "held"). The currency is
  the plan's, written once at the draft's creation; a field that does not admit it refuses that insert.
- Hand edits are not refused by the type (finding 10, ruling): a person may ADD a line to a billing draft (an
  extra charge). It has no supplied row, never counts as coverage, and is visible and approved at issue. A
  supplied line edited or archived by hand, or on an archived draft, is stale for Generate (withdrawn and
  re-drafted) and refuses issue (section 5).

## 3. Stored shape (migration 0082; RLS forced, PUBLIC revoked, SECURITY DEFINER writers only)
- `billing_service_coverage` (tenant, env, company, service entity, service record, plan id) -> `revision`,
  `term_pins` (every pin a review of this service used), `pins_customer` (whom they were chosen for, fix 3).
- `billing_charge_sets`: one per Generate that drafted, withdrew or closed a cycle. Cycle end (null when none
  closed), plan id/version/digest, quote digest, document, supplements.
- `billing_charge_lines`: line record, component, occurrence, period [from, to), cents, currency, tax
  classification, the source fence {recordId, revision, cursor, parent?}. Its status is the supplied row's.
- Core (engine-neutral): `open_item_supplied_lines` (item, line, line revision, counterparty, currency,
  sources [{entityId, recordId, revision}], use fences [{binding, queryId, entityId, recordId, cursor}],
  issued_at, released_at). **Idempotence key** (fix 7): (company, supplier, [service, plan, component,
  occurrence, period end]) is unique among live DRAFT lines only, so a supplemental of an issued period or a
  re-draft after a void can be supplied. It lives once, on the supplied row: a billing line has no status of
  its own, so a second index there would count issued lines (the defect fix 7 names).

## 4. Generate charges (one transaction)
1. Prepare: the company is the billed record's STORED company, never an input. Input `{recordId, expectedRevision}`.
2. Lock (Q1): the coverage row is created if absent, then locked FOR UPDATE; only Generate reads coverage, under
   this lock (the quote read model stays stateless). Live coverage under a plan id the active release does not
   bind to the record type refuses `billing.coverageUnknown` when a drafted plan bills the same work (fix 6, BILLING-FOLLOWUPS-1; two bound plans keep their own coverage).
3. Review: the quote query through the gateway under the caller's grants, then the review against coverage:
   - the checkpoint is the latest live charge set's closed cycle end (the anchor when none). Live: a zero-line
     set, or one with a line not released. When no cycle closes after it, the review rates again the last
     cycle that closes at or before the CURRENT service end (the review instant when open-ended), or the
     anchor (fix 1): a void, a corrected return or a quantity change after the last cycle is still reviewed;
     a zero difference writes nothing, and a re-reviewed cycle is never a newly closed one;
   - `allocations` = per (component, occurrence) the cents of live lines. A DRAFT line whose fence (record
     revision, parent record ID and revision, G1 note b, and the evidence cursor, fix 2) no longer matches is
     stale and not counted; an ISSUED line always counts;
   - `termPins` = the coverage's pins when chosen for this customer; another customer starts with none, and
     refuses `billing.customerChanged` while an issued line is live (void first) (fix 3).
4. Refusals: any `differenceCents < 0` refuses the whole Generate (`billing.negativeDifference`, kept visible;
   never a negative line); a source or cursor that moved between the reads refuses `billing.sourceChanged`.
5. Core supply (header lock first): stale draft lines are withdrawn (archived, released). A live draft the
   service's lines name (lines being withdrawn included) takes the new lines only when its counterparty,
   currency and company equal the review's (fix 4); else a new draft header (counterparty = customer, currency = plan currency, company =
   the stored company, no number). One line per positive difference. Then the billed record and parent are
   held FOR SHARE at the reviewed revisions and the use cursor is compared through its registered fence.
6. After the receipt: the core's supplied rows, then Billing's charge set, lines and merged pins; the coverage
   revision is bumped only from the revision read under the lock (`billing.coverageChanged`). Nothing
   positive, nothing stale and no cycle closed: nothing is written ("nothing due").
7. **Labels and supplements** (finding 8): a difference fills the periods no live line of its occurrence
   covers, and carries THEIR label: a voided week is re-billed as its own period, never under the next line.
   With no uncovered period it corrects covered ones: a supplement of the issued documents among them
   (ADR-0083), on the open draft or a new one; an issued document is never reopened. A next-period line is not
   supplemental even when its cumulative amount absorbs a correction (disclosed).
   Time is searched for open periods from the service start, so a voided first week keeps its own label
   (BILLING-FOLLOWUPS-1). Beside the label each line stores the days its amount is for (`covers`, 0239;
   `runningCover`): the open days its total is split into, or every day of the total when it also corrects
   billed ones. Checks between plans read those days, never the label. The line's fence also keeps the quantity
   it was worked out for; a fence comparison ignores it.

## 5. The issue fence (open-item core, engine-neutral)
A line with no supplied row is issued as it stands (section 2). A supplied line refuses
`openItem.lineSourceChanged` when its row is released or issued, its line revision moved (INVOICE-WORDS-1: unless only its words were corrected, which its change documents show), the header's
counterparty or currency differ from the supplied ones, a source record moved revision or was archived (held
FOR SHARE), or a use cursor moved (compared through the registered service-use fence, ADR-0083 "lock and
compare the owner cursor"; fix 2). A supplied row still drafted on the item but outside the issued line set
refuses too, and issue marks exactly that set issued (fix 5). Void releases the item's supplied rows, so the
next Generate re-bills that coverage on current evidence under the ORIGINAL pins.

## 6. Term pins carried forward (s3a-ii-c review note 1: a FIX before anything is issued)
A review prices advance floor windows that open after its instant with the tables visible then. The pins of
every window a review priced are stored in the coverage and passed to every later review of the service, so a
table published in between can never re-price a window already billed. Pins are kept even when the line is
released (ADR-0083: "rate the reissue under the original pinned terms"), for the SAME customer (fix 3). Cost
(disclosed): a wrong price on a never-issued draft is not fixed by publishing a new table. Unchanged plans
without `drafts` keep reading no pins, so their bytes stay.

## 7. Worked numbers (CAD 30 a day, weekly invoices `fixedDays 7`, time in advance, keepPaidPeriod,
open-ended agreed interval from day 0 (Jun 10 2027, Edmonton); each measured with `reviewArrearsCharges`)
- **Day 0, Generate**: owed cycle [0,7); floor 7 days. Line L1 time `["time",band]`, period [0,7),
  210.00, fence (agreement r1). Draft D1 created, no number. Charge set CS1: no cycle (advance only).
- **Day 0, re-run** (keyed afresh too): 210.00 - 210.00 = 0.00 -> nothing written. Issue D1 -> FN-000001.
- **Day 7, Generate**: cycle [0,7) closed; owed [0,7) and [7,14) -> cumulative 420.00, allocated 210.00 ->
  L2 210.00, period [7,14), on a new draft D2 (D1 is issued, not open). CS2: cycle [0,7) -> checkpoint day 7.
- **Day 8, the agreement is returned and its end set to day 8 (r2)**: D2's L2 fence (r1) no longer matches.
  Issue D2 -> refused `openItem.lineSourceChanged` (the draft is fenced). The quote now counts L1 only.
- **Day 8, Generate (refresh)**: allocation 210.00 (L1 issued, kept); CS2 is not live (its line is stale), so
  the checkpoint is day 0 again; floor clipped to the agreed end, day 8 -> 240.00 -> difference 30.00. L2 is
  withdrawn, L3 30.00 period [7,8) joins D2. D2 issues as FN-000002 at 30.00. Total 240.00 = 8 x 30.00:
  nothing billed twice, no day lost.
- **Re-pricing prevented** (day pricing windows, CAD 40 from day 5 published on day 3): without pins the day-7
  review bills cumulative 510.00 (week one re-priced 230.00); with CS1's pins it bills 490.00 (210.00 + 280.00),
  so the difference is 280.00, not 300.00.
- **Arrears** (time in arrears): day 7 -> 210.00 [0,7), checkpoint 7; day 8 return -> [7,8) closes at the
  end -> 30.00; re-run -> nothing (the last cycle is reviewed again at zero).
- **Same block, other businesses**: a subscription (CAD 300 monthly fee in advance from Jun 10: 210.00 then
  +300.00 per month, one line per `["fee",start]` occurrence) and a service contract (an arrears fee plus a
  perCycle meter) draft through the identical path; their occurrences are per cycle, so the idempotence key
  is the occurrence itself. A periodMeter record carries ONE reading pair (finding 9, quote.ts): it bills the
  one cycle its readings bound; readings for a later cycle refuse by name. Per-cycle readings are later work.
- **The read's arrears service** (ended day 21, D1-D3 issued at 210.00): void D2 -> 210.00 again, [7,14), not a
  supplement; return corrected to day 17 -> refused (510.00 owed, 630.00 issued); quantity 1 to 2 -> +630.00
  linked to D1-D3; a corrected pickup in Booking fences the draft though the record did not move.

## 8. Owner rulings, where each holds
No negative lines (a negative refuses). Calculator rulings (timing, minimum term, held time, overrun once, meter
allowance, perCycle amount discounts) are unchanged; each cent is drafted once. Rulings 5/6: an opened cycle
once ISSUED stays whole (it keeps counting; a shortening refuses as negative); a stale DRAFT is re-drafted on
current evidence. Ruling 14 (one gap-free series per type and company, at issue): the core, pinned on PostgreSQL.

## 9. Rides along
- R1: Generate is registered at product assembly with an engines-manifest row (no import side effect).
- R2: two controls, the calculate version gate and the runtime refusal without a provider or fence.
- R4: the Generate grant check counts transitions as holders (above). R5: the prorate cliff in ADR-0083.
- Tax: no tax here. Each charge line keeps its component's `taxClassification`; TAX-2 maps it to a per-line
  tax code on the supplied line (the seam is the supply API's line record and the charge line row).

## 10. Silent-harm controls (rule 24.4)
Coverage subtraction (re-run doubles), stale-draft exclusion (edit doubles), the issue fence (fenced draft
issues), the parent record ID in the fence (re-parented line issues), stored company (company B billed into
A), carried pins (re-priced week), negative refusal (negative or dropped credit), checkpoint (lost cycle).

## 11. Design read applied (Fable for Mythos, PROCEED; orchestrator rulings)
1. Re-review the last cycle closing at or before the current service end (`reviewPeriodStart`; section 4.3).
2. The fence carries the evidence cursor; issue compares it through the registered service-use fence (4.3, 5).
3. Pins store their customer; another customer starts with none, or refuses while an issued line is live (4.3).
4. A draft is reused only for the same counterparty, currency and company (`reusableDraft`; 4.5).
5. Issue refuses a supplied draft row outside the issued line set and marks only that set (5).
6. Live coverage under a plan id the active release does not bind to the record type refuses `billing.coverageUnknown` when a drafted plan bills the same work (4.2).
7. The idempotence key is unique among live DRAFT lines only (3).
8. A released period is re-billed under its own label (4.7); ADR-0083 amended.
9. The periodMeter claim is narrowed to one cycle per reading pair (7).
10. Hand-added lines are allowed on a billing draft, never coverage, visible at issue (2).
Q1. Only Generate reads coverage, under the row lock; the row is created before it is locked (4.2).
