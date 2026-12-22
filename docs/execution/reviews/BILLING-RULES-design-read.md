# BILLING-RULES — design read (Mythos 5.2)

```text
VERDICT: BUILD WITH AMENDMENTS (12). Not a redesign: the core choice is sound. Must be in the note before
slice 1: A1, A6, A7. Before slice 2: A4. Before slice 3: A5. Before slice 4: A2, A12. Before whichever of slices 1
and 4 lands second: A3. Before slice 5: A8. Before slice 6: A9. Record corrections now: A10, A11.

Read: docs/design-notes/BILLING-RULES.md and docs/execution/packets/BILLING-RULES-DESIGN.md at 35b2f4f7b, against
origin/main 506750fd6 and origin/packet/X5-DOCGEN-2 5a07d2385 ("B:" below). Read-only; nothing run (no pnpm, no tests).
X5-DOCGEN.md was read for §3, §3.1, §4 and §5 only. BILLING-BINDINGS.md was not read.

WHAT IS SOUND (do not change)
- Net lines through the unchanged open-item posting plan; no new posting family; void is an exact mirror
  (0083:282-286, verified). Discount, added charge and stage all reverse by void with no new code.
- Progress billing does reuse X5's path: a `schedule` arm of `bill.lines` (the A12 tag exists in B: schema), same
  supplier, same consume_once index (B: 0139:27-28), same hold and header fence. It is not a second path. One thing to
  pin: a stage row has no line record, so say that its `sources` is empty and that the contract, customer, currency and
  company cells carry the whole fence (X5 keeps the header out of `sources` on purpose, X5 §3.1 W2c).
- Hand edits to a drafted line cannot bypass a rule: the issue fence refuses a moved line revision, and
  `open_item_mark_supplied` refuses when a supplied line was archived off the draft (0082:131-150, verified). So nobody
  can delete the waiver line or retype the discounted amount and still issue.
- The customer fence cell works with the existing reader: `#sourceCell` is generic over entity and record
  (B: executor :1541-1560).
- Drafter proposes no numbers (C13). Tax on the stored net, rounded once per document (0081:6-7, executor :1000).

CLAIMS ABOUT MAIN
Verified as cited: billing.ts:77-94 and :217-223; quote.ts:476-482; fraction.ts:37-40; terms.ts:35-36 and :127;
billing-charge-set.ts:261-271 and :276; billing-binding.ts:216-226 and :242-247; authoring-rules.ts:108; executor :92,
:982, :1000, :1700-1706, :1735-1745, :1781-1788; 0103:226-227, :241, :243-252; 0081:6-7 and :45; 0083:279-286;
schemas.ts:3582-3588; progress-schema.ts:10-48; 0133:18-34; 0102:30-40; open-item.ts:1475; plan :4261;
B: schema :32-76, 0139:18-28, executor :1506-1520. No `milestone|retainage|contractValue|percentComplete` in
db/migrations or in the four package directories I extracted (canonical-model, domain/billing, customization,
postgres-provider); other packages were not searched.
False on main:
- F1. "A void of a zeroTotal issue posts nothing" and the §8 row "void the zero invoice and press again". The SQL
  branch exists (0083:279-281) but cannot be reached: issue sets the state to `settled` when the total is 0 (executor
  :1347; B: :1362) and void refuses anything not `open` (:1728; B: :1799). A test on main asserts it: "a zero-total issue
  did not enter Open" (test/postgres/workflow-engine-transition.test.ts:408-431). See A1.
- F2. The supplier ID `northstar.billing:rules.charge` is refused by the database: `open_item_supply_lines` requires
  `^northstar\.[a-z][a-z0-9]*:capability\.[a-z][a-z0-9_]*$` (0082:84, 0093:120, B: 0139). It would raise
  `openItem.supplyUnbound`. The note also lists this ID as one-way door 5. See A5a.
Inconsistent inside the note:
- F3. §8 says later cycles use a changed percent. §4.3's formula does the opposite on cumulative keys. See A4.
- F4. §3.3 refuses "a derived value whose inputs include" the cost field, then defines Margin as one. It probably
  means "a copy of such a value"; the wording needs pinning. See A9.
Not checked: derived-value.ts:38-61 (the cited range is a type; the rounding is not there), line-totals.ts:47-56
and :757 (glanced, consistent), formula-validation-schema.ts:44-118 (first lines only), patch.ts:748-801,
billing.ts:5-56 (reader constants seen, rung rule not traced), billing-generate.ts:66 and :615 (a comment and a
FOR SHARE read are there; the lock-order argument in §4.1 was not traced), 0103:266-268, TAX-2, X31-PROGRESS-QTY,
posting-kernel-guarantees, X5 §9.2 and §11.
Small: the note and packet are dated 2026-12-10; today is 2026-12-09.

AMENDMENTS

A1 (before slice 1). A 0.00 invoice cannot be voided, so a rule-zeroed line is consumed for good.
  Scenario: RP-4 under warranty issues at 0.00 (hose 85.00, labour 135.00, both consumed). The supplier denies the
  warranty. Void refuses `openItem.notOpen`. Bill says `alreadyInvoiced`. There are no credit notes. 220.00 can only be
  billed as a hand-typed line, which no key protects from being billed twice.
  Amend: either void accepts a `settled` item whose total is 0 and which has nothing applied (an executor change on a
  Critical path, with its own control), or an all-zero press does not consume its keys. C2 cannot go green until one is
  chosen. Also say that a 0.00 line on a paid, non-zero invoice needs unapply before void.

A2 (before slice 4). Nothing caps the stages at the contract. `schedule.overbilled` fires only when the contract is
  below what is already invoiced; a percent stage is never checked. Five ways to post wrong:
  a. Void and re-bill: 30/40/rest on 50,000. Stages 1 and 2 issue (15,000, 20,000). Contract becomes 52,000. Rest
     issues 17,000. Stage 1 is voided and is "due again at its current amount": 30% of 52,000 = 15,600. Total 52,600.
  b. Contract cut: stage 1 issued 15,000; contract cut to 20,000; stage 2 drafts 8,000; rest = -3,000 refuses. 23,000
     is invoiced on a 20,000 contract before anything refuses.
  c. Rest before a percent stage (lifecycles are not linear, §3.2): the job jumps to Installed and stage 2's states
     omit Installed. Rest bills 35,000. The job moves back to Fabrication: stage 2 bills 20,000. Total 70,000.
  d. No rest stage: 50/50 on 100.01 gives 50.01 twice = 100.02. 33.3333 / 33.3333 / 33.3334 on 100.00 gives 33.33
     three times: 0.01 unbilled. After a contract change (30% issued on 50,000, then 60,000), 15,000 + 42,000 =
     57,000: 3,000 is never billed.
  e. Two schedules on one source onto two document types (allowed: one per source type and document) bill 200%.
  Amend with one invariant, checked in the press under the generation key: the gross of all live stage rows for the
  source (any stage ID, any document, read by key prefix) plus this draft must not exceed the contract, and whichever
  stage is billed last takes the exact remainder. Drop the no-rest form or give its last stage the remainder. Say that
  stage IDs are recorded, never re-minted by an edit, and that rows of a removed stage still count. Allow one schedule
  per source type. Add expected-red controls for a, b and c; C8 and C10 cover none of them.

A3 (before whichever of slices 1 and 4 lands second). The note does not say how rules meet stage lines. §3.1 says
  rules apply to every X5 bill generation of the type.
  Scenario: Job has "10% off all lines". Stages draft 13,500 and 18,000. If the rest subtracts what was invoiced (net):
  50,000 - 31,500 = 18,500, less 10% = 16,650. Total 48,150, which is neither 45,000 nor 50,000. A `noCharge` rule with
  scope `allLines` zeroes and consumes a 15,000 stage (then A1). `percentOf` on `allLines` adds a waiver to a stage.
  Amend: recommend that rules never touch schedule rows in v1 (the contract value is the agreed price) and that apply
  refuses a scope that would reach one. If the owner wants discounts on stages, the rest and the cap must use
  `grossCents`, and retainage must name its base (gross or net). Add a control.

A4 (before slice 2). Cumulative netting re-prices periods already issued.
  §4.3: draft = round(sum of gross x current factor) - live net. A `time` component (the rent) is one cumulative
  occurrence per band for the whole rental: its key is `occurrenceId('time', band.id)` with no period in it
  (quote.ts:693-694). So "sum of gross" covers every period already invoiced. Per-period fixed fees are not affected.
  Scenario 1: RO-3 rent 600 a month on a time component. Months 1 and 2 are issued with no discount (1,200). Acme is
  given 10%. Month 3 drafts round(1,800 x 0.9) - 1,200 = 420, not 540.
  Scenario 2: months 1 and 2 issued at 10% (1,080). The discount is removed. Month 3 drafts 1,800 - 1,080 = 720, not
  600: 120 over-billed as a supplement to invoices the customer already paid.
  Scenario 3: a discount large enough to make the difference negative refuses the whole Generate. The advice "void
  that invoice" needs an unapply first once it is paid; the sentence should say so. When gross catches up, scenario 1
  applies.
  An edited rule set does the same, so "issued rows are never touched" holds for rows but not for money.
  The existing engine avoids this: terms are pinned per pricing window (quote.ts:384-425, `termPins`) and time is
  discounted window by window (:470, :623-625). Amend: pin each rule's rate per pricing window the same way, or net
  cumulatively only across live rows whose stored steps equal the current ones and price only the new gross
  otherwise. Add a control: "discount changed after month 2 issued: month 3 bills 540.00 and months 1-2 are
  unchanged". C6 only tests a constant factor.

A5 (before slice 3). Added charges.
  a. Supplier ID: F2. Pick a `:capability.` ID, or change the check in a migration and say so. Correct door 5.
  b. C3's race does not exist as written. "Generate on RO-3 and Bill on RP-4 both add the call-out fee" are two
     sources of two types with two keys (the key holds source type and source). That is two fees by design. Either
     state that the fee is per billed record, or key it on the shared anchor (X5 slice 3) and say slice 3 here waits
     for it.
  c. Charges for history: unspecified. §4.1 feeds the rules stage this press's lines, but the companion key is per
     base line and nothing says an issued base is excluded. If issued bases are seen, un-exempting Beta after 11
     monthly invoices drafts 11 waivers (792.00) for invoices already sent, and a new `addCharge` rule does the same
     on every old record at its next press. C7 ("untick: next press adds 72.00") does not say whether the base is a
     draft or issued. Amend: a companion is drafted only with a base row drafted in the same press, never for an
     issued base; make C7 say which.
  d. A fixed charge has no fence or hold of its own. RP-4 is cancelled after drafting: X5 withdraws its lines (N5); the
     95.00 call-out row has no base line and stays on the draft, issuable. Amend: the charge row carries the source's
     hold, header fence and digest, and is withdrawn when no live base row of its source remains. Add a control.
  e. Order surprise: no-charge runs first and a fixed charge is added after, so a full warranty job is invoiced 95.00.
     Say so in the preview and test it, or let `noCharge` on `allLines` cover added charges.
  f. Currency. `fixed.money` and `fixedField` carry no currency, while the bill currency can be a field and a plan has
     its own. A 25.00 fee typed for CAD is added as 25.00 USD. Amend: the rule names its currency; the press skips and
     names a charge whose currency differs from the document's.
  g. Tax. `taxCode` is optional and static. Exemptions are not supplied on supplied lines; an exempt line takes an
     exempt code (B: executor :2115-2116). A waiver with a fixed GST code is taxed for a customer whose base lines carry
     an exempt code. Amend: a `percentOf` companion takes its base line's code unless the rule says otherwise; for
     Generate, name the tax classification it uses (billing-generate.ts:567-569 refuses a missing one).
  h. A companion per base difference rounds per supplement, the drift §4.3 warns of. Net it with its base (A4).

A6 (before slice 1). The fields a rule reads set prices, and no authority covers them.
  §6 mints no grant. Anyone who can edit a customer can set Discount % to 100 or tick Waiver exempt. Any technician who
  can edit a repair order can tick Warranty on their own job. Anyone who can edit a job can change Contract value. The
  press preview shows the effect, but the presser can be the same person, and "10% customer discount" looks normal.
  The customer is tenant-wide (§6), so a user of company B changes company A's invoices.
  Amend: the Customize approval screen lists, for every field a rule reads, which roles can write it today, and the
  note carries this as an owner question and a door. Say whether a discount can differ by company. (I did not check
  whether main has a per-field write control that a stricter refusal could use.)

A7 (before slice 1). The fence cap can drop a rule's cell without saying so.
  `billFenceKeys` ends in `keys.slice(0, DOCGEN_HEADER_FENCE_CAP)` (B: canonical-model/src/document-generation.ts:747).
  X5 alone can use 8 cells (customer, currency, company, earned day, 4 fence fields). Rules declared first read 5
  fields; the owner later adds 4 fence fields to the Bill button. If the rule cells are appended before that slice,
  the Discount % cell is cut and the invoice issues at the old percent (the C4 harm, silent).
  Amend: the 12-cell refusal runs when either member is applied, counting both; the runtime refuses and never slices.
  Add a control.

A8 (before slice 5). Retainage.
  a. Never released. Release is one manual press with no list and no reminder, and "Due now = balance - holdback"
     keeps the retained amount out of ageing. J-30 closes, nobody presses Release, and 5,000.00 never shows as due or
     overdue. Amend: ageing and the statement carry a Retained column, and there is a list of unreleased holdbacks
     whose source is in the last stage's states. Add a control.
  b. Wrong Due now after payment. Invoice 15,750.00 with 1,500.00 retained is paid in full: Due now = -1,500.00. Amend:
     retained outstanding = min(holdback, balance), and Due now = balance minus that.
  c. Release has no undo (one stamp on an append-only row). Flag it as a door, or add a reversal.
  d. "Void closes the holdback" contradicts "append-only except released_at". Say that a holdback is live only while
     its item is open, with no write at void, so a re-billed stage gets a new holdback on its new item.
  e. The rate may come from a field or the customer (`percent`). It must be read at draft, fenced, and frozen on the
     supplied row; the issue executor must copy it and never read the declaration or the customer.
  f. Q2 (GST on a holdback) is rightly an accountant question. Also list it as a door: tax remitted on issued
     invoices cannot be re-timed later without credits.
  C11 covers the journal. Add controls for a, b and "release twice".

A9 (before slice 6). Cost and margin are readable by every reader of the work order.
  Cost and Margin are ordinary stored line fields. I found no role-based field-level read control (grep of
  canonical-model on main and of runtime on B; not exhaustive). If there is none, every role that can read the repair
  order sees them in the form, lists, reports and exports, and cost / hours is a co-worker's wage (38.00). §3.3's
  refusals stop cost reaching an invoice amount, an invoice copy, a plan or an added charge. They do not stop: an X5
  `create` target copying it to another record, a rule's `when` or `fixedField` reading it, `show.noteFieldId`, a
  declared report, or a print template.
  Amend: say who may read cost. Recommend the cost stays in a platform table beside the approved time entry
  (TIME-CLOCK §9), read through a reader behind a minted permission, with margin as a read and not a stored line field.
  If the owner accepts that cost is visible to all readers, record that as an owner ruling. Pin F4 as a taint rule:
  the cost field and every value derived from it (margin, header totals) may not be an amount, a copy source, a rule
  operand or a `create` mapping; check it at every apply over the whole release, since a derived value can be added
  after the Bill button. Say who gets the grant on `billing_rules_billed_by_source`. C12 tests the invoice only; add
  "a role without the permission reads RP-4 and sees no cost".

A10 (now). Correct F1-F4 in the note and the packet's Claims. The packet says void "reverses every amount"; with F1
  that is untrue for zero invoices.

A11 (now). One-way doors not flagged in §11:
  - a rule-zeroed line consumes its key (the N6 narrowing);
  - the cumulative-netting formula (A4), which sets amounts on later invoices;
  - the shape of `adjustments`, which R1 relies on for any later restatement;
  - whether `allLines` includes stage rows (A3);
  - retainage release (A8c) and tax in full at issue (A8f);
  - "due by state membership" for stages;
  - companions for issued bases (A5c).

A12 (before slice 4). Missing expected-red controls for silent harm, beyond those named above: a schedule edited
  after stage 1 is issued (stage IDs kept, a removed stage still counted); the rest stage pressed while stage 1 is
  being voided (the cap holds under the generation key).

SLICE ORDER
Slice 4 is not independent of slices 1-3 as §10 says: A3 ties it to the rules stage. Otherwise the order stands.
The packet's "read recommended after slices 1, 2 and 4" should add 3 (new supplier and migration) and 5 (executor
writes the holdback at issue).
```

## Orchestrator ruling (2026-12-10)
BUILD WITH AMENDMENTS accepted: all 12 folded into the note in the order the read requires (A1, A6, A7 before slice 1; A10, A11 record corrections now; the rest before the slices they name). No confirm read; the same lane amends then builds slice 1 (FULL: money); the Critical code review checks every amendment that slice depends on.
