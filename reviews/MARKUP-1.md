Verdict: ACCEPT
dd2dc4ff54cbd37b804c0681fd59bd716181c7db
# MARKUP-1: reread, round 2 (read only, nothing was run; first round: REVISE at eac3ca6dcf663130f4f2f8f64fefcaef22cc68f7)
Read: every product line changed since eac3ca6dc (six files), the changed tests, controls and record. No new fault in money, rights, data or behaviour.

## C1 to C5: cured at the cause
- **C1, the note fits.** `sinceThen` and `typedOver` try shorter names first, then leave out the advice, then name no amount at all; an amount is never cut (`packages/canonical-model/src/starting-value.ts`, `fitting`). All three ways that failed go through it: an ordinary save, an approved cost, an edit of the job. Tests: names up to 180 characters with 7-digit amounts, free, issued and agreed; on PostgreSQL an 80-character name through a save, the job and an approval. Without the cure the save or the approval fails there, or the note lacks the new amount.
- **C2, no calculation behind the price.** `logicBlockTargetProblem` refuses the cost, the lowest price and whatever the platform works them out from. The same check runs when a design is drafted, when it is approved, and at each write. Tested in both orders, with a control.
- **C3, the difference is of the price that stands there.** The old text is kept only when cost and price are both unchanged, otherwise it is worked out anew. Tests: 160.00 gives 8.75 more; 150.00 gives the old sentence; 168.75 gives "Cost 135.00 plus 25 %"; agreed at 160.00 gives 8.75 more.
- **C4, the currency stays.** A rule that compares currencies needs the currency of its own record required and fixed at creation, by the check that totals already use; Customize names the field to fix. Taking the "fixed" off later is refused by the same check. Tests: refused without it, and an edit of the job from CAD to USD is refused on PostgreSQL. With a control.
- **C5, a cost that can be read counts as seen.** A visible amount plus a percentage of the design, or plus a table the role sees, now refuses the tick, through any steps; with the amount or the table's percentage hidden it is allowed. Both tested, the percentage with a control.

The three new controls each switch off just the protection they name. Every older control on the changed product files still finds its text exactly once (474 checked against 2d55460ef..dd2dc4ff5).

## For the join
- The "Gates" part of the record is still that of the first round: it does not say which PostgreSQL files ran on dd2dc4ff5. Before the full run, run on the joined tree: `mark-up`, `mark-up-links`, `proof2-repair-stock`, `starting-values`, `starting-values-agreed`, `role-shown-prices`, `logic-block-targets`, `logic-block-rederive`, and the unit files `mark-up`, `starting-values`, `role-reads`, `logic-block-review-fixes`.

## Filed (no round)
- With very long names and amounts the advice ("put the difference on a line of its own") is left out; the figures stay.
- A rule that compares nothing (a percentage on a cost in the same currency field) does not ask for a fixed currency: a person who changes that currency relabels cost and price together, as with any typed amount.
- The control for C5 covers the percentage; the table is held by the test alone.
- From round 1, unchanged: after a void the note says "on an issued bill" until the cost or the price changes; emptied with no cost the line leaves the draft, named at the press; a currency emptied in the same save is compared with the old one.
- "Ordered cost" and a first bill for a part (60.00 of 120.00) belongs to SMALL-GAPS-271, not here.
