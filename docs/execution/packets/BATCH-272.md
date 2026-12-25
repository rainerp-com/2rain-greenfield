# BATCH-272 — the tax pieces joined, and one last text of each function they share

Status: BUILDING (SALES-TAX-T7A is joined; T4A, T8, T5 and JOB-MARK-1 are joined and tested on `packet/BATCH-272-try2` and wait for their yes)
CI tier: pending full
Branch `packet/BATCH-272` from `packet/BATCH-270` `8622e48a0`; batch 270 merged up to `7d5a73a14`. Integrator lane: no new feature but the one column the notes give to this lane. Batch 272 is laid on top of batch 271 at the end. `packet/BATCH-272-try` is an older try with other numbers; `-try2` is the one that counts.

## Pieces
| Piece | Joined | Migration, reader | For the owner |
|---|---|---|---|
| SALES-TAX-T7A | `9ec85bd03` (accepted `4fbc67939`) | 0304, reader 227 | A supplier's bill takes its tax, also as the paper prints it, within a limit you type. Goods sent back give back exactly the tax of their bill. |
| SALES-TAX-T4A | try only (`5960bd7fa`) | 0305, reader 228 | Your own rules say which tax code a kind of line gets in a place. The invoice shows why, and nothing is guessed. |
| SALES-TAX-T8 | try only (`275edf6bd`) | 0306 | One page shows the tax of a period and compares it with your books. What does not agree is named. |
| SALES-TAX-T5 | try only (`f88c448e1`) | 0307 | A customer with a proof is not charged that tax, and the invoice prints why. The proof ends on its day by itself. |
| JOB-MARK-1 | try only (`cd947c38f`) | 0308 | A cost spread over months keeps its job. Part of the goods comes back from an archived job too. |

## One last text of each shared function (0307 on the try branch holds them all)
| Function | Piece | What it adds |
|---|---|---|
| `tax_subject_state`, `tax_review`, `tax_confirm`, the two CHECK lists of actions | T4A | `putRule`; a rule's company is asked for |
| the same | T5 | `putProof`, `endProof`; four kinds of ID in one spelling; an overlap is told by its table |
| `open_item_post_facts` | T4A | wraps the older text and gives each line the code its rule answered. T5 and T7A read it, never `open_item_post_typed_facts` |
| `open_item_post_preview` | T7A | printed tax, tax parts of a credit for goods, `printedTax` beside the entry |
| | T5 | `tax_with_proofs` around the exemptions; `tax_plan_with_proofs` around the plan, inside T7A's `printedTax` |
| `open_item_assess_tax` | T7A | the bill's own type for a credit, the printed tax read from the draft |
| | T5 | `tax_issue_exemptions` BEFORE both ways on, so the printed one passes it too |
| `open_item_post` (inner) | T7A | the credit of a supplier's bill |
| | T5 | `exemption_scope='line'`, `tax_require_proofs`, `tax_plan_with_proofs` |
| `tax_compute_credit`, `tax_assess_credit` | T7A | one more argument; the 0297 ones are dropped |
| `ledger_manual_plan`, `ledger_apply_document_post`, `ledger_intercompany_plan`, `staff_kind_never_opened`, the claim and credit plans | T7A | alone |
| `ledger_write_entry`, `platform.open_item_post`, the plans of the months | JOB-MARK-1 | alone; no function of its is in another piece |
`open_item_post_claimed` and `open_item_post_scheduled` compare a digest without proofs. That is right: they do so only for suppliers, and a proof is only for customers.

## Crossings
1. **T7A with T8, given to this lane:** tax claimed back by hand has its own column, "Tax to claim back, entered by hand", also in the print, the spreadsheet and behind its figure. A payment is not in it; a reversal takes it back. It stands beside the difference, not in it: that is named under "Your accountant decides". Test `batch-272-joined`.
2. **T7A with T8:** billed on 1300, the account is now 1320, goods credited: 1300 is back, 1320 untouched, the report ties. A printed 5.01 is 5.01 in the report. Same test.
3. **T4A with T5 and T8:** the rule names the code, the proof takes tax B away: 1,210.00, not 1,250.00, in the review and on the bill; its credit gives back 1,210.00 after rule and proof changed; the report ties. Test `batch-272-rules-proofs`.
4. **T5 alone, at `1f5d09b07`:** `document-tax.test.ts` was red there too (`tax.exemptionInvalid`). Its review round changed the text; see Gates.
5. **T5 with T7A:** its control `t5-credit-follows-its-invoice` named 0297, whose function T7A drops. It points at 0304.
6. **T4A and T5:** controls that named the three steps of a change in 0305 follow to 0307 (`t1-registration-overlap`, `tax-company-live-review`, `t4a-rule-over-an-unseen-one` and the ones both had moved).
7. **T8 with T4A and T5:** `t8-closed-in-the-real-sign-in` needs `taxReport` last in the demo's block of `composition-root.ts`. The four tax reads stand there and nowhere else.
8. **Buttons (`learn-tour`):** T5 adds two, Find a customer and Find a proof; the list on its base had no step of that page yet.
9. **Shards, for the orchestrator:** with T5 there are 501 to 503, and two jobs of 250 hold 500. The try branch has a third job, `postgres-c`, as its own commit (`5e4cd0e8f`): the script asks for exactly that. `--repack` alone gives 501. Batch 271 brings more files, so both batches need the same answer. It changes `.github/workflows/ci.yml`.

## The general rule: does a compile check become stricter for something that could be live?
T7A: no. A supplier's bill and its credit for goods were refused with any tax; now only when one of them has it. T4A: no. A code beside a charge became optional, and the new refusals need the new `rules`. T8, T5, JOB-MARK-1: no compile check.

## Customer B's words
Compared kind by kind with batch 270: `declareDocumentTax` (T7A, T4A) and the new `declareJournalTax` (T7A), and their names in `changeSet`. Release, targets, prompt and the approver's text did not move.

## Gates
Running on the try branch; written here when they are over.
