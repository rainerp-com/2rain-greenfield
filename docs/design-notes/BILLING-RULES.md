# BILLING-RULES · progress billing, discounts, default charges, no-charge work and margin as generic blocks

Design only, no product code. Cloud lane, 2026-12-10. **Tier: Critical (money).** Every `file:line` is on `origin/main`
`506750fd6` unless marked **B:** (on `origin/packet/X5-DOCGEN-2`, slice 2 of X5-DOCGEN, in progress, not merged).
Packet record: `docs/execution/packets/BILLING-RULES-DESIGN.md`.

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
each shown as "Warranty — no charge". The total is 0.00 and Issue posts **no journal entry** (disposition `zeroTotal`).
The customer still gets a numbered invoice that shows the work. A per-line variant works the same way: only the line
whose own *Warranty* box is ticked goes to zero.

**Fabrication progress (gap a).** Job J-30 has a *Contract value* of 50,000.00 and a schedule of three stages: 30% at
**Approved**, 40% at **Fabrication done**, and the rest at **Installed**. Retainage is 10%. When the job reaches Approved,
**Bill progress** drafts "Stage 1 of 3 — Approved, 30% of 50,000.00" at 15,000.00, plus GST 750.00, for a total of
15,750.00, with 1,500.00 retained. Issue posts **Dr receivable 15,750.00 / Cr fabrication income 15,000.00 / Cr GST
payable 750.00**. The invoice shows *Due now 14,250.00 · Retained 1,500.00*. Stage 2 drafts 20,000.00. Suppose a change
order then raises the contract to 52,000.00. Stage 3 is **the rest**: 52,000.00 − 15,000.00 − 20,000.00 = 17,000.00, so
the three stages always add up to the contract exactly. A person presses **Release retainage** when the job closes; that
act makes no journal entry.

**Labour margin (gap e).** A labour line on RP-4 has 1.5 h at a charge rate of 90.00, so its Amount is 135.00 and that
is what gets billed. Its *Cost* is 57.00 (the worker's dated cost rate of 38.00, frozen by time approval) and its
*Margin* is 78.00. Both are internal: neither ever reaches the invoice. A work-order total margin sums the lines.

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
  A void of a `zeroTotal` issue posts nothing (`0083:279-281`).
- There is no credit-note capability. The executor has issue, apply, void and unapply only (`:92`).

**Expressions, conditions, triggers.**

- A stored derived value is same-row add/subtract/multiply, rounded once half away from zero
  (`packages/customization/src/derived-value.ts:38-61`; `packages/canonical-model/src/line-totals.ts:47-56`, `:757`).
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
- A ledger cost object can tag income and expense lines (`db/migrations/0102_ledger_cost_objects.sql:30-40`), but the
  open-item plan emits none (`0103:266-268`).

**Verdict.**

- Three gaps need a new block: (a) the schedule, (c) the declared exemption and added charges, and (d) a priced-at-zero
  line that is drafted rather than skipped.
- (b) is half-built: the plan discounts exist, but all-lines discounts and discounts on X5 lines are missing.
- (e) needs one write (the cost onto the labour line) and two refusals. Everything else is existing derived values.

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
  z.strictObject({ kind: z.literal('allLines') }),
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
                     z.strictObject({ kind: z.literal('fixed'), money: z.string().regex(/^\d{1,9}(\.\d{1,2})?$/u) }),
                     z.strictObject({ kind: z.literal('fixedField'), fieldId: id }),           // money field on the source
                     z.strictObject({ kind: z.literal('percentOf'), rate: percent, base: scope }),
                   ]),
                   roleId: id.optional(), taxCode: TaxCodeRefSchema.optional(),           // X1 shape, as X5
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
3. `percentOff`: applied to every in-scope line, added charges included. Several matching percents **compound**, and
   the line is rounded **once**: `net = round_half_up(gross × Π(1 − pᵢ/100))`. This is the existing plan discount
   arithmetic (`quote.ts:476-482`), and the plan's own discount is already inside `gross`.

The preview states this order in one sentence.

### 3.2 `bill.lines.kind: 'schedule'` (gap a, extends X5's `bill`; no new member)

```ts
// added arm of B:document-generation-schema.ts lines union (A12 made room for it)
z.strictObject({
  kind: z.literal('schedule'),
  contractFieldId: id,                              // stored money field on the source header, scale <= 2
  stages: z.array(z.strictObject({
    id, label: z.string().min(1).max(60),
    share: z.union([z.strictObject({ percent: z.string().regex(/^\d{1,3}(\.\d{1,4})?$/u) }),
                    z.strictObject({ rest: z.literal(true) })]),   // exactly one stage is the rest, and it is last
    states: z.array(id).min(1).max(12),            // the source states in which this stage is due (and held)
  })).min(1).max(12),
  role: z.strictObject({ roleId: id }).optional(), // X1: required iff the document has a line role field
  taxCode: TaxCodeRefSchema.optional(),
  retainage: percent.optional(),                    // §5; absent = none
})
```

**Stage shares.**

- The percents of the non-rest stages must be > 0, and their sum must be < 100. The single `rest` stage takes the
  remainder, so the shares always total 100 exactly and are never rounded to 100.
- A schedule without a rest stage must sum to exactly 100 percent. Apply refuses any other sum, by name.

**Stages are due by state membership, not by history.** Lifecycles in Customize are not linear, so a stage is due while
the source is in one of its `states`. The owner lists the state and the later ones: Approved, Fabrication, Installed,
Closed. The same list is the stage row's `hold` (X5 N5).

**Keys.** A stage row's key is `[source type, 'schedule', document, source, stage id]`, with `consume_once`. One
schedule `bill` per (source type, document) is allowed, exactly as X5 allows one per (line table, document). The same
source may also have its ordinary line-table `bill`, for extras.

### 3.3 Margin (gap e): two optional keys, no new member

- **On X5 `bill.lines` (relation kind):** `costFieldId?`, a stored money field of the line, declared as cost. Apply then
  refuses three things:
  - `amountFieldId` equal to `costFieldId`;
  - a `copy` pair whose `from` is `costFieldId`, or a derived value whose inputs include it;
  - `bindRatePlan` or `addCharge` reading it.
  So **cost never prices a line and never reaches an invoice**.
- **TIME-CLOCK slice 6** (owed, X5 §9.2): time approval writes the frozen cost (TIME-CLOCK §9: dated worker rate ×
  seconds ÷ 3600) into the declared cost field when it writes the labour line. It writes the charge rate from the
  business-kept field (X5 Q9).
- **Margin** is an ordinary `addDerivedValue` on the line (`Amount − Cost`) and a `total` on the header. The drafter
  proposes both when it proposes a cost field. No new code.
- **Billed margin** (after discounts and no-charge) is a read: `platform.billing_rules_billed_by_source(entity, record)`
  returns, per line, the net on live and issued supplied rows (from the evidence in §4.2). It is slice 6.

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
  Apply refuses a rule set that would push any generation past 12: `{label} reads too many fields to hold an invoice
  line; at most 12 fields, including the customer, currency and company, may hold a drafted line.`
- **Digest.** The rule set's digest joins X5's `declaration_digest` (N3). A Generate row gets one too: today it has
  none, and this adds the column use. So editing a rule makes draft rows stale and re-drafted on the next press, while
  issued rows are never touched.

### 4.2 Storage and migration (one migration, slice 1; number assigned at merge by `scripts/renumber-migrations.mjs`)

- `platform.open_item_supplied_lines.adjustments jsonb NULL` holds
  `{grossCents, steps:[{ruleId, kind, rate|null, cents}], netCents, companionOf|null}`, with CHECK `netCents ≥ 0`,
  `grossCents ≥ 0`, and steps ≤ 12. It is added to the 0139 immutability trigger's compared list. It is evidence only:
  issue and posting read the line amount, never this column.
- **New supplier ID `northstar.billing:rules.charge`** for `addCharge` rows, with `consume_once`. Its keys:
  - fixed: `[source type, 'rule', rule id, source, occurrence]`, where `occurrence` is the source itself;
  - `percentOf`: `[source type, 'rule', rule id, source, base supply key digest]`, one companion per base line.
  Because the supplier is its own, the 0139 index holds the charge once **across both pressers** (Generate and Bill on
  one source).
- The v6 definition gains `billingRules` (absent keeps every byte, as the `documentTaxes` pattern does). It takes a new
  reader rung, as every new billing key family does (`billing.ts:5-56`).
- The X5 bill target arm gains the `schedule` kind and `costFieldId`. Both are additive under A12. No storage change.
- **Retainage (slice 5)** adds `platform.open_item_holdbacks`:
  - columns: `(tenant, env, legal_entity, item_id, amount numeric ≥ 0, basis jsonb, released_at, released_by, invocation_id)`;
  - one row per item; append-only except the single `released_at` stamp;
  - it is withheld from the runtime role, and written only by the issue executor and the release operation.
- Pre-tenant: everything above is additive. A refused transition is a re-baseline (ADR-0066).

### 4.3 What the ledger sees, and what void reverses

| Gap | What posts at Issue | What Void posts | What Void releases |
|---|---|---|---|
| (b) discount | Cr role = **net**; tax on net; Dr receivable = Σnet + tax. No discount leg (door R1). | exact mirror (0083:282-286) | the line's supplied row; the next press recomputes with the rules in force **then** |
| (c) added charge | Cr its own role (e.g. waiver income) = its net; taxed by its own code | exact mirror | the companion row with its base; both are re-drafted once |
| (c) exemption | nothing for that charge | — | — |
| (d) no charge, `zeroLine` | a 0.00 line: its leg is dropped (`amount>0`, 0103:252). If the whole invoice is 0, `zeroTotal`: **no entry** (0103:241) | nothing, `zeroTotal` void (0083:279-281) | the zero rows, so warranty denied later bills on the next press |
| (a) progress stage | Cr role = stage amount; tax on it; Dr receivable = total (retainage included, §5) | exact mirror; the holdback row is closed with the item | the stage row; the stage is due again; the rest recomputes |
| (e) margin | nothing: cost never posts in v1 (door R4) | — | — |

**A zero line from a rule is drafted, not skipped.** This narrows X5 N6, which skips zero lines, only for lines a rule
zeroed: the row holds the evidence (`gross 85.00, Warranty — no charge`) and the key is consumed. A line whose own Amount
is zero is still skipped (N6 unchanged). `chargeSetOf` keeps skipping zero *differences* (`:276`). The rules stage runs
after it on positive gross differences, so a plan charge zeroed by a rule is drafted at 0.00 and allocated in coverage.

**Generate and per-cycle rounding.** Billing drafts a *difference* per coverage key (`billing-charge-set.ts:99-116`).
Netting each difference separately would let rounding drift across supplements. So the rules stage nets **cumulatively**
per coverage key:

`draft = round(Σ gross entitlement × factor) − Σ netCents of live rows for that key`

If the factor changed between drafts and the result is negative, the existing `billing.negativeDifference` refuses
(`:261-271`), and the result says what to do (§7).

## 5. Retainage (gap a, optional)

- **Recommended (door R2): a due-later portion of the same receivable.** Issue posts the full total to the receivable
  (above). `open_item_holdbacks` records `amount = round_half_up(stage base × r/100)`, on the **pre-tax** base. Tax is
  charged in full at issue.
- The invoice, the statement (X38) and ageing show *Due now = balance − unreleased holdback* and *Retained*.
- A payment may exceed *Due now*. The holdback never refuses a payment.
- **Release retainage** is a `humanRequired` operation on the invoice. It stamps `released_at`, posts nothing, and is
  refused on a void or already-released item. The schedule's last stage's states are shown as the hint.
- Ledger effect: none beyond the issue entry, because accounts receivable already includes the retained amount.
- Void mirrors the whole issue entry and closes the holdback with the item.
- A separate *retainage receivable* account, if the owner's accountant wants one, would come later as an additive
  reclass entry at issue and release (door R2 says what that costs).

## 6. Scoping, grants, assistant

- **Company.** Rules read only records in the source's stored company. A customer is tenant-wide master data, read through the
  counterparty link the supplier already fences.
- **Grants.** `declareBillingRules` mints no operation and no grant. It changes what existing `humanRequired` presses draft,
  and the press preview shows the rule effects before the person confirms. The confirmation digest gains the
  per-line `steps`, so an assistant cannot propose a press whose discount differs from the one shown. **Release
  retainage** gets one grant, copied from the document's issue grant, held at activation by all-permission roles only.
- **Drafter.** Each slice ships a choice draft. The model is offered only catalog IDs (fields, roles, states, options)
  and labels. **It never proposes a percent, an amount or a contract value.** Those are typed by a person on the screen
  form or held in fields (the X5 D13 control, extended).
- **Screen form.** One "Billing rules" panel per record type:
  - a list of rules, each one sentence with three to five pickers;
  - a "Progress schedule" panel on the bill button form, with stages as rows, a share and its states;
  - a "Cost field" picker on the bill button form.

## 7. Refusals (exact text owned by the slice; codes in brackets)

**Authoring** (`CUSTOMIZE_BILLING_RULES_INVALID`, `CUSTOMIZE_DOCUMENT_GENERATION_INVALID` for §3.2 and §3.3):

- `{type} does not bill: add a rate plan or a Bill button first.`
- `{field} is not a percent: choose a decimal field with at most 4 places.`
- `A percent must be more than 0 and at most 100.`
- `{field} is calculated; rules read stored values only.`
- `{rule} reads {field} on the line, but {scope} includes rate-plan charges, which have no line.`
- `{label} reads a customer field; choose the link to the customer.`
- `{rule} and {rule2} have the same name.`
- `The stages add up to {sum}%; make them 100%, or make the last stage "the rest".`
- `Only the last stage can be "the rest".`
- `{state} is not a state of {type}.`
- `{field} is the cost; it cannot be the billed amount.`
- `{field} is the cost; it cannot be copied onto the invoice.`
- `{field} is the cost; a price cannot be calculated from it.`
- `{type} already has a progress schedule onto {document}.`
- the 12-field fence sentence (§4.1);
- the X1 role and tax-code sentences verbatim (`draftLinesProblem`, `packages/canonical-model/src/open-item.ts:1475`).

**Press** (plain sentences; named in the result unless marked *refuses*):

- `Hose on RP-4 is under warranty: 0.00 (was 85.00).`
- `Damage waiver not added: Beta Ltd is exempt.`
- `10% customer discount applied to 2 lines (−67.20).`
- *refuses* `billingRules.percentBlank`: `Acme's Discount % is not a number between 0 and 100; fix it on Acme or clear it.`
  A blank percent is not an error: the rule does not apply.
- `Stage 2 (Fabrication done) is not due: J-30 is Approved.` Stages that are not due are listed. When nothing is due,
  the press *refuses* with `generate.nothingToDraft`.
- *refuses* `schedule.contractMissing`: `J-30 has no Contract value.`
- *refuses* `schedule.overbilled`: `J-30's Contract value 30,000.00 is below the 35,000.00 already invoiced; a credit is
  not billed here.`
- *refuses* `billing.negativeDifference` (existing code, new sentence for rule-netted keys): `Acme's discount changed
  after RO-3 was invoiced for this period; void that invoice to re-bill it.`

**Issue:** X5's `lineSourceChanged` sentence, naming the field. For example: `Acme's Discount % changed after the
invoice was drafted; press Generate charges on RO-3 again.`

**Release:**

- `FN-000031 has no retainage.`
- `Retainage on FN-000031 was released on {day} by {person}.` (from the stored row)
- `FN-000031 is void.`

## 8. Races and replay

| Race | Outcome |
|---|---|
| Double press, same request key | gateway replays the stored receipt (existing) |
| Generate on RO-3 and Bill on RP-4 both add the per-record "call-out fee" | rules-charge supplier key + `consume_once` index: the second press finds it live and does not add it again; raced past the review → `openItem.supplyDuplicate` (control C3) |
| Customer's Discount % edited after drafting | issue refuses on the customer fence cell; next press re-drafts at the new percent |
| Customer's Discount % edited after issue | nothing changes on the issued invoice; later cycles use the new percent; a cumulative key that would go negative refuses (§4.3) |
| Rule set edited (new release) after drafting | digest differs → stale → re-drafted on next press; issued rows untouched |
| Warranty unticked after a 0.00 draft | fence cell moved → issue refuses; next press drafts 85.00 |
| Warranty unticked after the 0.00 invoice is issued | key consumed: `alreadyInvoiced` (X5) — void the zero invoice (posts nothing) and press again |
| Two people press Bill progress on J-30 | generation key serializes; second finds stage 1 live: `nothingToDraft` |
| Contract value changed after stage 1 issued, stage 2 drafted | fence cell → stage 2 stale, re-drafted at 40% of the new value; the rest absorbs at its press |
| J-30 moves back from Fabrication to Approved after stage 2 drafted | stage 2's hold no longer met → issue refuses; next press withdraws it (X5 N5) |
| Stage invoice voided | rows released; stage is due again at its current amount; holdback closed with the item |
| Release retainage pressed twice | `released_at` written under the item row lock; second refuses with the "already released" sentence |
| Activation during a press | release write fence (existing): old release or refusal and retry |

Replay: rules are release data, and a replayed receipt is digest-checked against the input that was drafted. The
confirmation digest includes the per-line steps (§6), so a retried press under a new rule set is a new press, never a
replay that carries the old discount.

## 9. Tests and expected-red controls (one per silent-harm claim; mutation restored after)

| # | Slice | Claim | Test (file :: case) | Expected-red control → assertion |
|---|---|---|---|---|
| C1 | 1 | Discount nets the line once and tax is on the net | `test/unit/billing-rules.test.ts` :: "10% of 600.00 and 72.00 → 540.00, 64.80"; `test/postgres/billing-rules-bill.test.ts` :: "posts Cr 540.00, Cr 64.80, GST 30.24, Dr 635.04" | round per step instead of once → 3-percent compounding case differs by 0.01 |
| C2 | 1 | Warranty line drafts at zero and is consumed, the invoice posts nothing, void posts nothing | bill :: "RP-4 warranty: 0.00 lines, zeroTotal, no ledger entry; void: none" | skip zero lines in the rules stage (N6 everywhere) → "consumed" case re-drafts 85.00 after warranty is denied without a void |
| C3 | 3 | An added charge is billed once across both suppliers | `billing-rules-charge.test.ts` :: "Generate and Bill raced: one call-out fee"; review bypassed → `supplyDuplicate` | key the charge under each presser's supplier → two fees |
| C4 | 1 | A read field holds the drafted line | bill :: "Acme's Discount % edited after drafting: issue refuses" | omit customer cells from the fence → issue succeeds at the old percent |
| C5 | 1 | Editing a rule re-drafts drafts, never issued lines | bill :: "rule 10%→15%: draft re-drafted; issued invoice unchanged" | drop rules digest from `declaration_digest` → old percent issues |
| C6 | 2 | Generate nets cumulatively per coverage key | `billing-rules-generate.test.ts` :: "three supplements of 33.33 at 10% net to round(99.99×0.9)=89.99, not 3×30.00" | net each difference → 90.00 |
| C7 | 3 | An exempt customer gets no added charge; un-exempting adds it on next press | charge :: "Beta exempt: no waiver; untick: next press adds 72.00" | evaluate `exemptWhen` on the press-time customer without fencing → issued invoice disagrees with Beta's stored flag at issue |
| C8 | 4 | Stages always total the contract | `docgen-schedule.test.ts` :: "30/40/rest of 50,000 → 15,000/20,000/15,000; contract to 52,000 → rest 17,000"; property test over random contracts and percents | compute the rest as `round(contract × remaining%)` → property fails by 0.01 |
| C9 | 4 | A stage bills once | schedule :: "two presses at Approved: one stage-1 row; bypass review → supplyDuplicate" | `consume_once = false` on stage rows → two rows |
| C10 | 4 | Contract below billed refuses, never a negative line | schedule :: "contract cut to 30,000 after 35,000 issued: overbilled" | clamp the rest at zero → silent under-recovery 5,000 unnoticed |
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
| 1 · Rules on Bill | `declareBillingRules` with `percentOff` and `noCharge` for X5 `bill` sources; the rules stage; `adjustments` column and its trigger; fence cells on the customer; digest; zero lines drafted when rule-zeroed; invoice `show` cells; screen panel; drafter | **X5-DOCGEN-2 merged** (0139, `docgen-bill.ts`) | yes: `db/migrations/**`; read owed (money) |
| 2 · Rules on Generate | the same rules for rate-plan charges (`components` scope), cumulative netting per coverage key, digest on Generate rows | slice 1 | money; `billing-generate.ts` |
| 3 · Added charges | `addCharge` (fixed, field, `percentOf` companions), `exemptWhen`, the rules-charge supplier | slice 2 | yes: `db/migrations/**` (supplier reader grant) |
| 4 · Progress schedule | `lines.kind:'schedule'` on X5 `bill`, stage keys, rest stage, overbilled refusal, preview | X5-DOCGEN-2 merged; independent of 1-3 | money |
| 5 · Retainage | `retainage` key, `open_item_holdbacks`, Release operation and grant, due-now/retained on invoice, statement and ageing | slice 4 | yes: `db/migrations/**` |
| 6 · Margin | `costFieldId` and its refusals; drafter's margin derived values; billed-by-source reader | slice 1; TIME-CLOCK slice 6 for the cost write | reader grant |

**Test it yourself.**

1. **Slice 1.** In Customize, add *Discount %* to Customer and *Warranty* to Repair order. Declare rules: 10%
   off all lines when the customer has one, and no charge when Warranty is ticked. Then:
   - press Bill on a repair for Acme: the lines show −10%;
   - tick Warranty and press again: the lines go to 0.00 and the draft re-drafts;
   - issue the invoice: there is no journal entry;
   - untick Warranty: the invoice refuses to issue until you press again.
2. **Slice 2.** On a rental with a plan, press Generate for Acme: rent at −10%. Issue it and read the journal: Cr rent
   net, GST on net. Void it: the mirror entry.
3. **Slice 3.** Add "Damage waiver 12% of rent" and tick *Waiver exempt* on Beta. Generate for Acme shows a waiver line;
   Generate for Beta shows none and names why.
4. **Slice 4.** Build *Job* with *Contract value* and states Approved, Fabrication, Installed. Add a progress schedule of
   30, 40 and the rest. Move the job through the states and press at each: 15,000, then 20,000, then 15,000. Change the
   contract before the last press and watch the rest absorb the change.
5. **Slice 5.** Add retainage of 10%. The invoice shows *Retained 1,500.00*, the journal is unchanged, and Release clears
   the holdback.
6. **Slice 6.** Add *Cost* on labour lines and declare it as the cost. Try to copy it to the invoice: refused. The margin
   total shows on the work order.

## 11. One-way doors (close at the first tenant; re-baselined freely before, ADR-0066)

1. **R1 · A discount posts as a net line, not as a discount leg.** Income shows net revenue. A *discounts given*
   contra-revenue account would need a debit counter leg in the posting plan, which is a kernel change. Adding it later
   is possible: the evidence (`grossCents`, steps) is kept on every row from slice 1, so it could be restated.
2. **R2 · Retainage is a due-later portion, not a ledger account.** Accounts receivable includes retained amounts. A
   separate account later would be an additive reclass entry at issue and release.
3. **R3 · Rule order** (no-charge → added charge → percent off, compounding, one rounding, half up). Changing it changes
   amounts on re-drafts.
4. **R4 · Labour cost does not post.** Margin is a read. Posting labour cost (WIP or cost of sales against a payroll
   clearing account) is its own design, because payroll is outside the product.
5. The supplier ID `northstar.billing:rules.charge` and the stage key `[source type, 'schedule', document, source,
   stage id]`. Renaming either un-consumes billed lines (as X5 door 2).
6. **Money rounding.** Billing quotes and rules round half up. Derived values and tax round half away from zero. These
   are equal for the non-negative values billing allows. TIME-CLOCK §9 designs **half-even** for cost (Q6 below).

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
11. **Margin on parts.** Recommend that slice 6's billed-margin read takes the parts cost from the stock cost frozen per
    issued movement (X22, the kernel's `freezeStockCosts`), not from a typed field. Labour cost comes from time approval.
    A business without stock enters a Cost field by hand.
