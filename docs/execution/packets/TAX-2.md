# TAX-2 — document tax (slice 2: E1-E13 applied, declaration, executor, Customize member)

## Status
**BUILT, review pending.** Slice 2 on the skeleton, with the design read's amendments E1-E13 applied (`docs/design-notes/TAX-2-design-read.md`; orchestrator rulings E8 YES, E12 YES). Critical (money, tax, migration, grant SQL): one silent-harm review (rule 24.2), prompt at `/home/rvham/2rain-missions/prompts/review-TAX-2-s2.txt`. Branch `packet/TAX-2`; main merged in two-parent at 781e10d93 (DOCUMENT-POSTING's 0079). No STOP condition hit.
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/46229403241

## Tip SHA
Code tip 70256b8aa86adf30396ca1b26ecf5dac2dba159a. This record is the last commit on the branch.

## Numbers
- Migration **0081** (renumbered from 0080 at TRAIN-AH; `db/migrations/0081_document_tax.sql`, provisional; E1 renamed it from 0079 after main's `0079_ledger_document_post.sql`).
- Operation floor **14** (`DOCUMENT_TAX_OPERATION_READER`): an issue binding's `tax` block. On top of the ladder in all four sites (projections, compiler verification, release repository, request-runtime-view service) and the operation reader maximum (request-runtime-view.ts).
- Reader/surface rung **66: not taken.** Nothing on a surface reads a new key. A stored definition carrying `documentTaxes` always compiles to an operation catalog at floor 14, so an older binary refuses the catalog by name (`UNSUPPORTED_RUNTIME_CAPABILITY ... requires version 14`); that is how open items (floor 9/10) and document posting (floor 11) gate their definition keys. If the integrator finds a path where an older binary strict-parses the stored definition before the catalog floor, take 66 then. The preceding-binary proof is rule 21(c) owed (below).

## Evidence
- Controls, SQL seam: https://github.com/rainerp-com/2rain-greenfield/actions/runs/46210188279 (10 entries on 4f4e1a0c8): all reproduced and restored.
- Controls, executor suite: https://github.com/rainerp-com/2rain-greenfield/actions/runs/46216253516 (2 entries on 70256b8aa): both reproduced and restored. The restored run of `document-tax-issue.test.ts` (both installs) is wholly green. The SQL is unchanged since 4f4e1a0c8.
- Schema snapshot: run 46210185331 (snapshots mode, on 4f4e1a0c8), committed in ba926e6e6; the replay snapshot is unchanged.
- Local checks: preflight 14/14 green; architecture 313/313 after the tenant-completeness count fix; check:language-coverage green; unit tests document-tax-customize, tax-catalog-bindings and customization-ai-draft 22/22.

## What was built
1. **E2-E6 (one commit, 4f4e1a0c8).** Assessments store `currency_code` and `effect` (`charge`|`credit`; amounts stay positive) and are UNIQUE per issue invocation. `document_tax_lines` keeps every line's code and version, zero-component codes included. Component totals keep `recoverable` (rounded once over the same unrounded products; input tax only, output stores 0) and the `registration_id` in force. Tax total and component rows read one computed value. Line IDs compare as uuids; no negative base.
2. **E7.** `north_star_internal.tax_compute_document` (STABLE, lock-free) holds the one rounding rule. `tax_assess_document` takes the code rows FOR SHARE (code-ID order), then the company's registrations FOR SHARE, then computes and stores. `platform.document_tax_preview` (runtime-granted, company-scoped `document_tax_read`) previews the same figures.
3. **E8 (YES).** A BEFORE INSERT trigger on `tax_catalog_versions` refuses `tax.versionBeforeAssessed` when a live (not withdrawn) assessment line of that code has `tax_point >= effective_from`. It is a trigger, not a replaced `tax_put_code`, so no s1 control needed re-pointing.
4. **E9.** `platform.document_tax_withdrawals`, written by `platform.open_item_withdraw_tax`. That guard is open-item-owned and only accepts the void grant consumed in this transaction for this record. The executor's void calls it after the void update. An untaxed item voids unchanged (the call returns false).
5. **E10.** The `documentTaxes` v6 key (`document-tax-schema.ts`) and its binder `bindDocumentTaxes` (`document-tax.ts`), called from `bindOpenItems`.
   - The entry names only the tax roles: `lineTaxCodeFieldId` (a required text field holding the catalog CODE, resolved under the share lock), the optional line exemption pair, an optional `taxPointFieldId`, and `taxTotalFieldId`.
   - Direction, side, lines, line amount, document date, currency, subtotal and total come from the open item.
   - Compile refusals: no issuing role with lines; no document date; a second entry; a scale above 6; a line code that is not a required text field; half an exemption pair; a tax point that is not a date; a credit side with no tax point (E11); a tax total that is not an optional exact decimal at the item's scale, is another role's field, or is computed.
   - The tax total joins the item's protected fields.
6. **Executor (#issue).** After the line-set check and before the counter:
   - It reads the stored line codes and exemption fields, plus the header's document date, tax point and currency (as text, under the header lock).
   - It calls `open_item_assess_tax`, then writes subtotal, tax total, and total = balance = grand.
   - `args.total` must equal the GRAND total (`openItem.totalChanged`).
   - A blank code refuses `openItem.lineTaxCodeMissing`; half an exemption refuses `openItem.taxExemptionInvalid`.
   - The item is settled when the grand total is zero.
7. **E11.** A credit with no declared tax point refuses `tax.taxPointMissing`.
8. **E12 (YES).** Input tax recovers 0 without a registration in the component's jurisdiction on the tax point. Output tax refuses `tax.companyNotRegistered` for a non-exempt component with tax > 0.
9. **Ride-along d (jurisdiction half).** A trigger keeps a starter component ID in the starter's jurisdiction in every tenant (`tax.componentJurisdiction`).
10. **Customize member `declareDocumentTax`** (rule 12).
    - It adds the Tax code line field and the Tax header total, plus the optional Tax point and the exemption pair, then writes the `documentTaxes` entry.
    - The drafter's description is generated from the schema, and `documentTaxTargets` feeds the prompt.
    - The upgrade-replay case is added. Eval cases DT01 and DT02 are scored with a scripted model (`test/unit/document-tax-customize.test.ts`).
11. **Tests.**
    - `test/postgres/document-tax.test.ts`: the SQL seam, 13 subtests.
    - `test/postgres/document-tax-issue.test.ts`: the real executor, in two installs. It covers an invoice, an exempt line, a credit note, a void, an unregistered company, and a purchase bill with input recoverable.

## Rule 16 / 17
(a) A per-document tax assessment for ANY document type with an issuing role. It turns stored lines and catalog codes into per-component totals and a grand total at the tax point, kept as append-only evidence with currency, effect and recoverable share.
(b) Unchanged users: a rental invoice, a distributor invoice, a clinic charge with an exempt line (output), a purchase bill (input, recoverable) and a credit note (credit effect). They differ only in the open item's direction and side.
(c) Narrower, and why:
- Tax-exclusive only. No compounding, no determination (the line names its code), no PST self-assessment (by ruling).
- Party exemption waits for G1's counterparty role resolver (not on main).
- A line-less taxed item refuses. At most 500 lines; no negative line; tax in the document currency only; Canada only; no certificate table.
- A catalog ID holds a country and one subdivision, not a county or city.
- A credit does not copy the original's code versions through a link.
- A later starter rate change never reaches a tenant that already has the code.
- No posting legs (after DOCUMENT-POSTING; the component ID is the ledger qualifier).
- No route constructs `PostgresTaxCatalog` yet: a role can hold the grants, but no request reaches the catalog (E13).

## Not built in s2
- Ride-along e (statute and verification in starter receipt details), ride-along f (`effective_to >= effective_from`, and an end before a stored tax point), and the label half of d. Each replaces an s1 body that s1 controls mutate, so each goes to the next slice with its re-pointing.
- Read step 9: a route or factory constructing `PostgresTaxCatalog`, and `tax_provision_starter` wired into provisioning.
- A live AI-BUILD-1 run of DT01 and DT02. It needs an `openItems` Customize member (dated EVAL_CASE_EXCEPTIONS entry).
- The customize screen shows the new kind by its raw ID (no display label).

## Review focus (silent harm)
1. Does the issue freeze the grand total from the STORED lines, dates and currency? Can an input, a stale preview, or a line write change what is assessed?
2. Is tax rounded once per component, and recoverable once, with nothing rounded per line?
3. Do E8 (the trigger) and E9 (the withdrawal) keep the evidence and the catalog consistent?
4. Company and tenant scope: the company is the stored row's, and the read and the preview are company-scoped.
5. Can a typo'd exempt component, or half an exemption, fall through to taxed or to exempt?

## Owed before first tenant
- Rule 21(c): the preceding-binary proof for operation floor 14 (listed in FIRST-TENANT-OWED.md).
- The owner verifies the starter rates (`pendingOwner`).
- Provisioning and route wiring (read step 9).
- Hardening-pass controls (rule 24.4 kept s2 to 12): ride-alongs b and c, the date regexes, an inactive or other-tenant company, the zero-component row, once per issue, the mixed-case line ID, output registration, and recoverable rounding.
