by READ-TIME-PRICE-1, 2026-12-31T09:34Z

REVISE: TIME-PRICE-1 at 88e770dcc69ba6bdb7b7fe4d748fff1015d300c7. Whole read: claude/review-TIME-PRICE-1-1, reviews/TIME-PRICE-1-1.md.
Must 1: the new fence cell $ends:firstBack / $ends:allBack on charge lines makes storedNow in unbilled-lines-read.ts throw; the callers catch it, so the amount "not billed yet", the warning before a move and the reason after a refused Issue go quiet. Take the end cells out there and compare them with endCellNow; a test with a bill button and a rule allBack on one record.
Must 2: 0447 states staff_member_closed_part whole from 0445; after 0456 and 0458 of BATCH-301 it would open five closed parts again (among them the guess that sends words to the AI service). Change it in place with a DO block, as it does for staff_part_waits.
The money (rounding, blocks, end, credits, tax, issued bills) is right where followed. Four shoulds and the joiner's list stand in the review: at the join it needs numbers after 0465 and two new readers (324 and 325 are taken).
