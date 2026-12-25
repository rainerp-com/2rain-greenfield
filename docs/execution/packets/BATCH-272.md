# BATCH-272 — the tax pieces joined, and one last text of each function they share

Status: BUILDING (no piece is accepted yet; joined early on `packet/BATCH-272-try`)
CI tier: pending full
Branch `packet/BATCH-272` from `packet/BATCH-270` `8622e48a0`. Integrator lane: no new feature. Batch 272 is laid on top of batch 271 at the end.

## One last text of each shared function
| Function | Piece | What it adds |
|---|---|---|
| `tax_subject_state`, `tax_review`, `tax_confirm` | T4A | the change "a tax rule" |
| the same three, and the two action checks of `tax_catalog_receipts` / `tax_catalog_reviews` | T5 | the changes "a customer's proof" and its end |
| `open_item_post_facts` | T4A | wraps the older text (`open_item_post_typed_facts`) and answers the code by rule |
| `open_item_post_preview`, `open_item_assess_tax`, `open_item_post` | T7A | printed tax, tax claimed back, credit of a supplier bill |
| the same three | T5 | the customer's proof, read by the database |
