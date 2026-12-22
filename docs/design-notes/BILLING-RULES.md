# BILLING-RULES · progress billing, discounts, default charges, no-charge work and margin as generic blocks

> **Historical; see [BILLING-RULES-REDO-1](../execution/packets/BILLING-RULES-REDO-1.md).** It redid part of this design a different way; the rest is not built.**
>
> Carried by NOTES-CARRY-1 from `packet/BILLING-RULES-DESIGN` `70ff36d14`. The text below is as written then: its status,
> line numbers and plans are not current. Records and reviews it names may exist only on that branch.

Design only, no product code. Cloud lane, 2026-12-10. **Tier: Critical (money).** Every `file:line` is on `origin/main`
`506750fd6` unless marked **B:** (on `origin/packet/X5-DOCGEN-2`, slice 2 of X5-DOCGEN, in progress, not merged).
Packet record: `docs/execution/packets/BILLING-RULES-DESIGN.md`. **Amended 2026-12-10** by the design read
(`docs/execution/reviews/BILLING-RULES-design-read.md`, BUILD WITH AMENDMENTS A1-A12, orchestrator ruling): every
amendment is folded into the section it changes and indexed in §13; the false claims F1-F4 are corrected in place.

Owner ruling 2026-12-10: close five billing gaps as **generic Customize blocks** (a screen form and an AI drafter entry
each), never as rental or fabrication features. The five gaps are: (a) milestone or percent-of-contract progress billing
with optional retainage, which extends X5-DOCGEN's `bill` target rather than adding a new path; (b) a percent discount on
one line or on all lines; (c) default charges added automatically, with a per-customer exemption; (d) warranty work
priced at zero, by line or by a record condition; (e) labour cost against charge rate, and margin. Every amount must post
correctly, and this note says what reverses on void.

Read: `docs/design-notes/X5-DOCGEN.md` (§2.1 bill target, §3 review, §9.2 labour route 1, §11 Q6 and Q9),
`docs/design-notes/BILLING-BINDINGS.md` (`bindRatePlan`), `docs/design-notes/TAX-2.md`, `docs/design-notes/X31-PROGRESS-QTY.md`,
`docs/design-notes/TIME-CLOCK.md` §9, `docs/architecture/posting-kernel-guarantees.md`, plan §5.12-§5.13 and the risk
row "generic rules approximate inventory, tax, pricing" (`docs/greenfield-north-star-erp-platform-plan.md:4261`).

## 0. The scenario in plain words

The same three press buttons that exist today (or will exist once X5-DOCGEN-2 lands) are **Generate charges** on a
rented record, **Bill lines** on a work record, and **Issue** on the invoice. Billing rules change *what a press drafts*.
They never change how an invoice posts.

**Rental (gaps b, c).** Acme rents EX-7 on RO-3: rent 600.00. The business adds a **damage waiver of 12% of rent on every
rental**, and Acme has a **10% customer discount on all lines**. Generate drafts the following lines:

- rent 600.00 → 540.00, with "10% customer discount −60.00" shown on the line;
- damage waiver 72.00 → 64.80, with "10% customer discount −7.20" shown on the line;
- GST 5% on 604.80 = 30.24, total 635.04.

Issue posts **Dr receivable 635.04 / Cr rental income 540.00 / Cr waiver income 64.80 / Cr GST payable 30.24**. Beta Ltd
has *Waiver exempt* ticked, so its rental drafts with no waiver line, and the press result says
`Damage waiver not added: Beta Ltd is exempt.`

**Repair under warranty (gap d).** RP-4 has *Warranty* = Yes. Bill drafts hose 85.00 → 0.00 and labour 135.00 → 0.00,
each shown as "Warranty — no charge". The total is 0.00 and Issue posts **no journal entry** (disposition `zeroTotal`);
the invoice goes straight to *Settled*. The customer still gets a numbered invoice that shows the work. If the supplier
later denies the warranty, a person voids the 0.00 invoice (this note makes that possible, A1: today void refuses a
settled item), which posts nothing and releases both lines, and presses Bill again: 220.00. A per-line variant works the
same way: only the line whose own *Warranty* box is ticked goes to zero.

**Fabrication progress (gap a).** Job J-30 has a *Contract value* of 50,000.00 and a schedule of three stages: 30% at
**Approved**, 40% at **Fabrication done**, and the rest at **Installed**. Retainage is 10%. When the job reaches Approved,
**Bill progress** drafts "Stage 1 of 3 — Approved, 30% of 50,000.00" at 15,000.00, plus GST 750.00, for a total of
15,750.00, with 1,500.00 retained. Issue posts **Dr receivable 15,750.00 / Cr fabrication income 15,000.00 / Cr GST
payable 750.00**. The invoice shows *Due now 14,250.00 · Retained 1,500.00*. Stage 2 drafts 20,000.00. Suppose a change
order then raises the contract to 52,000.00. Stage 3 is **the rest**: 52,000.00 − 15,000.00 − 20,000.00 = 17,000.00, so
the three stages always add up to the contract exactly, and no press can ever take the stages past the contract (A2,
§3.2). A person presses **Release retainage** when the job closes; that act makes no journal entry, and until then the
1,500.00 shows in a *Retained* column of ageing and in the list of unreleased holdbacks (A8). The customer's 10% discount
does not touch the stages: the contract value is the agreed price (A3).

**Labour margin (gap e).** A labour line on RP-4 has 1.5 h at a charge rate of 90.00, so its Amount is 135.00 and that
is what gets billed. Its cost is 57.00 (the worker's dated cost rate of 38.00, frozen by time approval) and its margin
is 78.00. Both are internal: neither ever reaches the invoice, and only a role holding the minted *read cost* permission
sees either, because cost ÷ hours is a co-worker's wage (A9, §3.3).

The same blocks serve the other businesses:

| Business | Progress (a) | Discount (b) | Default charge (c) | No charge (d) | Margin (e) |
|---|---|---|---|---|---|
| Rental + repair | — | customer % on all lines | damage waiver 12% of rent; customer exemption | warranty repair | labour lines |
| Fabrication | 30/40/rest with retainage | % on one line (a Kind choice) | set-up fee per job | rework at no charge | labour + parts |
| Distribution | — | price-list customer % | fuel surcharge 3% of delivery | promo sample lines | — |
| Logistics | deposit 50% at Booked, rest at Delivered | % on all lines | toll admin fee per trip | re-delivery at fault | driver hours |
| Handyman | — | senior 10% | call-out fee per visit | callback within 30 days | labour |

No business word enters code (rule 17): every row above uses only the keys in §3.

## 1. What exists (verified on `506750fd6`)

**Rate plans (Billing, Generate).**

- **Discounts already exist per plan component.** Each `fixed`, `time` and `meter` component takes
  `discount: {kind:'percent', rate, reason} | {kind:'amount', amount, reason}` (`packages/canonical-model/src/billing.ts:77-94`).
- The rate in a discount is a percentage slot, so a per-customer or price-list discount comes from an override table
  (`billing.ts:78-80`).
- A percent discount nets as `gross × (1 − rate/100)`, rounded once, half up (`packages/domain/src/billing/quote.ts:476-482`,
  `packages/domain/src/billing/fraction.ts:37-40`).
- A `percentage` component charges a rate on **one** other component's gross or net (`billing.ts:217-223`). So *a waiver of
  12% of rent* is expressible in a plan today.
- Table selection ranks customer > price list > base (`packages/domain/src/billing/terms.ts:127`), and **a table must fill
  every slot** (`terms.ts:35-36`). An exemption therefore needs a whole customer table that copies every base price and
  then stops following base price changes. That is the real gap in (c) for rate-plan types.
- There is no "all lines" discount: each component names its own discount.
- `chargeSetOf` refuses the whole press on a negative difference (`packages/canonical-model/src/billing-charge-set.ts:261-271`)
  and skips a zero difference (`:276`). A zero-priced charge is therefore never drafted.
- `bindRatePlan` refuses a line table as the billed type (`packages/customization/src/apply/billing-binding.ts:216-226`) and
  allows one plan per type (`:242-247`).

**X5-DOCGEN `bill` (B:).**

- The target is `lines: {kind:'relation', relationId, amountFieldId, role?, taxCode?, copy?, lock?}`, plus `earned`,
  `fenceFieldIds` and `holdStateIds` (B:`packages/canonical-model/src/document-generation-schema.ts:32-76`).
- `lines.kind` is tagged so that later kinds can be added (A12).
- X5 copies a stored amount and never computes one (X5 §11 Q6). A zero or blank amount is **skipped and named**, and a
  negative one refuses (B:`packages/postgres-provider/src/docgen-bill.ts`, comment block above `executeBill`; X5 N6).
- Supplied rows gain `consume_once`, `header_fence` (≤ 12 `{entityId, recordId, key, value}` cells), `hold` and
  `declaration_digest`, all under one partial unique index (B:`db/migrations/0139_open_item_consumed_once.sql:18-28`).
- On main, slice 1 (`create`) is merged, and authoring still says `bill` "is not available yet"
  (`packages/customization/src/authoring-rules.ts:108`).

**The open-item core (invoice) and its posting.**

- **Lines are never negative.**
  - The executor refuses `openItem.lineNegative` (`packages/postgres-provider/src/open-item-capability-executor.ts:982`).
  - The posting plan refuses a base < 0 (`db/migrations/0103_ledger_stock_gates.sql:226-227`).
  - Tax requires base ≥ 0 (`db/migrations/0081_document_tax.sql:45`).
- **Zero lines are allowed.** Zero-amount legs are dropped (`0103:252`, `WHERE amounts.amount>0`), and a zero total gets
  disposition `zeroTotal` with no entry (`0103:241`).
- **Issue posts Dr control (total) / Cr one leg per line role (sum of bases) / Cr `tax_payable` per tax component**
  (`0103:243-251`). The tax base is the stored line amount (executor `:1000`). Tax is rounded once per component per
  document (`0081:6-7`).
- **Void** does four things:
  - it releases every supplied row on the item, for every supplier (executor `:1700-1706`);
  - it refuses once anything is applied (`:1735-1745`);
  - it withdraws the tax assessment (`:1781-1788`);
  - it posts an **exact mirror** of the issue entry, every leg with D and C swapped (`db/migrations/0083_ledger_open_item_post.sql:282-286`).
  **Correction (F1).** The SQL has a branch for voiding a `zeroTotal` issue (`0083:279-281`), but no void reaches it:
  issue sets the state to `settled` when the total is 0 (executor `:1347`; B: `:1362`) and void refuses anything not
  `open` (`:1728`; B: `:1799`). A test on main asserts it ("a zero-total issue did not enter Open",
  `test/postgres/workflow-engine-transition.test.ts:408-431`). **A 0.00 invoice cannot be voided on main**; A1 (§4.3)
  changes that.
- There is no credit-note capability. The executor has issue, apply, void and unapply only (`:92`).

**Expressions, conditions, triggers.**

- A stored derived value is same-row add/subtract/multiply, rounded once half away from zero
  (`packages/canonical-model/src/line-totals.ts:47-56`, `:757`; the type is at
  `packages/customization/src/derived-value.ts:38-61`, the rounding is not there).
  So `qty × price × (1 − d × 0.01)` works on one line. Two things do not: a value that reads the header, and an "if".
- A condition is the validation predicate: comparison, `not/all/any`, operands `literal|field|path`, and three-valued
  absence (`packages/canonical-model/src/formula-validation-schema.ts:44-118`). Validation can only refuse; nothing sets a
  value or adds a line.
- `recordTransitioned` workflow triggers exist (`packages/canonical-model/src/schemas.ts:3582-3588`), but a workflow is a
  code body and has no Customize member (`packages/customization/src/patch.ts:748-801`).

**Progress, cost.**

- X31's progress links move **quantity** against a cap (`packages/canonical-model/src/progress-schema.ts:10-48`), not
  money. Grepping packages and migrations for `milestone|retainage|contractValue|percentComplete` finds nothing.
- There is no cost rate or labour cost anywhere on main. `0133_time_entries.sql:18-34` stores seconds, day, state and
  worker. TIME-CLOCK §9 *designs* a dated cost rate frozen at approval, rounded half-even.
- **There is no per-field read or write control** (grep of `packages/*/src` on main for field-level grants finds none).
  A role that can update a record writes every non-core field of it, and a role that reads a record reads every field.
  This matters twice: for the fields a rule reads (A6, §6) and for cost (A9, §3.3).
- A ledger cost object can tag income and expense lines (`db/migrations/0102_ledger_cost_objects.sql:30-40`), but the
  open-item plan emits none (`0103:266-268`).

**Verdict.**

- Three gaps need a new block: (a) the schedule, (c) the declared exemption and added charges, and (d) a priced-at-zero
  line that is drafted rather than skipped.
- (b) is half-built: the plan discounts exist, but all-lines discounts and discounts on X5 lines are missing.
- (e) needs a protected cost read and the taint rule (A9, §3.3), not a stored line field.

## 2. The general form, and the one design choice that matters

> **A billing rule set** is declared on a billed record type. It runs **inside the billing domain**, between "a
> supplier knows a line's gross amount" and "the line is written to the draft". It turns each line's gross into a
> net, and may add companion lines. Two suppliers call it: Billing Generate and X5 `bill`. It reads only stored values
> at the revisions the press reviewed. Every field it reads joins the line's fence. The gross, each rule's effect and the
> net are kept as evidence on the supplied row. The open-item core posts the net exactly as it posts any line today.

**Why a rules stage, and not expressions or a sixth posting family:**

1. **Not expressions.** Pricing approximated by generic rules is a named risk (plan `:4261`). Derived values cannot read
   the header or branch, and widening them to do so would make every header edit re-derive every line.
2. **Not posting.** The posting plan is the kernel. It refuses negative lines in three layers, and that guarantee is
   worth more than a "discount" leg. A net line posts correctly with no change to `open_item_post_plan`, and void
   already mirrors it exactly. **No slice in this note changes a posting plan or a posting family.**
3. **X5 stays copy-only** (Q6 holds). The rules stage is billing-domain code
   (`packages/domain/src/billing/rules.ts`, new, pure, exact fractions). It is called by `billing-generate.ts` and by
   `docgen-bill.ts`, so neither supplier computes a price itself.

Narrower on purpose (v1):

- tax-exclusive only (TAX-2);
- no amount-off on an X5 line (amount discounts stay in plans);
- no rule on hand-typed invoice lines;
- no automatic press on a state move (X2 later, as X5 Q8);
- no credit notes (X5 slice 4);
- retainage is a **due-later portion** of the receivable, not a separate ledger account (§11 door R2).

## 3. Member shapes (closed, strict parsers)

### 3.1 `declareBillingRules` (gaps b, c, d)

```ts
// packages/customization/src/billing-rules.ts (new); canonical in canonical-model/src/billing-rules-schema.ts
const id = CanonicalIdSchema;
const percent = z.union([                                   // 0 < p <= 100, scale <= 4
  z.strictObject({ value: z.string().regex(/^\d{1,3}(\.\d{1,4})?$/u) }),
  z.strictObject({ fieldId: id }),                           // a percent/decimal field on the source header
  z.strictObject({ counterpartyFieldId: id }),               // a field on the customer, through the source's counterparty link
]);
const scope = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('allLines') }),     // never a progress stage row (A3)
  z.strictObject({ kind: z.literal('roles'), roleIds: z.array(id).min(1).max(12) }),     // by posting role
  z.strictObject({ kind: z.literal('components'), componentIds: z.array(id).min(1).max(32) }), // plan charges
  z.strictObject({ kind: z.literal('choice'), fieldId: id, optionIds: z.array(id).min(1).max(12) }), // X5 line choice
]);
const when = FormulaPredicateSchema;  // the validation predicate (formula-validation-schema.ts), operands restricted (§3.4)
const rule = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('noCharge'),  id, label: z.string().min(1).max(60), scope, when,
                   show: z.enum(['zeroLine', 'omit']).default('zeroLine') }),
  z.strictObject({ kind: z.literal('addCharge'), id, label: z.string().min(1).max(60),
                   amount: z.discriminatedUnion('kind', [
                     z.strictObject({ kind: z.literal('fixed'), money: z.string().regex(/^\d{1,9}(\.\d{1,2})?$/u),
                                      currency: CurrencyCodeSchema }),                            // A5f
                     z.strictObject({ kind: z.literal('fixedField'), fieldId: id, currency: CurrencyCodeSchema }),
                     z.strictObject({ kind: z.literal('percentOf'), rate: percent, base: scope }), // base's currency
                   ]),
                   roleId: id.optional(),
                   taxCode: TaxCodeRefSchema.optional(),  // X1 shape; absent on percentOf = the base line's code (A5g)
                   exemptWhen: when.optional() }),
  z.strictObject({ kind: z.literal('percentOff'), id, label: z.string().min(1).max(60), scope, rate: percent,
                   when: when.optional() }),
]);
export const DeclareBillingRulesSchema = z.strictObject({
  kind: z.literal('declareBillingRules'),
  schemaVersion: z.literal('v6'),
  source: id,                                     // the billed record type (rate-plan billed type or X5 bill source)
  counterpartyRelationId: id.optional(),          // required iff any counterpartyFieldId or counterparty operand is used
  rules: z.array(rule).min(1).max(12),
  show: z.strictObject({ grossFieldId: id.optional(), noteFieldId: id.optional() }).optional(), // invoice line cells
  ids: RecordedBillingRulesIdsSchema.optional(),  // recorded once, never authored
});
```

**One live rule set per source type.** A second declaration on the same type replaces the first through the Customize
approval screen, the way a layout is replaced. It is not a second set. Rules apply to **every** supplier that bills that
type: its `bindRatePlan` Generate and each of its X5 `bill` generations.

**Order is fixed, not authored.** Each line goes through these steps in this order:

1. `noCharge`: a matching line's net becomes 0.00. A `show: 'omit'` line is not drafted at all.
2. `addCharge`: added lines are computed from the lines as they stand after step 1. So a warranty-zeroed rent adds a
   0.00 waiver, which is skipped like any zero line (§4.3).
3. `noCharge` again, on the added lines only, for rules whose scope is `allLines` (A5e). So a fully warranted job is
   never invoiced a 95.00 call-out fee; a `roles` or `choice` scope reaches an added line only through its `roleId`.
4. `percentOff`: applied to every in-scope line, added charges included. Several matching percents **compound**, and
   the line is rounded **once**: `net = round_half_up(gross × Π(1 − pᵢ/100))`. This is the existing plan discount
   arithmetic (`quote.ts:476-482`), and the plan's own discount is already inside `gross`.

The preview states this order in one sentence.

**What `allLines` reaches (A3).** Every line of a relation-kind `bill` and every rate-plan charge, plus added charges.
**Never a progress stage row** (§3.2): the contract value is the agreed price, so the press never hands a stage row to
the rules stage, and no scope can name one (a stage has no line record, no component and no choice). The schedule's
preview says `Billing rules do not apply to progress stages.` Discounts on stages, if the owner wants them, are a later
change that must move the cap and the rest onto `grossCents` and name retainage's base (door R9).

**Added charges, more precisely (A5).**

- **Per billed record (A5b).** A fixed charge is keyed on the source record, so Generate on RO-3 and Bill on RP-4 are two
  records and two fees by design. One fee per *job* across records waits for X5 slice 3's shared anchor and is not in v1.
- **Never for history (A5c).** A `percentOf` companion is drafted only beside a base row drafted **in the same press**;
  an issued base never gets a companion. So un-exempting Beta after 11 invoices adds the waiver from the next drafted
  rent on, never 11 retroactive waivers, and a new `addCharge` rule never reaches old records.
- **Held like a line (A5d).** A charge row carries its source's `hold`, header fence and declaration digest, and the
  review withdraws it when no live base row of its source remains (a cancelled RP-4 drops its call-out fee with its
  lines).
- **Currency (A5f).** `fixed` and `fixedField` name their currency. The press skips and names a charge whose currency
  differs from the document's: `Call-out fee not added: it is in CAD and this invoice is in USD.`
- **Tax (A5g).** A `percentOf` companion takes its base line's tax code unless the rule names one, so an exempt
  customer's waiver is exempt too. A fixed charge needs a code when the document is taxed (apply refuses otherwise);
  on Generate the charge takes the tax classification the rate plan's coverage already names
  (`billing-generate.ts:567-569` refuses a missing one).
- **Rounding (A5h).** A companion is netted with its base cumulatively, by the §4.3 formula, never per supplement.

### 3.2 `bill.lines.kind: 'schedule'` (gap a, extends X5's `bill`; no new member; A2, A12)

```ts
// added arm of B:document-generation-schema.ts lines union (A12 made room for it)
z.strictObject({
  kind: z.literal('schedule'),
  contractFieldId: id,                              // stored money field on the source header, scale <= 2
  stages: z.array(z.strictObject({
    id, label: z.string().min(1).max(60),
    share: z.union([z.strictObject({ percent: z.string().regex(/^\d{1,3}(\.\d{1,4})?$/u) }),
                    z.strictObject({ rest: z.literal(true) })]),   // exactly one stage is the rest, and it is last (A2)
    states: z.array(id).min(1).max(12),            // the source states in which this stage is due (and held)
  })).min(1).max(12),
  role: z.strictObject({ roleId: id }).optional(), // X1: required iff the document has a line role field
  taxCode: TaxCodeRefSchema.optional(),
  retainage: percent.optional(),                    // §5; absent = none
  ids: RecordedStageIdsSchema.optional(),           // stage IDs recorded once, never re-minted by an edit (A2)
})
```

**Stage shares.**

- The percents of the non-rest stages must be > 0, and their sum must be < 100. The single `rest` stage takes the
  remainder, so the shares always total 100 exactly and are never rounded to 100.
- **A rest stage is required (A2d).** The no-rest form is dropped: 50/50 on 100.01 would bill 100.02 and 33.3333 × 3 on
  100.00 would leave 0.01 unbilled. Apply refuses a schedule without one: `Make the last stage "the rest".`

**The cap (A2), checked in the press under the generation key.** Let *live* be the gross of every live stage row of this
source (draft or issued, any stage ID, any document; read by the supply-key prefix `[source type, 'schedule']` and the
source), *unbilled* the stages with no live row, and *C* the contract value read under the fence.

- A percent stage drafts `round_half_up(C × p/100)`, **unless it is the last unbilled stage**, in which case it takes the
  exact remainder `C − live`. The rest stage drafts `C − live − Σ round_half_up(C × p/100)` over the *other* unbilled
  percent stages, so a rest billed early reserves what those stages will bill.
- **Invariant:** `live + this draft ≤ C`, and when no stage is left unbilled, `live = C` exactly. A press that would break
  it refuses `schedule.overbilled`, naming both numbers. A draft amount < 0 refuses the same way; one = 0 is skipped
  and named.
- Worked against the read's cases: (a) void stage 1 after the contract moved to 52,000 and the rest issued 17,000 → stage
  1 is the last unbilled stage and takes 52,000 − 37,000 = 15,000, total 52,000; (b) contract cut to 20,000 after 15,000
  issued → stage 2 would make 23,000 > 20,000 and refuses before anything is drafted; (c) rest pressed before stage 2
  → rest drafts 50,000 − 15,000 − 20,000 = 15,000, then stage 2 bills 20,000, total 50,000; (d) rounding → the last
  stage billed absorbs the cent; (e) see Keys.
- **Stage IDs are recorded (A2).** `ids` maps each authored stage to an ID minted once and replayed verbatim; an edit
  never re-mints one. Rows of a stage that a later edit removed **still count** in *live*, so removing a billed stage
  never makes its amount due twice.

**Stages are due by state membership, not by history.** Lifecycles in Customize are not linear, so a stage is due while
the source is in one of its `states`. The owner lists the state and the later ones: Approved, Fabrication, Installed,
Closed. The same list is the stage row's `hold` (X5 N5).

**Keys.** A stage row's key is `[source type, 'schedule', document, source, stage id]`, with `consume_once`. **One
schedule `bill` per source type**, onto any one document (A2e: two schedules on one source onto two document types
would bill 200%). The same source may also have its ordinary line-table `bill`, for extras.

**Fence of a stage row.** A stage row has no line record, so its `sources` is empty, and the contract, customer,
currency and company cells of `header_fence` carry the whole fence (X5 keeps the header out of `sources` on purpose,
X5 §3.1 W2c). The stage row's `hold` is its `states`.

### 3.3 Margin (gap e): cost is a protected read, not a line field (A9)

**Who may read cost.** Cost ÷ hours is a co-worker's wage (38.00), and main has no per-field read control (§1): a stored
Cost field on the line would show in the form, lists, reports and exports to every role that reads the repair order.
**Recommended (owner question 12, door R8): cost is never a stored line field.**

- **Labour cost** stays in a platform table beside the approved time entry (TIME-CLOCK §9: dated worker rate × seconds ÷
  3600, frozen at approval), keyed by the time entry and the billed line it fed (X5 §9.2 route 1).
- **Parts cost** is the stock cost frozen per issued movement (X22, the kernel's `freezeStockCosts`; owner question 11).
- **Margin is a read**, `platform.billing_rules_margin_by_source(entity, record)`, behind a **minted permission**
  `{source}_readCost`, held at activation by all-permission roles only. It returns per line the charge (net on live and
  issued supplied rows, from §4.2's evidence), the cost and the margin. Header totals are the same read summed. A role
  without the permission sees no cost and no margin anywhere.
- **`billing_rules_billed_by_source`** (billed net per line, no cost) gets the same grant as reading the source record.
- A business without time approval or stock that wants a typed cost accepts the owner ruling that every reader of the
  record sees it (door R8). Only then may `bill.lines` declare `costFieldId?`, and the taint rule below applies.

**Taint rule (F4 pinned).** The declared cost field **and every value derived from it** (a margin derived value, a header
total over either) is *tainted*. A tainted value may not be: a `bill` `amountFieldId`; a `copy` source; an X5 `create`
mapping source; a rule operand (`when`, `exemptWhen`, `fixedField`, `percent.fieldId`); `show.noteFieldId` or
`grossFieldId`; a rate-plan input; a declared report column or a print-template cell. Apply checks the rule **over the
whole release at every apply** (not only the Bill button's), since a derived value can be added after the Bill button.
F4 was this note saying "a derived value whose inputs include it" is refused while defining Margin as one: the refusal
is of a *tainted value used as one of the above*, and Margin itself is allowed to exist under the owner ruling.

- **TIME-CLOCK slice 6** (owed, X5 §9.2) writes the frozen cost into the platform table, never into a line field, and
  the charge rate from the business-kept field (X5 Q9).

### 3.4 Conditions (`when`, `exemptWhen`): what they may read

The existing predicate is reused unchanged in shape. Its operands are restricted to stored, non-calculated values:

- **header** fields of the source;
- **line** fields, only in a rule whose scope can see a line: the X5 relation kind or the choice scope;
- **customer** fields through `counterpartyRelationId`, one hop.

Rate-plan charges have no line record, so for them `when` may read only header and customer fields.

A blank operand follows the three-valued rule, so **a blank Warranty is not warranty**. The preview says so.

## 4. How it runs and how it posts

### 4.1 The press

```
press (Generate on RO-3 / Bill on RP-4 / Bill progress on J-30)      one transaction, existing locks (X5 §3 step 2)
  supplier computes gross lines (quote lines' difference / copied Amount / stage amount)
        ▼
  applyBillingRules(lines, facts@reviewed revisions, ruleSet@active release)       pure, packages/domain/src/billing/rules.ts
     → per line {grossCents, steps[{ruleId, kind, rate, cents}], netCents}, + companion lines, + names for the result
        ▼
  writeSuppliedDraft(net cents, role, tax code, cells: gross / note)  →  recordSuppliedLines(+ adjustments, + fence cells)
        ▼ … Issue (unchanged): issue fence; tax on stored nets; open_item_post_plan; number
```

- **Facts.** The rules stage reads the same snapshot the supplier locked:
  - the source header and lines `FOR SHARE` (X5 W1 order);
  - the customer row `FOR SHARE`, **after** the source header, and only when the rules read a customer field;
  - the release's rule set.
  The customer row adds one lock to X5's order. It is always taken last, after every row lock X5 already takes, so no
  cycle follows. Billing Generate takes it after its coverage row and the billed record (`billing-generate.ts:66`, `:615`).
- **Fence.** Every field a rule read joins the row's `header_fence` as a `{entityId, recordId, key, value}` cell. A
  customer field is a cell on the customer record, and the 0139 cell already carries `entityId` and `recordId`. Slice 1
  proves that the issue fence (B: executor `:1506-1520`) reads a non-source cell, or extends it. The cap stays at 12.
- **The cap refuses, never slices (A7).** B: `billFenceKeys` ends in `keys.slice(0, DOCGEN_HEADER_FENCE_CAP)`
  (`canonical-model/src/document-generation.ts:747`). X5 alone can use 8 cells; a rule set reading 5 fields plus 4 fence
  fields added later would silently cut the Discount % cell, and the invoice would issue at the old percent. So:
  - apply counts **both members** (the `bill` generation's cells and the rule set's cells) and refuses when **either**
    is applied and the sum passes 12: `{label} reads too many fields to hold an invoice line; at most 12 fields,
    including the customer, currency and company, may hold a drafted line.`;
  - the runtime never slices: a fence list longer than 12 refuses the press (`billingRules.fenceOverflow`) and nothing
    is drafted.
- **Digest.** The rule set's digest joins X5's `declaration_digest` (N3). A Generate row gets one too: today it has
  none, and this adds the column use. So editing a rule makes draft rows stale and re-drafted on the next press, while
  issued rows are never touched.

### 4.2 Storage and migration (one migration, slice 1; number assigned at merge by `scripts/renumber-migrations.mjs`)

- `platform.open_item_supplied_lines.adjustments jsonb NULL` holds
  `{grossCents, steps:[{ruleId, kind, rate|null, cents}], netCents, companionOf|null}`, with CHECK `netCents ≥ 0`,
  `grossCents ≥ 0`, and steps ≤ 12. It is added to the 0139 immutability trigger's compared list. It is evidence only:
  issue and posting read the line amount, never this column.
- **New supplier ID `northstar.billing:capability.rules_charge`** for `addCharge` rows, with `consume_once`.
  **Correction (F2):** the first draft named `northstar.billing:rules.charge`, which `open_item_supply_lines` refuses
  (`openItem.supplyUnbound`): supplier IDs must match `^northstar\.[a-z][a-z0-9]*:capability\.[a-z][a-z0-9_]*$`
  (`0082:84`, `0093:120`, B: 0139). Its keys:
  - fixed: `[source type, 'rule', rule id, source, occurrence]`, where `occurrence` is the source itself;
  - `percentOf`: `[source type, 'rule', rule id, source, base supply key digest]`, one companion per base line.
  Because the supplier is its own, the 0139 index holds the charge once **across both pressers** (Generate and Bill on
  the *same* source record; two records are two fees, A5b).
- The v6 definition gains `billingRules` (absent keeps every byte, as the `documentTaxes` pattern does). It takes a new
  reader rung, as every new billing key family does (`billing.ts:5-56`).
- The X5 bill target arm gains the `schedule` kind and `costFieldId`. Both are additive under A12. No storage change.
- **Retainage (slice 5)** adds `platform.open_item_holdbacks` and `platform.open_item_holdback_events`:
  - holdbacks: `(tenant, env, legal_entity, item_id, amount numeric ≥ 0, rate, basis jsonb, invocation_id)`, one row per
    item, **append-only** (no stamp column: A8d);
  - events: `(…, item_id, kind 'release'|'reverse', at, by, invocation_id)`, append-only; a holdback is released when its
    last event is `release` (A8c: a release can be reversed by a later event, never by an update);
  - both withheld from the runtime role, written only by the issue executor and the release / reverse operations;
  - the rate is read at **draft**, fenced as a cell, and frozen on the supplied row's `adjustments`; the issue executor
    copies it from there and never reads the declaration or the customer (A8e).
- Pre-tenant: everything above is additive. A refused transition is a re-baseline (ADR-0066).

### 4.3 What the ledger sees, and what void reverses

| Gap | What posts at Issue | What Void posts | What Void releases |
|---|---|---|---|
| (b) discount | Cr role = **net**; tax on net; Dr receivable = Σnet + tax. No discount leg (door R1). | exact mirror (0083:282-286) | the line's supplied row; the next press recomputes with the rules in force **then** |
| (c) added charge | Cr its own role (e.g. waiver income) = its net; taxed by its own code | exact mirror | the companion row with its base; both are re-drafted once |
| (c) exemption | nothing for that charge | — | — |
| (d) no charge, `zeroLine` | a 0.00 line: its leg is dropped (`amount>0`, 0103:252). If the whole invoice is 0, `zeroTotal`: **no entry** (0103:241), state `settled` | whole invoice 0: nothing, through the `zeroTotal` void branch (0083:279-281), **reachable only with A1**. A 0.00 line on a non-zero invoice: the mirror, after unapply if paid | the zero rows, so warranty denied later bills on the next press |
| (a) progress stage | Cr role = stage amount; tax on it; Dr receivable = total (retainage included, §5) | exact mirror; the holdback is no longer live (its item is void; nothing written, A8d) | the stage row; the stage is due again under the cap (§3.2) |
| (e) margin | nothing: cost never posts in v1 (door R4) | — | — |

**A zero line from a rule is drafted, not skipped.** This narrows X5 N6, which skips zero lines, only for lines a rule
zeroed: the row holds the evidence (`gross 85.00, Warranty — no charge`) and the key is consumed (door R10). A line whose
own Amount is zero is still skipped (N6 unchanged). `chargeSetOf` keeps skipping zero *differences* (`:276`). The rules
stage runs after it on positive gross differences, so a plan charge zeroed by a rule is drafted at 0.00 and allocated in
coverage.

**A1 · Void of a 0.00 invoice (slice 1, Critical: executor).** A consumed key is only released by void, and void refuses a
`settled` item, so without a change a rule-zeroed line is consumed for good: RP-4's warranty is denied, void says
`openItem.notOpen`, Bill says `alreadyInvoiced`, and 220.00 can be billed only as a hand-typed line no key protects.
**Chosen:** void also accepts a `settled` item **whose total is 0 and on which nothing is applied** (applied figure 0
and no application ledger sum). The core already has the SQL for it: `open_item_post` takes the `zeroTotal` void branch
(0083:279-281) and posts nothing. Void releases the supplied rows as for any void, withdraws the tax assessment (a
0.00 one) and moves the item to Void. A settled item with a non-zero total still refuses `openItem.notOpen`. The other
option (an all-zero press does not consume) was rejected: it re-drafts the 0.00 lines on every press and leaves no
fence on the issued zero invoice. Control C15. **A 0.00 line on a paid, non-zero invoice** is released only by voiding
that invoice, which needs an unapply of the payment first (void refuses `openItem.applied`, `:1735-1745`).

**Generate and per-cycle rounding (amended, A4).** Billing drafts a *difference* per coverage key
(`billing-charge-set.ts:99-116`). Netting each difference separately would let rounding drift across supplements. But a
`time` component is **one cumulative occurrence per band for the whole rental** (`occurrenceId('time', band.id)`, no
period in it, `quote.ts:693-694`), so netting the whole cumulative gross at today's factor would re-price months already
issued: RO-3 at 600 a month, months 1-2 issued undiscounted (1,200), then 10% → month 3 would draft
round(1,800 × 0.9) − 1,200 = 420, not 540; the reverse (discount removed) would over-bill 120 against paid invoices.

So the rules stage nets cumulatively **only across live rows priced by the same rules**:

```
same  = live rows for this key whose stored steps (rule IDs, kinds, rates) equal the steps that apply now
other = every other live row for this key
draft = round_half_up((Σ gross entitlement − Σ grossCents(other)) × factor_now) − Σ netCents(same)
```

- Month 3 above: `other` = months 1-2 (no steps), so draft = round((1,800 − 1,200) × 0.9) − 0 = 540. Removing a 10%
  discount after months 1-2 at 10%: draft = round((1,800 − 1,200) × 1) − 0 = 600.
- A constant factor reduces to the cumulative formula (C6), so rounding never drifts across supplements.
- This mirrors how the engine already pins terms per pricing window (`termPins`, `quote.ts:384-425`) and discounts time
  window by window (`:470`, `:623-625`). The formula is a one-way door (R11): it sets amounts on later invoices.
- A negative draft still refuses `billing.negativeDifference` (`:261-271`) with the §7 sentence; when that invoice is
  paid, the sentence says to unapply the payment before voiding.
- An edited rule set changes `steps`, so it falls under `other` the same way: "issued rows are never touched" now holds
  for money too, not only for rows.

## 5. Retainage (gap a, optional; amended A8)

- **Recommended (door R2): a due-later portion of the same receivable.** Issue posts the full total to the receivable
  (above). `open_item_holdbacks` records `amount = round_half_up(stage base × r/100)`, on the **pre-tax** base, with the
  rate frozen at draft (A8e). Tax is charged in full at issue (door R12, A8f).
- **Due now (A8b).** *Retained outstanding* = `min(holdback, balance)` while the holdback is live and unreleased;
  *Due now* = `balance − retained outstanding`. So an invoice of 15,750.00 with 1,500.00 retained, paid in full, shows
  Due now 0.00 and Retained 0.00, never −1,500.00.
- **Never lost (A8a).** Ageing and the statement (X38) carry a **Retained** column beside the aged buckets, so a
  retained amount is always visible on the customer. A list **Unreleased retainage** shows every live, unreleased
  holdback, flagged when its source is in the schedule's last stage's states (the job is done; release is owed).
- A payment may exceed *Due now*. The holdback never refuses a payment.
- **Release retainage** is a `humanRequired` operation on the invoice. It appends a `release` event, posts nothing, and
  is refused on a void item or an already-released holdback (the last event is `release`), under the item row lock.
  **Reverse release (A8c)** appends a `reverse` event under the same grant, for a release pressed by mistake.
- **Live only while the item is live (A8d).** A holdback is live while its item is not void; void writes nothing to it.
  A re-billed stage gets a new holdback on its new item.
- Ledger effect: none beyond the issue entry, because accounts receivable already includes the retained amount.
- A separate *retainage receivable* account, if the owner's accountant wants one, would come later as an additive
  reclass entry at issue and release (door R2 says what that costs).

## 6. Scoping, grants, assistant

- **Company.** Rules read only records in the source's stored company. A customer is tenant-wide master data, read through the
  counterparty link the supplier already fences. **So a customer discount is the same in every company** (v1): a user
  of company B who can edit Acme changes the percent on company A's next invoices. A per-company discount would be a
  company-scoped field or table; owner question 13.
- **Grants.** `declareBillingRules` mints no operation and no grant. It changes what existing `humanRequired` presses draft,
  and the press preview shows the rule effects before the person confirms. The confirmation digest gains the
  per-line `steps`, so an assistant cannot propose a press whose discount differs from the one shown. **Release
  retainage** and **Reverse release** get one grant, copied from the document's issue grant, held at activation by
  all-permission roles only.
- **The fields a rule reads set prices (A6).** Main has no per-field write control (§1): anyone who can update a customer
  can set Discount % to 100 or tick Waiver exempt; a technician who can update a repair order can tick Warranty on their
  own job; anyone who can update a job can change Contract value. The press preview shows the effect, but the presser
  can be the same person. So:
  - the Customize approval screen of `declareBillingRules` (and of a schedule) lists, **for every field a rule reads,
    the roles that can write it today**, by name: `Discount % on Customer is written by: Sales, Office, Owner.`;
  - the drafter's preview carries the same list;
  - who may set a price-setting field is **owner question 14** and **door R13**; the recommended answer is a later
    per-field write grant, and until then the approval screen is the control.
- **Drafter.** Each slice ships a choice draft. The model is offered only catalog IDs (fields, roles, states, options)
  and labels. **It never proposes a percent, an amount or a contract value.** Those are typed by a person on the screen
  form or held in fields (the X5 D13 control, extended).
- **Screen form.** One "Billing rules" panel per record type:
  - a list of rules, each one sentence with three to five pickers;
  - a "Progress schedule" panel on the bill button form, with stages as rows, a share and its states;
  - a "Margin" panel on the record type (who may read cost, A9), no cost picker unless the owner ruled (R8).

## 7. Refusals (exact text owned by the slice; codes in brackets)

**Authoring** (`CUSTOMIZE_BILLING_RULES_INVALID`, `CUSTOMIZE_DOCUMENT_GENERATION_INVALID` for §3.2 and §3.3):

- `{type} does not bill: add a rate plan or a Bill button first.`
- `{field} is not a percent: choose a decimal field with at most 4 places.`
- `A percent must be more than 0 and at most 100.`
- `{field} is calculated; rules read stored values only.`
- `{rule} reads {field} on the line, but {scope} includes rate-plan charges, which have no line.`
- `{label} reads a customer field; choose the link to the customer.`
- `{rule} and {rule2} have the same name.`
- `The stages add up to {sum}%; the stages before "the rest" must add up to less than 100%.`
- `Make the last stage "the rest".` (A2d)
- `Only the last stage can be "the rest".`
- `{state} is not a state of {type}.`
- `{field} is the cost; it cannot be the billed amount.`
- `{field} is the cost; it cannot be copied onto the invoice.`
- `{field} is the cost; a price cannot be calculated from it.`
- `{field} is calculated from the cost; it cannot be {use}.` (taint rule, every apply, A9)
- `{type} already has a progress schedule.` (one per source type, A2e)
- `{rule} adds a fixed charge to a taxed invoice; choose its tax code.` (A5g)
- the 12-field fence sentence (§4.1), counted over both members (A7);
- the X1 role and tax-code sentences verbatim (`draftLinesProblem`, `packages/canonical-model/src/open-item.ts:1475`).

**Press** (plain sentences; named in the result unless marked *refuses*):

- `Hose on RP-4 is under warranty: 0.00 (was 85.00).`
- `Damage waiver not added: Beta Ltd is exempt.`
- `Call-out fee not added: it is in CAD and this invoice is in USD.` (A5f)
- `10% customer discount applied to 2 lines (−67.20).`
- *refuses* `billingRules.fenceOverflow`: `{label} reads more than 12 fields; nothing was drafted.` (A7)
- *refuses* `billingRules.percentBlank`: `Acme's Discount % is not a number between 0 and 100; fix it on Acme or clear it.`
  A blank percent is not an error: the rule does not apply.
- `Stage 2 (Fabrication done) is not due: J-30 is Approved.` Stages that are not due are listed. When nothing is due,
  the press *refuses* with `generate.nothingToDraft`.
- *refuses* `schedule.contractMissing`: `J-30 has no Contract value.`
- *refuses* `schedule.overbilled`: `J-30's stages would invoice 23,000.00 on a Contract value of 20,000.00; a credit is
  not billed here.` (A2: any press that takes the live stages past the contract)
- *refuses* `billing.negativeDifference` (existing code, new sentence for rule-netted keys): `Acme's discount changed
  after RO-3 was invoiced for this period; void that invoice to re-bill it (unapply its payment first if it is paid).`

**Issue:** X5's `lineSourceChanged` sentence, naming the field. For example: `Acme's Discount % changed after the
invoice was drafted; press Generate charges on RO-3 again.`

**Void** (A1): a settled 0.00 invoice voids; `FN-000031 is settled; only a 0.00 invoice with nothing applied can be
voided once settled.` for the rest (`openItem.notOpen`, existing code).

**Release:**

- `FN-000031 has no retainage.`
- `Retainage on FN-000031 was released on {day} by {person}.` (from the stored event)
- `Retainage on FN-000031 is not released.` (reverse)
- `FN-000031 is void.`

## 8. Races and replay

| Race | Outcome |
|---|---|
| Double press, same request key | gateway replays the stored receipt (existing) |
| Generate on RO-3 and Bill on RP-4 both add the per-record "call-out fee" | two records, two fees by design (A5b; the key holds source type and source) |
| Generate and Bill on the **same** record both add its call-out fee | rules-charge supplier key + `consume_once` index: the second press finds it live and does not add it again; raced past the review → `openItem.supplyDuplicate` (control C3) |
| Customer's Discount % edited after drafting | issue refuses on the customer fence cell; next press re-drafts at the new percent |
| Customer's Discount % edited after issue | nothing changes on the issued invoice; later cycles price **only the new gross** at the new percent (A4, §4.3; F3 corrected: the first draft's formula re-priced issued periods) |
| Rule set edited (new release) after drafting | digest differs → stale → re-drafted on next press; issued rows untouched |
| Warranty unticked after a 0.00 draft | fence cell moved → issue refuses; next press drafts 85.00 |
| Warranty unticked after the 0.00 invoice is issued | key consumed: `alreadyInvoiced` (X5) — void the settled 0.00 invoice (A1: posts nothing, releases the rows) and press again |
| Warranty unticked after a non-zero invoice with a 0.00 line is issued and paid | unapply the payment, void, press again (void refuses `openItem.applied`) |
| RP-4 cancelled after its lines and call-out fee were drafted | X5 withdraws the lines (N5); the fee has no live base row left and is withdrawn with them (A5d) |
| Two people press Bill progress on J-30 | generation key serializes; second finds stage 1 live: `nothingToDraft` |
| Contract value changed after stage 1 issued, stage 2 drafted | fence cell → stage 2 stale, re-drafted at 40% of the new value under the cap; the rest absorbs at its press |
| Contract value cut below what the next stage would bring the total to | `schedule.overbilled`, nothing drafted (A2b) |
| Schedule edited after stage 1 issued (stage removed or added) | stage IDs recorded, never re-minted; a removed stage's rows still count in *live* (A2, C20) |
| Rest pressed while stage 1 is being voided | the void releases under the item lock; the rest reads *live* under the generation key: it sees stage 1 either live (and reserves nothing for it) or released (and reserves its amount); never both (C21) |
| J-30 moves back from Fabrication to Approved after stage 2 drafted | stage 2's hold no longer met → issue refuses; next press withdraws it (X5 N5) |
| Stage invoice voided | rows released; stage is due again under the cap (the last unbilled stage takes the exact remainder); the holdback is no longer live, nothing written |
| Release retainage pressed twice | event appended under the item row lock; second refuses with the "already released" sentence (C24) |
| Activation during a press | release write fence (existing): old release or refusal and retry |

Replay: rules are release data, and a replayed receipt is digest-checked against the input that was drafted. The
confirmation digest includes the per-line steps (§6), so a retried press under a new rule set is a new press, never a
replay that carries the old discount.

## 9. Tests and expected-red controls (one per silent-harm claim; mutation restored after)

| # | Slice | Claim | Test (file :: case) | Expected-red control → assertion |
|---|---|---|---|---|
| C1 | 1 | Discount nets the line once and tax is on the net | `test/unit/billing-rules.test.ts` :: "10% of 600.00 and 72.00 → 540.00, 64.80"; `test/postgres/billing-rules-bill.test.ts` :: "posts Cr 540.00, Cr 64.80, GST 30.24, Dr 635.04" | round per step instead of once → 3-percent compounding case differs by 0.01 |
| C2 | 1 | Warranty line drafts at zero and is consumed, the invoice posts nothing, void posts nothing | bill :: "RP-4 warranty: 0.00 lines, zeroTotal, settled, no ledger entry; denied: void posts nothing, next press drafts 220.00" | skip zero lines in the rules stage (N6 everywhere) → "consumed" case re-drafts 85.00 after warranty is denied without a void |
| C3 | 3 | An added charge is billed once per record across both suppliers | `billing-rules-charge.test.ts` :: "Generate and Bill on one record raced: one call-out fee"; review bypassed → `supplyDuplicate` | key the charge under each presser's supplier → two fees |
| C4 | 1 | A read field holds the drafted line | bill :: "Acme's Discount % edited after drafting: issue refuses" | omit customer cells from the fence → issue succeeds at the old percent |
| C5 | 1 | Editing a rule re-drafts drafts, never issued lines | bill :: "rule 10%→15%: draft re-drafted; issued invoice unchanged" | drop rules digest from `declaration_digest` → old percent issues |
| C6 | 2 | Generate nets cumulatively per coverage key | `billing-rules-generate.test.ts` :: "three supplements of 33.33 at 10% net to round(99.99×0.9)=89.99, not 3×30.00" | net each difference → 90.00 |
| C7 | 3 | An exempt customer gets no added charge; un-exempting adds it on next press, for drafted bases only | charge :: "Beta exempt: no waiver; untick with rent drafted: next press re-drafts rent and adds 72.00; with rent issued: no waiver for it" | evaluate `exemptWhen` on the press-time customer without fencing → issued invoice disagrees with Beta's stored flag at issue |
| C8 | 4 | Stages always total the contract | `docgen-schedule.test.ts` :: "30/40/rest of 50,000 → 15,000/20,000/15,000; contract to 52,000 → rest 17,000"; property test over random contracts and percents | compute the rest as `round(contract × remaining%)` → property fails by 0.01 |
| C9 | 4 | A stage bills once | schedule :: "two presses at Approved: one stage-1 row; bypass review → supplyDuplicate" | `consume_once = false` on stage rows → two rows |
| C10 | 4 | Contract below billed refuses, never a negative line | schedule :: "contract cut to 30,000 after 35,000 issued: overbilled" | clamp the rest at zero → silent under-recovery 5,000 unnoticed |
| C15 | 1 | A settled 0.00 invoice voids, posts nothing, releases its keys; a settled non-zero one still refuses (A1) | bill :: "warranty denied: void FN 0.00 → void, no entry, next Bill drafts 220.00"; "paid 231.00: void refuses notOpen" | void refuses every `settled` item (main) → denied warranty case `notOpen` |
| C16 | 1 | The fence never drops a rule's cell (A7) | `billing-rules-customize.test.ts` :: "5 rule fields + 8 X5 cells refused at either apply"; bill :: "13 cells: press refuses, nothing drafted" | restore `slice(0, 12)` in `billFenceKeys` → press drafts and the Discount % edit issues at the old percent |
| C17 | 1 | Every field a rule reads names its writers on the approval screen (A6) | `billing-rules-customize.test.ts` :: "preview lists the roles that write Discount % and Warranty" | drop the writers list → case fails |
| C18 | 2 | A changed discount prices only new gross (A4) | generate :: "discount changed after month 2 issued: month 3 bills 540.00, months 1-2 unchanged"; "discount removed: 600.00" | net the whole cumulative gross at today's factor → 420.00 |
| C19 | 4 | Stages never pass the contract (A2 a-c) | schedule :: "void stage 1 after contract 52,000 and rest issued: stage 1 re-bills 15,000"; "contract cut to 20,000: stage 2 refuses overbilled"; "rest before stage 2: 15,000 then 20,000" | drop the cap (bill `round(C×p)` always) → 52,600 / 23,000 / 70,000 |
| C20 | 4 | A schedule edit keeps stage IDs; a removed stage still counts (A12) | schedule :: "stage 1 issued, schedule edited: same stage ID, no second stage-1 row; stage removed: rest still subtracts it" | re-mint stage IDs on edit → stage 1 billed twice |
| C21 | 4 | The cap holds while a stage is voided under the rest's press (A12) | schedule :: "rest raced with void of stage 1: total ≤ contract" | read *live* outside the generation key → total exceeds contract |
| C22 | 1, 4 | Rules never touch stage rows (A3) | schedule :: "10% off all lines: stage 1 drafts 15,000.00" | hand stage rows to the rules stage → 13,500.00 |
| C23 | 3 | A charge row is held and withdrawn with its source (A5d) | charge :: "RP-4 cancelled after drafting: call-out fee withdrawn" | omit `hold` on charge rows → 95.00 issues alone |
| C24 | 5 | Retainage is never lost or negative (A8 a, b) and releases once | `retainage.test.ts` :: "unreleased holdback in ageing's Retained column and the list"; "paid in full: Due now 0.00"; "release twice: refused" | drop the column / use `balance − holdback` / skip the last-event check → each case fails |
| C25 | 6 | A role without the permission sees no cost (A9) | `billing-rules-margin.test.ts` :: "a role without readCost reads RP-4 and the margin read: no cost" | grant the margin read to every reader → cost visible |
| C26 | 6 | The taint rule holds over the whole release (A9) | customize :: "margin added after the Bill button, then used as a copy source: refused" | check only at the Bill button's apply → accepted |
| C11 | 5 | Retainage never changes the journal | `retainage.test.ts` :: "issue with 10%: entry equals the no-retainage entry; release posts nothing; void mirrors" | post a holdback leg → entry differs |
| C12 | 6 | Cost never reaches an invoice or a price | `docgen-bill-customize.test.ts` :: one case per §7 cost refusal; bill :: "invoice line cells hold no cost value" | drop the copy refusal → cost appears on the invoice line |
| C13 | 1-6 | Drafter proposes no number | `ai-draft-kinds.test.ts` :: "billing rules drafts carry IDs and labels only" | allow `value` in the drafted percent → case fails |
| C14 | 1-6 | Apply-accepted ⇒ compiled; replay verbatim | `billing-rules-customize.test.ts` :: "every accepted rule set compiles"; `customization-upgrade-replay.test.ts` :: "declareBillingRules replays verbatim" | re-derive `ids` on replay → replay case |

Non-control tests:

- one case per §7 sentence;
- preview text (`render.ts`);
- the fixed rule order;
- a blank percent and a blank Warranty, which do not apply;
- a 12-field fence overflow;
- `show: 'omit'`;
- a customer cell lock-order case under two raced presses (no `40P01`).

## 10. Slices (each shippable; each ends with "Test it yourself", under ten minutes)

| # | Delivers | Depends | Critical |
|---|---|---|---|
| 1 · Rules on Bill | `declareBillingRules` with `percentOff` and `noCharge` for X5 `bill` sources; the rules stage; `adjustments` column and its trigger; fence cells on the customer; digest; zero lines drafted when rule-zeroed; invoice `show` cells; screen panel; drafter; **A1** void of a settled 0.00 invoice; **A6** writers listed on the approval screen; **A7** the fence cap counted over both members, refusing and never slicing | **X5-DOCGEN-2** (0139, `docgen-bill.ts`; built on its branch until it lands) | yes: `db/migrations/**`, executor void; read owed (money) |
| 2 · Rules on Generate | the same rules for rate-plan charges (`components` scope), netting by §4.3's amended formula (A4), digest on Generate rows | slice 1 | money; `billing-generate.ts` |
| 3 · Added charges | `addCharge` (fixed with currency, field, `percentOf` companions), `exemptWhen`, the `capability.rules_charge` supplier, hold/fence/withdraw (A5) | slice 2 | yes: `db/migrations/**` (supplier reader grant) |
| 4 · Progress schedule | `lines.kind:'schedule'` on X5 `bill`, recorded stage IDs, required rest stage, the cap (A2), one schedule per source type, rules never on stages (A3), preview | X5-DOCGEN-2 merged; **slice 1** (A3 ties it to the rules stage) | money |
| 5 · Retainage | `retainage` key frozen at draft, `open_item_holdbacks` and events, Release and Reverse operations and grant, due-now/retained on invoice, statement and ageing, unreleased list (A8) | slice 4 | yes: `db/migrations/**`, executor issue |
| 6 · Margin | cost in a platform table, the margin read and its minted permission, the taint rule over the release (A9) | slice 1; TIME-CLOCK slice 6 for the cost write | reader grant |

A read is recommended after slices 1, 2, 3, 4 and 5 (3: new supplier and migration; 5: the executor writes the holdback
at issue).

**Test it yourself.**

1. **Slice 1.** In Customize, add *Discount %* to Customer and *Warranty* to Repair order. Declare rules: 10%
   off all lines when the customer has one, and no charge when Warranty is ticked. Then:
   - press Bill on a repair for Acme: the lines show −10%;
   - tick Warranty and press again: the lines go to 0.00 and the draft re-drafts;
   - issue the invoice: there is no journal entry and it is Settled;
   - untick Warranty on the issued repair, void the 0.00 invoice (no entry), press Bill: 220.00 less 10%;
   - on a fresh draft, untick Warranty: the invoice refuses to issue until you press again;
   - the approval screen lists who can write *Discount %* and *Warranty*.
2. **Slice 2.** On a rental with a plan, press Generate for Acme: rent at −10%. Issue it and read the journal: Cr rent
   net, GST on net. Void it: the mirror entry.
3. **Slice 3.** Add "Damage waiver 12% of rent" and tick *Waiver exempt* on Beta. Generate for Acme shows a waiver line;
   Generate for Beta shows none and names why.
4. **Slice 4.** Build *Job* with *Contract value* and states Approved, Fabrication, Installed. Add a progress schedule of
   30, 40 and the rest. Move the job through the states and press at each: 15,000, then 20,000, then 15,000. Change the
   contract before the last press and watch the rest absorb the change. Cut the contract below what is billed: refused.
5. **Slice 5.** Add retainage of 10%. The invoice shows *Retained 1,500.00*, the journal is unchanged, ageing shows it
   in *Retained*, and Release clears the holdback. Pay in full: Due now 0.00.
6. **Slice 6.** Approve time on RP-4. As the owner, the margin read shows cost 57.00 and margin 78.00; as a technician,
   no cost anywhere. Try to copy a margin value to the invoice: refused.

## 11. One-way doors (close at the first tenant; re-baselined freely before, ADR-0066)

1. **R1 · A discount posts as a net line, not as a discount leg.** Income shows net revenue. A *discounts given*
   contra-revenue account would need a debit counter leg in the posting plan, which is a kernel change. Adding it later
   is possible: the evidence (`grossCents`, steps) is kept on every row from slice 1, so it could be restated.
2. **R2 · Retainage is a due-later portion, not a ledger account.** Accounts receivable includes retained amounts. A
   separate account later would be an additive reclass entry at issue and release.
3. **R3 · Rule order** (no-charge → added charge → no-charge `allLines` on added charges → percent off, compounding, one
   rounding, half up). Changing it changes amounts on re-drafts.
4. **R4 · Labour cost does not post.** Margin is a read. Posting labour cost (WIP or cost of sales against a payroll
   clearing account) is its own design, because payroll is outside the product.
5. The supplier ID `northstar.billing:capability.rules_charge` (F2 corrected) and the stage key `[source type, 'schedule',
   document, source, stage id]` with recorded stage IDs. Renaming either un-consumes billed lines (as X5 door 2).
6. **Money rounding.** Billing quotes and rules round half up. Derived values and tax round half away from zero. These
   are equal for the non-negative values billing allows. TIME-CLOCK §9 designs **half-even** for cost (Q6 below).
7. **R7 · Retainage release is an event, reversible only by a later event** (A8c). The event history is the evidence.
8. **R8 · Who reads cost** (A9): a protected platform read behind a minted permission (recommended), or a stored line
   field every reader sees (owner ruling required).
9. **R9 · `allLines` never includes stage rows** (A3). Allowing discounts on stages later moves the cap and the rest onto
   gross and needs retainage to name its base.
10. **R10 · A rule-zeroed line consumes its key** (the N6 narrowing), released only by void (A1).
11. **R11 · The cumulative-netting formula** (A4, §4.3) sets amounts on later invoices.
12. **R12 · Tax in full at issue on retained amounts** (A8f): tax remitted on issued invoices cannot be re-timed later
    without credits.
13. **R13 · Price-setting fields have no write control of their own** (A6): the approval screen lists their writers; a
    per-field write grant is later work.
14. **R14 · The shape of `adjustments`** (`grossCents`, `steps`, `netCents`, `companionOf`): R1's later restatement and
    the A4 formula both rely on it.
15. **R15 · Stages are due by state membership**, not by history, and **companions are never drafted for issued bases**
    (A5c). Changing either changes what later presses bill.

## 12. Owner questions, each with a recommended answer

1. **Where does a discount post?** Recommend **net on the income line** (R1). The gross and the percent are printed on
   the invoice line and kept as evidence. Ask the accountant whether a *discounts given* account is required; if it is,
   that becomes a later kernel slice.
2. **Retainage: due-later portion or separate account?** Recommend **due-later portion** (R2), with tax charged in full
   at issue. **Ask the accountant**: in Canada, GST/HST on a holdback may become payable only when the holdback is paid
   or due. Charging it at issue collects it earlier, never later. If the accountant wants it deferred, retainage needs a
   tax-point split, which is a TAX-2 change and its own slice.
3. **Retainage on the pre-tax amount or on the total?** Recommend **pre-tax**.
4. **Show warranty and no-charge work on the invoice at 0.00, or leave it off?** Recommend **show at 0.00** (`zeroLine`).
   The customer sees what was done, and a later denial of warranty is caught by the fence. `omit` stays available per
   rule.
5. **An exempt customer: no waiver line, or a 0.00 waiver line?** Recommend **no line** (`addCharge.exemptWhen` adds
   nothing), with the press result naming the exemption.
6. **Cost rounding.** Recommend that TIME-CLOCK's cost uses **half away from zero** like every other money value. The
   difference matters only at exactly half a cent, so one rule keeps margin reads reconciling with the line values.
7. **Progress stages billed automatically on a state move?** Recommend **no, a person presses** (as X5 Q8). The button
   lists what is due; X2's standing grant may automate it later.
8. **Several percent rules on one line: compound or add?** Recommend **compound, rounded once** (R3). 10% customer and 5%
   promotion give 14.5% off, never 15%. This matches how plan discounts already compute.
9. **A customer discount for every invoice, declared once on the invoice type instead of per billed record type?**
   Recommend **per billed record type now** (conditions read that record's fields). The preview of a second type names
   the first type's matching rule. A document-level customer rule can be added later without changing stored shapes.
10. **Contract value reduced below what has been invoiced?** Recommend **refuse and name it** (`schedule.overbilled`)
    until credit notes exist (X5 slice 4). Never bill a negative line.
11. **Margin on parts.** Recommend that slice 6's margin read takes the parts cost from the stock cost frozen per
    issued movement (X22, the kernel's `freezeStockCosts`), not from a typed field. Labour cost comes from time approval.
    A business without stock enters a Cost field by hand only under question 12's ruling.
12. **Who may read cost and margin?** (A9, R8) Recommend **only roles holding the minted *read cost* permission**, with
    cost kept out of line fields. If the owner accepts that every reader of the record sees a typed cost, record it as
    an owner ruling.
13. **A customer discount per company?** (A6) Recommend **tenant-wide in v1** (the customer is tenant-wide master data);
    a per-company percent is a later company-scoped field.
14. **Who may set a price-setting field** (Discount %, Waiver exempt, Warranty, Contract value)? (A6, R13) Recommend the
    approval screen's writers list now and a per-field write grant later; the owner decides whether a technician may
    tick Warranty on their own job.

## 13. Amendments from the design read (index)

| # | Where folded | Before |
|---|---|---|
| A1 | §0, §1 (F1), §4.3 (void of a settled 0.00 invoice), §7 Void, §8, C2, C15, R10 | slice 1 |
| A2 | §0, §3.2 (rest required, the cap, recorded stage IDs, one schedule per source type), §7, §8, C19 | slice 4 |
| A3 | §0, §3.1 (`allLines` never a stage), §3.2 fence, C22, R9; §10 slice 4 depends on slice 1 | slice 1 / 4 |
| A4 | §4.3 (formula), §8 (F3), C18, R11 | slice 2 |
| A5 | §3.1 (per record, never for history, held, currency, tax, rounding), §4.2 (F2), §7, §8, C3, C7, C23, R3, door 5 | slice 3 |
| A6 | §1, §6 (writers listed, tenant-wide discount), C17, Q13, Q14, R13 | slice 1 |
| A7 | §4.1 (counted over both members; refuse, never slice), §7, C16 | slice 1 |
| A8 | §4.2 (events, frozen rate), §5, §7, §8, C24, R7, R12 | slice 5 |
| A9 | §0, §1, §3.3 (protected read, minted permission, taint rule, F4), C25, C26, Q12, R8 | slice 6 |
| A10 | F1-F4 corrected in place; packet record Claims corrected | now |
| A11 | §11 R7-R15 | now |
| A12 | §3.2, §8, C20, C21 | slice 4 |
