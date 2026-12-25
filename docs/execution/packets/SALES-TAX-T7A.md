# SALES-TAX-T7A — supplier bills with tax

Status: DESIGN (being built)
CI tier: pending full
Branch `packet/SALES-TAX-T7A` from `packet/BATCH-270` `50bda0f31`. Critical: money. Every rate, name and number is invented (tax A 10 %, tax B 4 %). Nothing is filed; the real sign-in stays closed.

## Design
**What exists.** A payable type with lines takes `declareDocumentTax` (`customization/src/apply/document-tax.ts:39`). At Issue its tax is assessed as input tax: the share claimed back is the company's own entry per tax and version, and is zero without a tax number of that place (0296 `tax_compute_document`); what is not claimed joins the cost of its lines to the cent (0085 `tax_allocate_input`), what is claimed goes to the account of that tax (0153 `open_item_post_account_plan`). So 50.00 with A 5.00 and B 2.00 works in the core. Missing: the ready form offers customer invoices only (`document-tax-draft.ts:74`); a printed figure cannot be entered; a taxed bill never clears received goods (0181 `bill_issue_exact_review`, `binding ? 'tax'`); a taxed credit for goods sent back is refused (0251, `supplierCredit.taxed`); a hand line on a tax account names nothing (0154 `ledger_manual_plan`).
1. **Form.** The sales tax form also offers the supplier bills an owner built, with their own words, and in the same change every credit for goods sent back.
2. **Tax as printed.** Optional on a supplier bill: a text on the draft, one figure for each tax by its name ("Tax A 5.01; Tax B 2.00"), and the limit in cents, typed in the same change, no preset. A tax not named keeps our figure. The printed figure is what is owed and, for a tax claimed in full, what is claimed. Above the limit, an unknown name, a tax no line bears, or a figure that cannot be read: refused in words. Review and Issue read the stored text by one function; the evidence keeps both figures.
3. **Received goods.** Tax claimed in full: the goods keep their cost, the tax stands apart, the clearing is as without tax. Any cent not claimed: refused in words (A5). Void: the exact mirror, as today.
4. **Credit for goods sent back.** It types no code: like a customer credit (T3A) it gives back the tax the bill was issued with, by the bill line its goods were billed on, never more than is left, the last one taking exactly the rest. Goods of two bills with tax: one credit for each bill.
5. **Hand line.** A new change, "Tax on journal lines", gives the journal two optional line fields: which tax (its name) and claimed back or payment. A hand line on an account that is chosen for a tax must fill in both; the entry line keeps the tax, a small append-only table the use. An account nobody chose for a tax works as before.

**Who.** Nothing new: turning tax on is a Customize change another person approves; a bill is issued, voided and credited by who may do so today; a journal is posted by who may post it.

**Worked amounts.** 50.00: owed 57.00, cost 52.00, A paid 5.00. Printed A 5.01: owed 57.01, cost 52.00, A paid 5.01. Limit 2 cents, printed 5.03: refused. No tax number: claimed 0.00, cost 57.00. Goods 10 at 5.00, tax A only: clearing 50.00, A paid 5.00, owed 55.00, the goods still 50.00. 4 of the 10 back and credited: owed 22.00 less, A 2.00 back; the other 6: 33.00 and 3.00; every account at zero. By hand: 2.00 on account A named "Tax A, payment".

**Undo.** Void mirrors every leg and withdraws the evidence; a voided credit gives its tax back to what is left.

**Shape for T8.** `document_tax_component_totals.tax` and `.recoverable` are the final figures (printed ones included); `computed_tax` is ours, only where one was typed. By hand: `ledger_lines.qualifier` is the tax, `ledger_hand_tax_lines.tax_use` is `claimedBack` or `payment`.

**Stays out.** Tax not claimed on goods, freight and other charges on goods with tax (A5); a printed figure on a credit for goods sent back; which code a line takes (T4A); the report (T8).
