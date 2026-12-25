Verdict: ACCEPT
dc8519e3947048679bffa17ed6eba80ac0d7fdf3

# COUNT-BOOKS-1, Round 2
Read: the whole difference since 09bed1817, by reading only. Nothing was run; figures are worked out by hand. Migration
lines are those of 0294 on this commit. Round 1 is in the history of this branch.

The three blocking points are repaired and I found no new wrong money or stock.
**One condition, before or at the join (mechanical, the architecture gate should be red until it is done):** eleven older controls
now change a dead text. The migration states `stock_cost_undo_plan` and `stock_finish_undo_plan` again, but the controls
still point at 0261 and 0288. Until they are moved they prove nothing. Set `file` to this migration; each `original` stands
there exactly once, so nothing else changes:
- FREIGHT-COST-1 (0261): late-cost-undo-closed-month, -after-leaving, -day, -leaves-less, -waits, late-cost-merged-said,
  late-cost-digest-withheld;
- MAKE-STOCK-1 (0288): finish-undo-out-on-hire, -stock-left, -whole, -added-cost.
Then run those eleven again. Do not join without it.

## My blocking points of round 1
1. **Closed by a stored word: done.** 0294:22 reads the installer's row with the ruling; no row is no. Asked at 0294:772 in
   `stock_check_fresh` (every writer of a count, correction or adjustment passes it) and at 0294:1122 in the preview, also
   for a reversal. The program flag and the setting are gone everywhere. Example: closed, 7 at 2.67, count 6: refused, 18.69
   stays. The word opens the whole customer, not one company; that is how every part works, the record says so, and each
   company still needs its own account 5200 before anything posts.
2. **The yes bound to the figures: done.** 0294:1072-1074 refuses a difference without a digest before the first fact, whoever
   sends it; 0294:982 compares it with what is about to be booked. Example: 7 at 2.67, read 2.67, a receipt moves the average
   to 4.00, press: refused, read again. A person without the cost right gets a digest too, made of line, item, quantity
   and the ids of movements and later costs: no amount is in it, and it changes whenever an amount could. The assistant
   refuses to plan such a post, also with an AI employee set to "run", and names the document. A plain page without the
   preview is refused by the same line. A reversal needs no digest; its page says "to the cent", without amounts, as recorded.
3. **Late freight: done.** 0294:439-453: the lines of one item on one document are one movement of their sum. One machine at
   5,000.00, -1 and +1: sum 0, no movement; 300.00 freight: Inventory 300.00, cost of sales 0.00, the machine 5,300.00, in
   both line orders; taken back: 5,000.00. With a loss: 10 at 8.00, -3 and +1: 16.00 out, 64.00 left; 10.00 freight: 8.00
   stays, 2.00 to cost of sales, 72.00 for 8. More found than lost (-1 and +2): sum +1, nothing leaves. A reversal is summed
   the same way and points at the line its original counts as; reversed net 0 is again no movement. Found on a later
   document: cost of sales, said in the record; I accept it.

## My smaller points of round 1
- Wrong currency: done (0294:892-894). CAD history, "USD 3.25" is refused in words; an item without history may take any.
- Nobody can read costs where only the built-in receipt exists: done (0294:908), see new point 2.
- Constraint and empty set loosened for all kinds: done (0294:60 trigger; 0294:812, other kinds keep the old comparison).
- Day of the entry: done, in record, kernel table and dialog ("Booked on ..., the day this document states").
- `stock_units_gone`: done (0294:1194). It still counts per serial number, so -1 of one unit and +1 of another does not hide the
  missing one. A unit missing and not reversed is still not booked.
- Confirmation id: done (`confirmation` in the stored yes). Comment above the wrong line: done.
- Freight on scrap dated before it: unchanged, same as shipments; no repair was asked.
- Missing controls: all added (no digest, closed in post and preview, late cost and its undo, day, ledger line, currency).
  Each `original` occurs once and removes what it names. Labour has no test of its own; it uses the same trace.

## Looked for and not found
- A cent without a piece, or a piece without its cent: the posting code for amounts is unchanged; the trace now follows it.
- A difference booked twice or not at all; a mirror without its original; another company's rows (company is in every new read).
- A way past the stored word: the older posting route asks the same function first; a movement written without it is refused by
  the completeness check at commit.
- A lost clause: the fourteen restated functions compared with main's last text. The two undo plans differ in one clause each.
- A new grant, permission, role or account: none. New functions are closed to PUBLIC.
- Weaker older tests: none. `count-books-units` no longer gives its parts a valued take; it now covers the built-in receipt.
  The merge control moved from `merge-live-bodies` to `stock-difference-live-bodies` compares the live text and is as strict.

## New smaller points (none holds the join)
1. Undoing a finish after a count moved goods. Two equal parts at A, one just finished; a stock document moves one -1 A, +1 B; undo of
   the finish now takes the other one at A. A real transfer refuses this ("moved since", 0294:534), and round 1 refused it too.
   The cents are right, the piece may be the wrong one. Repair: let that check also sum count, correction and adjustment lines
   at the place of the finish.
2. The new second way to be a cost reader (0294:908) does not look at costs of an action an earlier design had and this one has
   not. Such a person sees the average in the dialog while the value page shows none. Needs the item cost page and all its
   lists in this company; rare.
3. In a design that reviews its stock documents, something found without a known cost is refused with "enter what one costs",
   and that review has no place to type it. Safe, but stuck; use a count instead, or say so in the sentence.
4. The assistant can no longer plan "make a transfer and post it" in one plan in a company with stock in its books. Recorded.
5. After any movement of the item anywhere, a transfer included, a person without the cost right is asked again. Harmless.

## For the join
- BATCH-270, after 269. Migrations from 0297: this one gets the next free number. 269 brings 0294 to 0296.
  Rename it in: the three unit tests' reading (`stock-difference.test.ts` by name; the live-bodies test finds it by its ending),
  comments in `stock-difference.ts` and `staff-review-kinds.ts`, `posting-kernel-guarantees.md`, the record, the snapshot, and `file` in
  every evidence list that names it, FREIGHT-COST-1 and MAKE-STOCK-1 included (condition above).
- `staff_part_waits`: this piece does not state it. Keep the text of 269's 0295 and add no line for `stockDifferences`: it
  is no part of a design. In `staff-review-kinds.ts` keep both sides of `STAFF_PARTS_OPENABLE`.
- 269's 0294 to 0296 state none of the fourteen functions again. Any other piece of 270 that does must keep the arms for
  count, correction and adjustment; the live-bodies test shows a loss only if this migration comes last, so compare by hand.
- 0296 states `ledger_apply_account_put` again: check once that "Put account" still takes the kind `stock_differences`.
- Regenerate ci.yml, package.json, run-matrix.sh, reachability-producers and CLASSIFIED; do not merge them by hand.
- Do not run `staff open-kinds stockDifferences` as part of the join. It is opened afterwards, by name, with the owner's ruling.

## Not verified
No test, control, database or browser was run; gates of this commit were still open. Not confirmed: tests with a made-up
operation gateway that lacks `showsFiguresFirst`; printed papers of a count; booking a unit in the same second as its scrap;
speed of the summed trace on an item with very many movements.
