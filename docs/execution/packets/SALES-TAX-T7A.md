# SALES-TAX-T7A — supplier bills with tax

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51870310147
Branch `packet/SALES-TAX-T7A` from `packet/BATCH-270` `50bda0f31`. Critical: money. Every rate, name and number is invented (tax A 10 %, tax B 4 %). Nothing is filed; the real sign-in stays closed.

## Questions (nothing waits for an answer)
- **Accountant, A4:** how far may a printed tax differ, and is the printed figure the one that is claimed? Built as the brief says: the printed one is owed and claimed, the limit is typed by the company, with no preset. A tax claimed in part stays claimed in the same share of the printed figure.
- **Accountant, A5:** tax that is not claimed on goods and on their freight. Refused in words until answered.
- **Accountant and T8:** "Tax is" offers claimed back or payment. Moving a balance between two accounts of one tax is neither. Until there is an answer both lines carry the same choice, so the total of the tax does not move.

## What is there now
1. **Form.** "Sales tax on ..." in Customize also offers supplier bills an owner built. The credit for goods sent back is turned on in the same change; a bill and that credit have tax together or not at all.
2. **Tax as printed** (`documentTaxes[].printedTaxFieldId`, `printedTaxLimitMinor`). A text on the draft: "Tax A 5.01; Tax B 2.00", by the tax's name. A tax not named keeps our figure. The review says both figures. Refused in words: over the limit, unknown name, named twice, a tax no line bears, a figure that cannot be read. Review and Issue read the stored draft by one function.
3. **Received goods.** With tax claimed in full the clearing is as without tax and the tax has its own leg. Any cent not claimed is refused by the tax's name. A void mirrors every leg.
4. **Credit for goods sent back.** It types no code. Each line finds the bill line its goods were billed on and gives back the tax stored there; the last credit takes exactly the rest, a printed cent included; never more than is left. Goods of two bills, one of them with tax: one credit for each bill.
5. **Hand line.** New change "Tax on journal lines" (`declareJournalTax`): two optional fields on the journal's lines. On an account somebody chose for a tax both must be filled in; anywhere else they must be empty. A company whose journal has no such fields is told to add them; an account of a tax kind that nobody chose for a tax works as before.

## Review, round 2 (ACCEPT at 4fbc67939)
- B1: a credit gives the tax back on the account its bill booked. B2: an account that was ever chosen for a tax, or holds one, still counts as that tax's. B3: a step between two companies refuses a tax's account and says to book it by hand and name the tax; an older step can be reversed. B4: every control has its real text.
- Small points: our own figure typed moves no cent; the limit can be added or changed later as a change of its own; a name with a comma or semicolon can be typed; a credit typed by hand takes a printed tax too; the sentence about goods of two bills; the revoke by name; a line's tax must agree with its ledger line.
- After it: the sentence on the page of the step between two companies, tested through that page; a test for an account chosen once that holds nothing.

## Worked amounts, each seen on PostgreSQL
50.00: owed 57.00, cost 52.00, A paid 5.00. Printed A 5.01: 57.01, 52.00, 5.01; printed 5.03 with a limit of 2 cents: refused. No tax number: claimed 0.00, all of it cost. Goods 10 at 5.00, tax A: clearing 50.00, A 5.00, owed 55.00, void back to zero. Three thirds of 99.99 credited: 3.33, 3.34, 3.33; the middle one voided and given again: 3.34. Credited 18.00 for goods of 20.00: A 1.80 back, price difference 2.00.

## Migration 0317 (provisional number)
One table (`ledger_hand_tax_lines`), one column (`computed_tax`), ten new functions, fifteen restated. Restated from their last text: 0297 `open_item_credit_tax_lines`, `tax_compute_credit`, `tax_assess_credit` (both with one more argument that has a default), `open_item_post_preview`, `open_item_assess_tax`, `open_item_post`; 0181 `bill_issue_exact_review` and the claim plan; 0182 `open_item_post_claimed`; 0251 the credit plan and `open_item_post_scheduled`; 0154 `ledger_manual_plan`, `ledger_apply_document_post`; 0189 `ledger_intercompany_plan`; 0277 `staff_kind_never_opened`. No role, permission, ledger role, account kind or grant to a person. Operation reader 227.

## For the other lanes and the join
- **T8:** `document_tax_component_totals.tax` and `.recoverable` are the final figures, printed ones included; `computed_tax` is ours, only where one was typed. By hand: `ledger_lines.qualifier` is the tax, `ledger_hand_tax_lines.tax_use` is `claimedBack` or `payment`; a scheduled reversal mirrors the qualifier and means what the entry in `reverses_entry_id` meant.
- **T4A** may restate `open_item_post_preview`, `open_item_assess_tax` and `open_item_post` too: join by hand, never one side whole.
- 37 older controls moved to 0317 with their functions. `supplier-credit-taxed` guarded "never with tax"; it now guards "together or not at all".

## Decisions, one line each
- The limit is part of the change another person approves, not a setting on a page.
- A new change kind for the journal, because fields in the shipped journal would show in every company.
- The journal change is on the list of kinds the real sign-in never opens (TypeScript and SQL).

## What customer B reads that is new (company-rule pins, both texts compared)
Offers only: "Tax on journal lines" on Customize; for the assistant that kind and `printedTax` on a supplier bill, with their guidance. Its prompt and what an approver reads are unchanged.

## Checks in this lane
- PostgreSQL: cost 12, goods 5, credits 8, journal 6, clicks 4, intercompany 12 and its gateway 10; and 16 older files of the restated functions: all pass.
- Controls: 17 of this packet and `supplier-credit-taxed` ran red and restored; 30 of the 37 older ones that moved to 0304 too. Every entry validates. Not run: `exact-full-quantity`, `exact-supplier`, `exact-claims-confirmed`, `exact-claims-hidden`, `exact-saved-amount`, `exact-unit-price`, `exact-order-currency`.
- Unit and compiler: 184 related files, the ones touched after them again; the two compile budgets, alone; architecture. Typecheck, eslint, prettier, boundaries, app release, regen-shared, shard layout: clean. Red here and on the base too, not touched: "one top-level object a provider accepts" (`amount`), "every part of a design has an answer to what a merge does" (`changeHistories`), "each refusal still says what the list says" (part pairs). Six architecture tests need Docker or a user that is not root.
- Not run here: full CI. The second copy of the code lock, in `tax_assess_printed`, has no control (`tax2-code-share-lock` covers 0085 only).

## Test it yourself
1. Customize, "Sales tax on Supplier bills": type 2 as the limit, preview, approve, activate. Then "Tax on journal lines" the same way.
2. Draft a supplier bill of 50.00 with a code of tax A and type "Tax A 5.03" in "Tax as printed": Issue is refused, both figures shown. Type 5.01: the review says 55.01; confirm.
3. New journal draft, 2.00 on the account of tax A: posting is refused until its line says Tax A and Payment.

## Not here
Freight and other charges on goods with tax; a printed figure on a credit for goods sent back (its total can differ by a cent from the supplier's paper until the last credit); part-billed arrivals, which are refused without tax too.
