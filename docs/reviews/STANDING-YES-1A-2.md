# Second read of STANDING-YES-1A, the difference 601a5d0ce4 to 061797e461, by the same reader

ACCEPT

Read: `git diff 601a5d0ce4 061797e461` and the code around it. Only small timings were run, no tests. No musts.

**Must 2 is cured on every way I found.**
- `askedValues` (act-asks.ts) refuses anything over 80 characters before a pattern looks at it, and the new pattern has no overlapping parts.
- `bulk-change.ts` keeps the old pattern behind the same limit. At 80 characters the slowest I measured was 0.12 ms. Longer text goes on unchanged, and the ordinary number check (`decimalFits`) refuses it.
- `tax-answer-words.ts`: true. Its only caller hands it the amount column of stored lines, read back from the database. The pattern stands nowhere else in packages, apps or scripts.

**Same answers as before: yes.** I compared old and new on every text of up to 7 characters from `- 0 1 . x` and a line break, with four sizes of field (1.3 million cases): no difference. Precision is at most 38, so 80 characters only refuses numbers padded with dozens of zeros.

**The record is true about must 1, with one gap.** Publishing again helps only where the code does not write the value itself. Where it does, the body fails its check at the publish and the workflow then rests (workflow-admission.ts, `verifiedBefore`) until its code is changed. One clause would do.

**The new tests prove what they say, by reading.**
- The three long lines: the old code took the first and third as numbers and hung on the second.
- `propose` with `arguments`: the old code took it, and its declarations named the word.
- The address: `refusal` also checks that the compiled release lists the workflow as resting. "Refused at saving" is shown through the function that saving calls, not through a save.
- The control's text stands exactly once in the file and still turns the same test red for the same reason.

**Nothing new that does harm.**
- `inputOf`: only a move could ever carry `arguments` in a plan, so nothing rightful is lost. What a workflow does itself after a yes takes another way (`asked`). `setField` keeps its `patch`.
- The order in `read` is right: a right that went away gives "not here", and an act that asks nothing goes straight to the review.

**SHOULDS, none holds up landing**
- The box for an amount of a company's own type does not say its currency (`actAsks` sends only the field's label).
- Older, and not from here: `shown` in packages/operations-agent/src/bulk-plan.ts:195 has a milder pattern of the same sort (0.15 s at 20,000 characters, four times that per doubling) on values of the assistant's plan. I did not check whether so long a value gets that far.
