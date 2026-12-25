# BATCH-272 — the tax pieces joined, and one last text of each function they share

Status: BUILDING (all pieces joined; the last gates are running)
CI tier: pending full
Branch `packet/BATCH-272` from `packet/BATCH-270` `8622e48a0`; batch 270 merged up to its BUILT `f68c14308`. Integrator lane. Batch 272 is laid on top of batch 271 at the end: its numbers move once more, and 0320 and 0322 then start from 271's last texts. The three `-try` branches are not to be merged.

## Pieces, each in its BUILT state
| Piece | Joined at | Migration, reader | For the owner |
|---|---|---|---|
| SALES-TAX-T7A | `3fefb0c42` | 0317, reader 232 | A supplier's bill takes its tax, also as the paper prints it, within a limit you type. Goods sent back give back exactly the tax of their bill. |
| SALES-TAX-T8 | `b81ee97d4` | 0318 | One page shows the tax of a period and compares it with your books. What does not agree is named. |
| JOB-MARK-1 | `41a396c46` | 0319 | A cost spread over months keeps its job. Part of the goods comes back from an archived job too. |
| this lane | | 0320 | Income spread over months waits for a review of its own in the real sign-in. Costs over months did already. |
| SALES-TAX-T4A | `ff49482ba` | 0321, reader 233 | Your own rules say which tax code a kind of line gets in a place. The invoice's page shows why, and nothing is guessed. |
| SALES-TAX-T5 | `8a9fb5f67` | 0322 | A customer with a proof is not charged that tax, and the invoice prints why. The proof ends on its day by itself. |

## One last text of each shared function (0322 holds them all)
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
| `ledger_write_entry`, `platform.open_item_post` (not the inner one), the plans of the months | JOB-MARK-1 | alone |
| `staff_part_waits` | this lane | one row, income over months (0320) |
`open_item_post_claimed` and `open_item_post_scheduled` compare a digest without proofs. That is right: they do so only for suppliers, and a proof is only for customers.

## Crossings and notes, answered
1. **T7A with T8, given to this lane:** the column "Tax to claim back, entered by hand", also in print, spreadsheet and behind its figure. A payment is not in it; a reversal takes it back. It stands beside the difference, not in it; the page names that as the accountant's question.
2. **T7A with T8:** billed on 1300, the account is now 1320, credited: 1300 is back, 1320 untouched, the report ties; a printed 5.01 is 5.01 there. Test for 1 and 2: `batch-272-joined`.
3. **T7A with JOB-MARK-1:** printed tax, 1,200.00 over twelve months and 100.00 at once, both for one job. Tax not claimed back stays on the job for the line at once, and is refused in words for the line over months. Test `batch-272-printed-months`.
4. **T4A with T5 and T8:** the rule names the code, the proof takes tax B away: 1,210.00, not 1,250.00; the credit gives back 1,210.00 after both changed; the paper prints the proof; the report ties. Test `batch-272-rules-proofs`. On a type without posting 105.00 is reviewed and issued, not 112.00: `batch-272-rules-no-posting`. The notes ask for the rule's reason on the paper too: T4A shows it on the page only, and nothing was added here.
5. **Income over months** (0320): no ready form for staff writes `recognizeOverTime` today. A set with it is refused by the worker and the database; in the builder's trial it works (`job-months-invoice`). A test walks every field of that kind.
6. **T8's last SQL** (the longest period that is named) came after its second review; the notes call it read and right.
7. **Older controls** that named a replaced text follow it, among them `t1-registration-overlap`, `tax-company-live-review`, `t4a-rule-over-an-unseen-one`, `t5-credit-follows-its-invoice`. No control is gone.
8. **T7A's copy of a lock** (`tax_assess_printed`, from 0085) has no control of its own, as its review says. Open.

## The general rule: does a compile check become stricter for something that could be live?
T7A: no. A supplier's bill and its credit for goods were refused with any tax; now only when one of them has it. T4A: no. A code beside a charge became optional, and the new refusals need the new `rules`. T8, T5, JOB-MARK-1 and this lane: no compile check.

## Customer B
Compared kind by kind with batch 270: `declareDocumentTax` (T7A, T4A), the new `declareJournalTax` (T7A) and their names in `changeSet`. One new offer in Customize: "Tax on journal lines" (T7A). Release, prompt and the approver's text did not move.

## Shards: a decision for the orchestrator
942 files in 504 shards; two jobs of 250 hold 500. There is a third job now, `postgres-c`, which the script asks for by name and writes like `postgres-b`. It changes `.github/workflows/ci.yml` and what the last CI job waits for. `--repack` alone would give 501. Batch 271 brings more files, so it needs the same.

## Controls
- **Run red and restored here:** `b272-payment-told-from-claimed-back`, `b272-reversal-means-its-entry`, `b272-income-months-open-in-sign-in`, `b272-income-months-open-in-sql`, `t8-hand-not-collected`.
- **For GitHub, new:** all of SALES-TAX-T7A (17), T8 (33), T4A (30), T5 (28), JOB-MARK-1 (5). T8's were to be run on the joined tree: only the one above was.
- **For GitHub, changed or re-pointed (113):** every entry that names a file 0317 to 0322, and `batch-258-shard-in-no-job`.

## Gates
Running; written here when they are over.
