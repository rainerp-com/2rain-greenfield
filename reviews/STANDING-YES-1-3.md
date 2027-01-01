Verdict: ACCEPT
2a69e9383079fd50ef5357fc5a8bf2b4bb7fcfbc

# STANDING-YES-1, slices 4 and 5: the cures after the second reads

Read: the difference a433a4578e..2a69e93830 and nothing else, by git only; I ran nothing. Asked: the must of the rights half, the must of slice 5, the three shoulds of the money half.

RULE ZERO: no breach. The new lines go by what an act makes and by the kind of a part; no type, page or trade is named.

## Musts
None.

## Cured, looked at in the code
- **A check on the payment is part of what is signed** (0514, `standing_act_parts`). Each row of `formulaRules` that is bound to a create operation of a type that the act makes now stands in the contract, whole. Added, changed or taken off, it ends the yes, and the page says "a rule of yours asks it". `standing_act_never` lets that part through, so the act can still be signed. It is wider than was asked, and rightly: the use of the payment, a slip and a draft are in it too, so the same gap of slices 2 and 3 is closed in the same place. The judge test asks all three cases, that it can be signed with the check, and that a check on another type changes nothing.
- **A maker's words in both reviews of a workflow.** A field or link that the design does not have is told as "a field that this application does not have", in both. I looked for a way round it: the names come from the design alone, and the other names a workflow brings (acts, reads, its own id) have a closed form without spaces or line breaks. `amountFieldId` and `fills` now refuse quotation marks, line breaks and marks that turn the direction. "This allows nothing" is a line of its own in both, and the test looks for the whole line.
- **History** tells the same as before, and companies stay as far apart: operation and key are compared together now, and who wrote it as well. But it is not faster; see should 1.
- **Two ways to pay** are sorted by character at both places, as the page and the engine do, with a test on a pair that a language would sort the other way.
- **The page that is signed** says that a line changed as the bill is issued is counted as changed. That is what the code does.
- **The form** no longer says "as the maker would like it" where somebody had typed something else first. `standing_wishes_open` is in the owner's list.

## Shoulds
1. **The cure of the slow history does not cure it** (0514, `standing_yes_told`). Its comment says that the key of a receipt begins with who wrote it. That was so in 0009; 0010 made the key company group, environment, action, key, and there is no other index. So the new comparison with the program's identity finds nothing faster, and the history of a payment made by a program may still read all receipts of that environment. Nothing is told wrongly. Cure, as the money half said: take the pairs apart (`jsonb_array_elements(k.pairs)`), go to the receipt by `action_id` and `idempotency_key`, then compare the document; and put the comment right.
2. **One of its tests is red on GitHub at this commit, and by its text not by chance:** `program-apps-signed`, "a call under way ends, and none begins" (line 171). It is no part of this difference; slice 5 added it earlier. The test waits for `programs.closed` or `program.notCalling`; the shared transaction refuses sooner, with "program call ended". The door is shut, so no harm, but the full run will be red. Cure: let the test expect that refusal there, and ask the function's own guard apart, or the claim that it refuses by itself stays unproved.
3. `standing-yes-judge`, which holds the proof of the first cure, is not among the files that run on GitHub at this commit. It has to be green before this lands.

## At the join
The schema snapshot holds the same function texts as 0514. A yes signed under the older text of slices 2 and 3, on a type with such a check, ends and has to be signed again: the safe direction, and all of it is still shut.

## For the owner
Nothing new: no right, login, table or function comes with this difference.

## What reading cannot settle
At the time of writing 7 of the 17 files had ended green on GitHub, 1 red (should 2), 9 were still running.
