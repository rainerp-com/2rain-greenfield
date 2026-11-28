# BILLING-1 s3b: a period charge becomes invoice draft lines (gap G9)

Base: main c682adf1e plus G1-ENGINE-ROLE-BINDING 1672a3c6f. Critical (money), build mode (rule 24).
Rung: surface reader 65 (`BILLING_DRAFT_READER`). Migration 0082 (provisional). No operation floor.

## 1. The general form (rule 17)
(a) A **charge supplier**: any billing enrollment (a billed record and its plan) drafts its due charges as
lines of a DECLARED receivable open-item type, through the open-item core, and keeps per occurrence how
much it has drafted (its coverage). The core issues, numbers, voids and fences; Billing never writes an
invoice row itself and never numbers one.
(b) Unchanged users: rental rent (time, advance or arrears), a subscription (a recurring fee), a service
contract (a fee plus a meter), any tenant record type G1 binds (agreements, lines, desks, rooms, care plans).
(c) Narrower on purpose: one service per draft (no consolidation); no manual adjustment operation; no credit
for a negative difference (refused by name, s4a); no credit hold on advance Generate (no counterparty credit
role exists yet); no Customize member (G2: the binding is data, as G1 and OPEN-ITEM did).

## 2. Declaration
- Plan `bindings.drafts {generateOperationId, openItemEntityId}` (optional; absent keeps every plan's bytes,
  digest and floor). Present: surface floor 65; older readers refuse by name (rule 13; rule 21c: no binary proof).
- Compile refusals (`BILLING_DRAFT_TARGET_INVALID`): the target is not a bound open item, or is payable, or
  credit-side, or has no lines; the plan's customer role is not a required link to the counterparty's record
  type (a typed code can never be the counterparty); the plan currency is not admitted by the header's
  create-only currency field; the header or line type has a required field the supplier does not write; the
  line type has a generic update, archive or restore, or the header a generic archive or restore (a billing
  draft is corrected at its source, never edited by hand); the Generate operation is not an active registered
  `northstar.billing:capability.generate` effect reading back the plan's quote query, under a dedicated
  create grant on the header type (R4: a transition grant is a write too, so it counts as "held").

## 3. Stored shape (migration 0082; RLS forced, PUBLIC revoked, SECURITY DEFINER writers only)
- `billing_service_coverage` (tenant, env, company, service entity, service record, plan id) -> `revision`,
  `term_pins` (every pin any review of this service used; never shrinks).
- `billing_charge_sets`: one per Generate that drafted or closed a cycle. Cycle start/end (null when advance
  only), period start used, source fence, plan id/version/digest, quote digest, document, supplements.
- `billing_charge_lines`: line record, component, occurrence, incremental period [from, to), cents, currency,
  tax classification. **Idempotence key**: (company, service, plan, component, occurrence, period end) is
  unique among lines not released.
- Core (engine-neutral): `open_item_supplied_lines` (item, line, line revision, counterparty, currency,
  sources [{entityId, recordId, revision}], issued_at, released_at). Written only through the core's supply
  API; issue marks `issued_at`, void marks `released_at`.

## 4. Generate charges (one transaction)
1. Prepare: the company is the billed record's STORED company, never an input. Input `{recordId, expectedRevision}`.
2. Review: the quote query, invoked through the gateway under the caller's grants. With `drafts` bound the
   quote is stateful: it reads the coverage and passes the review
   - `periodStart` = the latest live charge set's cycle end (the checkpoint; the anchor when none). Live: a
     zero-line set, or one with a line not released.
   - `allocations` = per (component, occurrence) the cents of live lines. A DRAFT line whose source fence no
     longer matches the read (record revision, parent record ID, parent revision: G1 note b) is stale and
     not counted; an ISSUED line always counts.
   - `termPins` = the coverage's pins (s3a-ii-c review note 1, below).
   The explanation carries `coverage {revision, digest, stale[]}`.
3. Write, under the coverage row lock (FOR UPDATE): refused `billing.coverageChanged` unless the coverage
   revision and digest still equal the quote's; the billed record (and parent) locked FOR SHARE at the quoted
   revisions, else `billing.sourceChanged`; any line with `differenceCents < 0` refuses the whole Generate
   (`billing.negativeDifference`, kept visible; never drafted as a negative line); an allocation the review
   cannot match also refuses (fail closed).
4. Core supply: stale draft lines are withdrawn (archived, released). The open draft of this service (a draft
   header one of its live charge sets names) takes the new lines; else a new draft header is created with
   counterparty = customer, currency = plan currency, company = the stored company, no number. One line per
   positive difference, amount = the rounded net in cents; the core writes the line fence.
5. Billing writes the charge set, its lines and the merged pins, and bumps the coverage revision. Nothing
   positive and no cycle closed: nothing is written ("nothing due").
6. **Supplemental** (ADR-0083): a positive difference that adds no new period (its period end is at or before
   the end already covered by ISSUED lines of that occurrence) is a correction after issue: its charge set is
   linked by `supplements` to those issued documents (void of them is then refused, s4a). It lands on the open
   draft if one exists, else on a new one; an issued document is never reopened. A next-period line is not
   supplemental even when its cumulative amount absorbs a correction (disclosed). Negative: refused (above).

## 5. The issue fence (open-item core, engine-neutral)
Issue additionally refuses `openItem.lineSourceChanged` when any live line has a supplied row that is
released, or whose line revision moved, or whose header counterparty or currency differ from the drafted
ones, or one of whose source records moved revision or was archived. Void marks the item's supplied rows
released, so the next Generate re-bills that coverage on current evidence under the ORIGINAL pins.

## 6. Term pins carried forward (s3a-ii-c review note 1: a FIX before anything is issued)
A review prices advance floor windows that open after its instant with the tables visible then. The pins of
every window a review priced are stored in the coverage and passed to every later review of the service, so a
table published in between can never re-price a window already billed. Pins are kept even when the line is
released (ADR-0083: "rate the reissue under the original pinned terms"). Unchanged plans without `drafts`
keep reading no pins, so their bytes stay.

## 7. Worked numbers (CAD 30 a day, weekly invoices `fixedDays 7`, time in advance, keepPaidPeriod,
open-ended agreed interval from day 0 (Jun 10 2027, Edmonton); each measured with `reviewArrearsCharges`)
- **Day 0, Generate**: owed cycle [0,7); floor 7 days. Line L1 time `["time",band]`, period [0,7),
  210.00, fence (agreement r1). Draft D1 created, no number. Charge set CS1: no cycle (advance only).
- **Day 0, re-run**: allocation 210.00 -> entitlement 210.00, difference 0.00 -> nothing written, no charge
  set, no document change. A second re-run keyed afresh is the same. Issue D1 -> FN-000001 (number at issue).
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
- **Arrears** (same plan, time in arrears): day 7 -> 210.00 [0,7), checkpoint 7; day 8 return -> cycle [7,8)
  closes at the service end -> 30.00; re-run -> nothing. Without the checkpoint the served path would review
  [0,7) forever (s3a-ii-b note) and never bill day 8.
- **Same block, other businesses**: a subscription (CAD 300 monthly fee in advance from Jun 10: 210.00 then
  +300.00 per month, one line per `["fee",start]` occurrence) and a service contract (an arrears fee plus a
  perCycle meter) draft through the identical path; their occurrences are per cycle, so the idempotence key
  is the occurrence itself.

## 8. Owner rulings, where each holds
Discounts reduce the base, no negative lines: lines are positive differences of nets; a negative refuses.
Timing per component, keepPaidPeriod: unchanged calculator. Minimum term from the agreed start, cycle opened
and billed kept whole, held time due at return, overrun once on top, meter allowance follows billed time,
amount discounts only on perCycle meters: unchanged calculator; the cumulative allocation means each cent of
an overrun is drafted once. One series per document type per company, at issue, gap-free: the core's issue;
Generate never numbers. Currency create-only: the header's currency is written once, at the draft's creation.

## 9. Rides along
- R1: the Generate executor is registered at product assembly with an engines-manifest row (no import side
  effect). The service-use provider registration stays as is (named, not moved).
- R2: two controls, the calculate version gate and the runtime refusal without a provider or fence.
- R4: the Generate grant check counts transitions as holders (above). R5: the prorate cliff in ADR-0083.
- Tax: no tax here. Each charge line keeps its component's `taxClassification`; TAX-2 maps it to a per-line
  tax code on the supplied line (the seam is the supply API's line record and the charge line row).

## 10. Silent-harm controls (rule 24.4)
Coverage subtraction (re-run doubles), stale-draft exclusion (edit doubles), the issue fence (fenced draft
issues), the parent record ID in the fence (re-parented line issues), stored company (company B billed into
A), carried pins (re-priced week), negative refusal (negative or dropped credit), checkpoint (lost cycle).

## 11. Questions for the design read
1. Is a stateful quote (coverage read in the read model) right, or should only Generate read coverage?
2. Does refusing generic line edits on a billing target, with a fence at issue as a second layer, close the
   hand-edit and hand-discard paths without a lost period?
3. Is "stale draft lines are released and re-drafted, issued lines always count" the correct split?
