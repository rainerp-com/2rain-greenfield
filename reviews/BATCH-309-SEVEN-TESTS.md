Verdict: ACCEPT
9e9e9a740ce01f2a38d25515563595a76743567e

The hash above is the base. This is a provisional Git read of the seven working test changes only. New blobs in Git order were da30005054, af4f6ad407, bbe801029b, cd3873a350, 838e332b7f, e772d0da8f, fca9448b11. Recheck the committed version, including any new behavior. No tests run here.

## Assertions

1. The visit check in `owner-clicks-contract.ts` now names the exact page heading and asks for the current stage shown by the progression. `surface-composition.ts` lines 3407 and 3540 supply it. Quote, Approved and Contracted remain separate, including the refused Contract.
2. `booked-number.test.ts` waits for the offered number, refusal or confirmation after Prepare. It still checks D-1 appears, D-2 is withheld and a typed D-2 is refused by name. It checks both quantities and their movements after every decision.
3. `books-hands-walk.test.ts` retains the complete catalogue comparison and checks each underlying act. The counts match payWhole, addStock and takeOffStock in `books-hands-answers.ts`.
4. `say-entry-limits.test.ts` still uses 50 drafts, both sessions and the comparison between staff and assistant sources. Moving them six months away isolates the later date question. It removes incidental coverage of a real problem on the first of the month. Add the separate proof of finding posted entries with 50 unfinished journals dated the same day, as planned.
5. The three `starter-complete` tests match the extra step in `trade-steps.ts` line 513. They keep the earlier rounds, count 25 steps, demand the new one live by the fifth round, leave only credit limit open and then check all are live. Splitting the preparatory changes still drafts, approves and activates each group.

## For the owner

These tests alone change no live behavior, database function, table, role, login or grant. No money or stock entry is made outside the test fixtures. The product correction to which posted entries appear needs its own read.
