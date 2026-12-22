Verdict: ACCEPT
c645e2951163cb350dbbe1cdaf36b1cb26d84c38

BILLING-FOLLOWUPS-1, round 4. Read: the six commits after `902d75dd4`, and the neighbours' branches for the join. The pure functions,
unit tests and three controls were run in a copy of the tree with node; no database.

## Blocking defects
None. Round-3 B1 is closed at the cause, and N1 is closed as far as the stored facts allow.

## B1, by the review's exact steps
- Start moved a week later (210.00 for 1 to 8 December, daily rule replaced by a flat week): refused, with and without the daily
  press in between; after the void the flat week is drafted once and nothing more. Before the fix it drafted beside the 210.00.
- Only the hand-over corrected: the days in use now come from the review's own use (`runDays` over the evidence the calculation
  has already moved to actual use), so the old charge is outside them and is refused the same way.
- The refusal names the amount, its dates and its rule, says why, and offers "void the invoice" or "put the earlier rules back". Both
  lead out. A draft that can no longer be sent is offered only the second, which is the one that works.
- The record says truthfully that a role made in Customize has no action to correct a hand-over; that test writes the use itself.

## Checked and found right
- Own random walk over the pure functions, with an account of its own: 37,000 orders (20,500 by agreed dates, 16,600 by use), 77,000 presses
  that wrote. Dates moved by an hour, 1, 2, 3, 7, 8 and 10 days both ways, ends and returns set, moved and removed,
  quantity changed, rules replaced, rolled back and retired, drafts left standing, invoices voided. No record was ever charged for more than it
  owed, and no way out got stuck. The same walk with the fix removed finds B1 within a minute, in both walks.
- Can it now refuse or skip money that should be billed? Only a charge of a rule that is GONE is ever compared, so a record whose
  rules never changed is untouched: extended, moved, reopened, voided and billed again behave as before. A record that is extended keeps
  its old days inside the new ones. Rules replaced twice, or retired and brought back, end in one bill or a refusal by name.
- N1: time beside a weekly fee billed in advance goes on after the fee is retired, also when that press found no time to add. The
  press test asks for the SAME plan digest, so a plan ID used again for other work vouches for nothing.
- Quantity kept in the line's fence: compared as a number, never by `sameFence`, so no draft goes stale because of it.
- Days, hours, zones: everything is compared as instants; an hour's difference refuses, it never bills. No local date takes part.
- Two people at once: unchanged; coverage rows are locked before anything is read, and the press is the operation's own invocation.
- Migration 0231 against 0082, the last definitions: only fields added to what is read, and `covers` to what is written. Same signature, SECURITY
  DEFINER, search path, revision check and order of writes; no grant, no lock change. The snapshot holds both functions word for word.
- Total so far: the same function with the same facts (`runs`, `quantity`, `presses`, `withdraw`), over every period it follows.
- Tests: `billing-dates-orders` 3 of 3 (its counts are those in the record), `billing-cover-orders` 2, `billing-followups` 12,
  `billing-drafts` 18: 32 of 32 in the last three. Moving the world to a helper dropped no assertion.
- No permission, industry word or owner ruling.

## Non-blocking notes
1. One case where "stood beside" is too generous (older than this round). Day price and flat week both bound, week one billed by both;
   flat rule retired; quantity changed; week two billed by the day (630.00, a line that also corrects week one, so it covers both weeks);
   day price retired and the flat rule bound alone: 175.00 is drafted for week two too. Without the quantity change it is refused.
   Both rules did stand side by side once, so I do not call it a wrong amount, but the answer should not hang on the quantity.
   Name it in the record; cure: a line vouches only for the days it shares with the charge, not for the whole charge.
2. "Void the invoice" is refused while a payment or a credit is applied to it (`openItem.applied`). The sentence could say "take its
   payment or credit off first". A credited invoice that is not voided still counts as billed. Loud.
3. When only the present rule's own old charge was moved, the sentence names the other rule's charge and says the days "are no longer
   those it was billed for". True of the record, less exact for that charge.
4. Older than this packet: a period closed at zero keeps its checkpoint. Billed week, start moved 3 days later, press, start moved back a
   day, invoice voided: nothing is due until the NEXT period closes, then all of it is billed. Late, not lost.
5. A late hand-over from the outset, even by an hour, makes every old charge count for all days. Named in the record; it only refuses.
6. `billing-dates-orders` took 100 s here (51 s in the lane); watch unit-1 on GitHub.
7. Notes 2 to 4 of round 3 stay open, as the record says.

## Controls that are not genuine
None. All 50 controls of every packet that point at the four source files have an `original` that occurs once. Run here and red for the stated
reason: `bf1-withdrawn-line-forgotten` (re-pointed, genuine), `bf1-press-beside-forgotten`, `bf1-own-moved-total-forgotten`; the quantity one
was run by an equal change. The PostgreSQL ones were read only. `bf1-other-kind-of-price-billed-twice` keeps its mutation.

## Join notes
- Every neighbour clashes in `ci.yml`, `package.json`, `reachability-producers.ts`, most in `run-matrix.sh`. Shards 207 to 209 and
  migration 0231 need new numbers (BATCH-255 already uses 0231 to 0237); then correct `BILLING-1-s3b.md`, the record and the snapshot.
- **RATE-CARD-1 `c5c473640` and RATE-START-1 `505e33bb4`: now THREE conflicts in two files, not one.** The record names only the first.
  (a) `charge-so-far.ts`, `untilNothingIsDue`: keep `const drafting: BillingChargeLine[]` AND `reasons`.
  (b) `billing-generate.ts`, in `reviewChargeBinding`: keep `digest` and `presses` AND `storedIds`.
  (c) the same function's result: keep `runs`, `quantity`, `presses` AND `reasons`. Losing `runs` or `quantity` brings B1 back.
  The second `refuseChargedBefore` in both files must still be given all of them. Run the three new PostgreSQL files on the join, and test a weekly
  fee rolled back beside a rate card whose fourth week costs nothing.
- RATE-START-1 prices time in one window from the first charged moment, so a corrected hand-over changes earlier totals too: run both walks with
  such a rule once on the join (`owedThrough` rates it again per instant; its search is the expensive part).
- BOOKED-STAGES-1 `827476c7f`: conflict in the imports of `billing-quote.ts`: keep `billingAnswer`, `QUANTITY_INVALID`, `withIssuedStart`
  AND `withWayToEdit`, `wayToEdit`. "Move the start" may need an action first there; its own sentence says so.
- CREDIT-PART-1 `9b7b68e56`: no source conflict. An invoice with a live credit cannot be voided, so note 2 becomes ordinary: add the words then.
- BILL-TAKEN-1 `2e368b836`: no source conflict; its migration replaces functions on `open_item_supplied_lines`: `supplied_at` and `released_at`
  must stay clock times set once, as they are there now.
- HOURS-TO-BILL-1 `9ccee7359` and PRICED-SUPPLY-1 `9c40a591b`: no source conflict. Their suppliers never ask this question and it never reads
  their lines; Collect's refusal of a priced invoice is in `docgen-bill.ts`, which this packet does not touch.

## Not verified
- Nothing on PostgreSQL or in a browser; the lane's gate and control counts are its own. Pauses were checked by unit test only, not in my walk.
