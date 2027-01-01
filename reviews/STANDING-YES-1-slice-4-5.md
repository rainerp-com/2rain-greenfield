Verdict: REVISE
ab1935e259d944d55005f2d88e9bc3a3e745fc43

# STANDING-YES-1, slice 4, books and payments

Git only. The record is the only difference since 0d485cfe42f3cc1a2fc648ebf79dc61ae1b67f7e. The later review branches were unavailable locally, so I went back to a433a4578eb43f942b8ff4efed28501bc5ea192a and read the changes, the payment path and the combined risks over 664870329a. I ran no tests. The claim that all the money checks had passed did not decide this verdict.

## Must

**A payment can use every cent of itself yet leave part of the bill unpaid.** The owner signs for “all that is left of the document” in `0514_standing_yes_books.sql`. The normal page works that out correctly. A faulty page server sending 80.00 for a bill with 120.00 left, under a limit of 100.00, would pass the database check. It would record the payment and count 80.00. The owner expected the bill to wait.

In `standing_yes_figure`, 0514 lines 186–196, the payment, the amount applied and the named bill all agree in that case. The ordinary application permits partial payment (`open-item-capability-executor.ts` lines 5594 and 5640). The check at commit calls the same function again. Neither check asks what is left on the bill.

Before returning the payment amount, read the balance of `p.record_id` through `standing_record_value`, with `paper->>'on'` and `paper->>'balance'`. Refuse if `standing_cents` of that value is distinct from zero. Prove that when only the named bill's remaining balance changes from zero to a positive amount, the payment check refuses. Keep the existing case of 120.00 with 50.00 paid earlier and the final 70.00 counted.

## Checked

RULE ZERO holds. The new payment act is in the shared step catalogue and reuses settlement on a single record. The contract now includes checks bound to creation of what the act makes. Changing or removing one changes the contract. The settled stages are included. The list of allowed accounts keeps out a cash refund. The two reviews compare the version taken with the one read. Payment history follows the receipt of that operation and key in this tenant and environment. The three payment steps share a transaction, while the daily count is taken last.

## At the join and shoulds

Preserve the tax, price and older-bill warnings when joining with BILL-TWICE-1, including `otherPrices` for stock outside the books. Its current summary alone does not stop a program. Keep the path that refuses an older-bill exception to a program. Renumber 0514 after the migrations already in 664870329a and carry the control paths with it. The new controls each target one place. The branch still lacks observed red results for `sy1-a-refund-is-no-bill`, `sy1-what-starts-when-it-is-paid` and `sy1-what-was-taken-is-what-is-done`. The architecture comments claim the first two ran.

## For the owner

No new table, login or business right. Three columns say which transaction wrote a ledger entry and which use of a standing yes supported an entry or paper. The existing confirmation login `north_star_approval_issuer` alone can call the two longer forms of `ledger_attest_approval` and `open_item_attest_approval`. They keep that use with the confirmation. A tax read can use the signer's current right for the company and act. The programs stay closed in the real sign-in. The payment button records a payment and sends no instruction to a bank.

Seven new functions are internal. `standing_issue_of` finds the paper being issued. `standing_pays` finds how to pay it. `opened_key` and `standing_pays_pairs` identify the three steps. `standing_linked` checks which record the payment names. `standing_runs` finds the operation. `standing_pays_its_own` tells the owner if this program also makes or issues the papers it pays. Two indexes find entries of the transaction and proposals that made a payment. The record lists the three columns and two callable functions. Include the internal list with the owner's batch summary.
