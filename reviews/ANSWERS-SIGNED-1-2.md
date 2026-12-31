Verdict: ACCEPT
63154e2bc6d72106b018653a72f2d383ab4c95c2

ANSWERS-SIGNED-1, the difference 90ded06dbc..63154e2bc6 alone (the rest was accepted in reviews/ANSWERS-SIGNED-1-1.md). By git only; nothing was run, so what the record says it ran is taken as its word, and GitHub's run of the controls is the measure.

## Musts
None.

## The two shoulds of the first read
1. **An altered row is refused with a word to the person: cured.** `altered()` now makes a `ReleaseApprovalError` with `REVIEWED_DIFF_MISMATCH`. `refusedForGood` turns that into "reviewed text differs", the receipt is written in a transaction of its own after the approval was rolled back, and the page has its sentence for it. The class moved to a file of its own and is given on from the old place, so it is one class and `instanceof` holds for every caller. The test puts other answers, with a fitting digest, under the ID of the true ones: `parseUpgradeRecord` then gives nothing, so it does come to `altered()` and not to the comparison of the text. Afterwards the true row is put back and the same review is signed and goes live.
2. **Each control has words of its own: cured.** With `refused-and-nobody-told` nothing goes live and the receipt is missing, so it stops at "it was refused, and nobody is told". `verifier-trusts-the-text` stops before that, at "a text with another word was approved".

## Also looked at
- Nothing new is allowed by this difference: no migration, right, login or changed check in the program. It only changes how a refusal is told. RULE ZERO is not touched.
- `reviewed-additions.ts` in the list of `refusal-words.test.ts` is right: the code is met by the worker, as in `release-approval-service.ts`, and the person's sentence comes from the receipt.
- The test moves the window of the sign-in attempts back by 16 minutes, as three other test helpers do. The limit itself is unchanged.

## Shoulds
None.

## For the joiner, and the owner's list
As in the first read. Migration 0498 needs a new number. Credit limits still need a walk through a yes before they open in the real sign-in.
