# TAX-2 design note — document tax (skeleton; design read owed before the rest)

Critical (money). Builds on TAX-EVIDENCE-1 s1 (catalog, migration 0072), OPEN-ITEM-1
(issue, migration 0076) and LINE-TOTALS (ADR-0094 line amounts). Owner rulings: one
rounding per component per document, the rate in force on the document's tax point,
tax-exclusive prices, exemptions with their reason kept; PST self-assessment deferred;
starter rates stay `pendingOwner`.

## 1. The general block (rule 17)
(a) **A document assessment**: for ANY declared document type, the platform turns its
lines' taxable amounts and catalog codes into per-component tax totals and a grand
total, at the tax point, and keeps the result as append-only evidence. Direction is
`output` (sales: rental invoice, distributor invoice, clinic visit) or `input`
(purchases: supplier bill). (b) Unchanged users: a rental invoice (GST + BC PST on a
damage waiver line, GST only on another), a distributor invoice in SK, a purchase bill
(input GST, recoverable 100 kept as evidence for posting), a clinic invoice with an
exempt party. (c) Narrower: tax-exclusive only; no compounding; no determination
(the line names its code; TAX-DETERMINATION-1); no self-assessment; no re-assessment
after issue (a credit note corrects it, OPEN-ITEM-1 s2's shape).

## 2. Shape (declaration; wired after the design read under rung 62)
`documentTaxes` (optional v6 key), one entry per document record type:
- `recordTypeId`, `direction` (`output` | `input`);
- `lines`: `relationId` (a `parentScopedChild` relation, as open items require),
  `taxCodeFieldId` (a uuid field holding a catalog code ID), `taxableAmountFieldId`
  (the line amount: a LINE-TOTALS derived decimal or entered money; same scale as the
  document), optional `exemptionReasonFieldId` + `exemptComponentIds` (text);
- `taxPointFieldId` (optional date field) and `documentDateFieldId` (required date);
- optional `partyExemption`: the counterparty relation plus a reason field and the
  component IDs it exempts;
- `totals`: core-written money fields on the header for tax total and grand total
  (they leave every input, the open-item amendment-1 rule).
Compile refusals (the open-item binder's pattern): fields of the wrong type or scale, a
core-written total that is required, derived or a rollup, a tax-point field that is
not a date, a line relation not parent-scoped, two declarations on one type.
The thin path does not wire the key: its test calls the SQL seam with the values the
issue executor will pass (section 6).

## 3. Storage (platform-owned, generic: no column per document type)
- `platform.document_tax_assessments`: one row per (tenant, environment, document
  entity, record), with company, direction, tax point and its source, scale,
  subtotal, tax total, grand total, the issuing invocation. UNIQUE per record: a
  document is assessed once.
- `platform.document_tax_line_components`: one row per (line, component): code,
  code version, rate, recoverable share, base, unrounded tax, and the exemption
  scope and reason when exempt (rate kept; unrounded tax 0).
- `platform.document_tax_component_totals`: one row per component: taxable base,
  exempt base, unrounded sum, rounded tax.
All three append-only (trigger), forced RLS, no table grant to any runtime role.

## 4. Rounding rule
For each component c on the document:
`tax_c = round_half_away_from_zero( Σ over non-exempt (line, c) of base × rate / 100 , scale )`.
The products are exact `numeric` (rates are `numeric(9,6)`, bases at the document
scale); nothing is rounded per line. `grand = Σ base + Σ tax_c`. PostgreSQL's
`round(numeric, s)` is half away from zero, the mode ADR-0094 fixed for line amounts,
so a negative (discount) line rounds symmetrically. The recoverable share is kept per
line-component row; turning it into a recoverable amount is the posting rule's job
(ADR-0093), so no second rounding happens here.

## 5. Tax point
`tax point = taxPointField value, if set; else documentDateField value; else refuse
(tax.taxPointMissing)`. Never the clock and never the posting date. The source used
(`declared` | `documentDate`) is stored. Rates come from each code's version with the
latest `effective_from <= tax point`; a code inactive at assessment, or with no
version on that day, refuses by name (s1's `tax_read_code` semantics).

## 6. Interaction with open items and line totals
- The assessment is drawn inside the open-item ISSUE transaction, after the grant
  (position 0), the counterparty lock, the header lock and the line-set check, and
  before the number counter (which stays LAST). The issue executor passes the stored
  company, the stored dates and the live lines it already summed.
- Seam: `platform.open_item_assess_tax(grant, …)` (open-item-owned) refuses unless
  that record's issue grant was consumed in THIS transaction (the number allocator's
  rule), then calls the tax-owned `north_star_internal.tax_assess_document`. Each
  issuing engine owns its own guard; the tax function is granted to no one.
- The item's total becomes the grand total (subtotal = Σ line amounts, as today, +
  tax). Applications, void and balances work on that total unchanged.
- Line amounts stay LINE-TOTALS' (rounded once on the line, ADR-0094); tax never
  rounds them again.

## 7. Exemption evidence
An exemption is `{componentId, scope: 'line' | 'party', lineId?, reason}`. A line or
party exempt from c stores the rate it would have borne, base, unrounded 0, scope and
reason; the base counts as `exempt_base`. An exemption naming a component the line's
code does not carry, a line not on the document, or a blank reason refuses
(`tax.exemptionUnmatched`, `tax.exemptionInvalid`): a typo must never fall through to
"taxed".

## 8. Authority, permissions, reads
- s1's catalog permissions get policy bindings (`TAX_CATALOG_BINDINGS`) so a tenant
  role can be granted them, and a TS caller (`PostgresTaxCatalog`) for review, confirm
  and the reads. New: `northstar.tax:permission.document_tax_read` on the same
  `northstar.tax:capability.tax_catalog` resource (s1's `tax_granted` reads one).
- `platform.document_tax_read(entity, record)` answers only a membership that covers
  the assessment's company and holds that read grant; otherwise it refuses (never an
  empty answer). Codes stay tenant-shared; assessments are per company.

## 9. Rung and migration impact
- Migration 0079 on the branch (reserved 0080; the loader demands contiguous numbers
  and main ends at 0078): the three tables, the assess function, the open-item seam,
  the read. No change to 0072 or 0076.
- Rung 62 is reserved for `documentTaxes` and the header totals' compiled binding; the
  skeleton emits no key, so first-party and demo releases are byte-identical.
- No operation or query floor moves in the skeleton.

## 10. Silent-harm risks and their guards
1. **Wrong rate date** — the tax point is read from stored fields; the version is
   chosen by `effective_from <= tax point`; each code row is held FOR SHARE during the
   assessment so a concurrent back-dated version (s1 has no future-only rule) either
   commits first and is seen, or waits.
2. **Double rounding** — one `round` per component over unrounded line products; the
   evidence keeps the unrounded figures so a reviewer can recompute.
3. **Cross-company or cross-tenant read** — scope comes from the trusted context,
   never an argument; the assessment's company is the stored company; the read
   refuses a membership that does not cover it.
4. **Exempt line taxed** — unmatched exemptions refuse; exempt rows contribute 0 and
   carry their reason.
5. **Assessment forged or repeated** — granted to no runtime caller except through the
   issue-grant seam; UNIQUE per record; append-only.

## 11. Questions for the design read
- Should an assessment require the company's registration in the component's
  jurisdiction on the tax point (s1 stores registrations; nothing reads them)?
- Is `numeric(9,6)` × a 38-digit base inside `numeric` precision acceptable without an
  overflow refusal (the line-totals analogue)?
- Where does the party exemption live: a declared field on the counterparty master, or
  a platform exemption table with certificates and dates?
