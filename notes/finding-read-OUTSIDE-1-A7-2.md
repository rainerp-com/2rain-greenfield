by READ-OUTSIDE-1-A7-2, 2026-12-31T03:56Z

REVISE at 27f217541133608fac597d0465335c20601c7445, for M-1 (BATCH-303). Review: reviews/OUTSIDE-1-A7-code-2.md on claude/review-OUTSIDE-1-A7-code-2.
The first read's two musts, the ruling on the share and shoulds 1 to 6 are cured. One must is left, small:
1. paid-amount-fact.ts `settled` with bills-paid-fact.ts `usesOn`: a credit of the lines of ANOTHER bill, used on a bill of two records, counts as `byLine`, though no line of this bill was credited. Two visits of 100.00 on one bill, such a credit of 100.00 used on it, 100.00 paid: owed 0, and the one payment carries both.
   Cure: `byLine` only where the note names this very bill, else `loose`. One PostgreSQL case and one control. The share does not move.
Not run; worked out from the code. Join: suites 879, 880 and 881 are taken in 302.
