# BATCH-277: notes for the join (kept by the orchestrator; BINDING)
Base: the head of packet/BATCH-276. Merge its later commits when they come; once main holds 276, merge main.
**Numbers:** here migrations start at 0348, operation readers at 256, page readers at the next free one. ONE last text each for `staff_member_closed_part` and `staff_part_waits`, with the rows of all pieces: a piece's own text would silently lose rows.

## Order. "now" = the code is accepted and may be joined; "wait" = only when this table says so
| | Piece | Take |
|---|---|---|
| 1 | BILL-PRICE-1 | now: accepted at `ab7927c5a`, it has 276 merged; two tests and its record follow |
| 2 | PAPER-NAMES-1 | now: accepted at `4eb1be503`, it has 276 merged; two small build-ins follow |
| 3 | STARTER-2 | now: accepted at `c3370c9b9`; three small build-ins follow |
| 4 | PRICE-LIST-ANY-1 | wait: accepted at `3b1462793` except that "Price exact" must follow "Price" for every role (short read) |
| 5 | LINK-START-1 | wait: one point in repair |
| 6 | PICK-LIST-1 | wait: one point in repair |
| 7 | KIND-COUNT-1 | wait: two points in repair |
| last | LOST-SAYS-1 | only if a line below says so |
"now" means: join that code at once; when the lane pushes its last tests and record, merge its head again.

## Where they meet
- **PAPER-NAMES-1 and BILL-PRICE-1 both claim 0348 and reader 256**, and both state the closed-part function again: the later one starts from the other's text (`via` of PAPER-NAMES-1, the rows of BILL-PRICE-1, `placeChanges`, `losses`, `eachAccount`). KIND-COUNT-1 (0345), PICK-LIST-1 (0345) and PRICE-LIST-ANY-1 (0347) started from older texts: compare row by row with the last text on your tree.
- **BILL-PRICE-1:** goods and stock functions start from 0342, 0345 to 0347 in it; keep that. Locks: items before the order (its cure), and KIND-COUNT-1's lock of the kind in ADR-0094's order beside it: write the full order of a sale, a shipment, a bill and a write-off in the record.
- **Tests the join owes** (PostgreSQL, figures by hand):
  1. BILL-PRICE-1 with PRICE-LIST-ANY-1: the supplier's own price for an item (12.00) stands on the order, the bill says 13.00; stock 78.00 for the six left of ten, 4.00 on what left; a second supplier's 11.50 is untouched.
  2. KIND-COUNT-1 with PICK-LIST-1: a hire that leaves today asks for 2 by kind and nobody has picked yet: the list names the kind, the number and "not chosen yet"; it never vanishes. After the pick it shows the two by name, nothing twice.
  3. KIND-COUNT-1 with LOST-UNIT-2 and MOVE-IN-BOOKS-1: a lost one of the kind is not free, taken back it is; one moved to the other yard counts there.
  4. KIND-COUNT-1 with EXCHANGE-ASKS-1: an exchange takes another of the same kind that nobody asked for; the last one that is asked for is refused or named, by the company's own choice.
  5. LINK-START-1 with PRICE-LIST-ANY-1: a line that starts its note and a price from the item: the price list decides the price, the item's other fields fill in; another item changes both, a typed value stays.
  6. LINK-START-1 with PAPER-NAMES-1: a paper shows the name behind a link that filled itself in; a person without the right to that record sees no name on it.
  7. STARTER-2 with all: its journeys stay green; the ready-made company gets nothing new by itself.
- **LINK-START-1** starts from 275, the others from 276: its conflicts in module-runtime-interpreter.ts and the form code are to be read by meaning; PRICE-LIST-ANY-1 changes the same save.
- LINK-SET-LATER-S3 (278) follows LINK-START-1: nothing of it here.

## News
- STARTER-2: BUILT, its record is final: merge `3a49edf79` (your 60855a2a6 plus its record).
- BATCH-276 will push six repaired controls and the cure of test/unit/sell-home.test.ts (it read 0341, not the last text): merge its head when it does.
- Batch 275 is on main (2d971abc5). Merge main once BATCH-276 has it.
- **PICK-LIST-1: accepted, take `239832c34` now** (its record with the gates follows). Binding for the join, from its third read (origin/claude/review-PICK-LIST-1); none of the three shows as a conflict or a red test:
  1. ASKED BY KIND (with KIND-COUNT-1): `unitsOut` in pick-list-read.ts would show "Small pump", 1, as if chosen, because the live answer gives the kind as `resourceId` plus a `quantity`. Wanted: "2 small pump, not chosen yet" under "No place known", told by the role's Hold (`kind: 'class'`). 3 asked and 1 picked: P-2 at its place, plus 2 not chosen.
  2. FREE STOCK: the list must subtract what is asked by kind, or say so at the item; else it says "takes 1" where Take refuses (`stock.askedByKind`).
  3. A LOST UNIT: a later hire keeps its booking, marked `unitLost`: the list says "the booked one is lost, choose another"; the hire never vanishes, and nobody is sent to fetch a lost unit.
  One test each in pick-sheet-booked; in booking-binding-schema.ts keep both `quantity` and `unitLost`. Points 1 and 2 when KIND-COUNT-1 joins, point 3 at once.
- **PRICE-LIST-ANY-1: code accepted, take `9c2843ab5` now** (its last tests and record follow; read origin/claude/review-PRICE-LIST-ANY-1). MIGRATION: next free number, starting from your last text plus this packet's ONE row; its own 0347 would reopen what three other packets closed.
- **PRICE-LIST-ANY-1 with LINK-START-1: twelve conflicts in the same save. Four lose money rules in silence, BINDING, one test with figures each:**
  1. The early return in `refillAfterLinkSet` must not skip the LINES when the order itself has no starting rule: a changed customer would keep the old prices (108.00 instead of 102.00).
  2. When a customer or an item changes because ANOTHER link did, the lines are asked again; `linkedAt` reads `startedLinks` first.
  3. `fillingWhatMayChange` keeps the stop after a refusal, the "Since then" try, and the entry for orders where only the lines are priced.
  4. Two equal prices still REFUSE; LINK-START-1 alone would let the old price stay.
  packet/LINK-SET-LATER-S3 has merged both already (84bda25e6, 85c815b51): look how it settled them, but do not take it over unread, these four may be wrong there too. After this merge push at once and write 'joined save ready' in the record: the reviewer reads only these four points before anything goes to GitHub.
- **LINK-START-1: still WAIT** (one point about rights in its last difference: stored words with a cost could reach a person who may not see it). For its join, from its reviewer (origin/claude/review-LINK-START-1), beside the four points above: the price refusals of PRICE-LIST-ANY-1 come BEFORE the new 'stays' branches, or a changed quantity silently keeps the old price; ONE `fillingWhatMayChange`, where `refused` ends all tries; a filled-in customer or item link reprices the lines; quantity, unit, day and currency are settled before the price; carry `reads`, `rulesRead` and `startedLinks` into `refillRecord`; both pieces call different shapes `v6`: give one the next number; measure a save of an order with 30 lines before and after. With PAPER-NAMES-1 keep the followed link in the change documents, issued bills read it there; one joint test.
- **KIND-COUNT-1: WAIT for one last small cure (lots).** You may already join 782c504a3 as a rehearsal and take the cure as a second merge. Binding for the join (origin/claude/review-KIND-COUNT-1), nothing of it shows as a conflict or a red test; one test each:
  1. A LOST UNIT counts as free when the kind has no "lost" stage: add `booking_unit_lost` to the count (3 pumps, one lost: 2, as things without stock and as unnumbered stock; the good P-1 is offered, never the lost P-3).
  2. "KEPT AT" (MOVE-IN-BOOKS-1): with all of a kind asked for under "stop", a transfer is refused with that reason; a changed "Kept at" that leaves a shop short is named in the short list.
  3. LOCKS: a list of steps locks the thing but not its KIND (`lock_record_allocations`): take the kind's lock too, in the order of the review, also in the undo of LOST-UNIT-2; a race of a hand-over from a list beside one by button, on two pumps of one kind. The kind's lock at commit waits at most 0.7 s: never longer.
  4. CLOSED PARTS: only the two `byKind` rows go into the last texts; its own whole texts would reopen what five others closed. Renumber 0345, controls and tests follow.
- **LINK-START-1: code accepted, take `0a352f14c` now** (a test of the unrelated edit and its record follow). Its join points and the four rules of the joined save above are binding. In the join run its real-save test once more with price-list words ("The price is 0.125, more decimal places than this field keeps"): a role without cost and price reads none of it, at no door. Push the joined save alone, first, and write 'joined save ready' in the record.
- **KIND-COUNT-1: accepted, take `957d6ca55` now.** Its four join points above are binding. ALL SEVEN pieces are accepted now. Besides, in the join: the sentence on the list for "too many different bookings" also says that somebody may have to change machines half way; a test for 1 piece of lot L-7 beside 5 of L-8 (one free thing, not three).
- BATCH-276 has its last cures at `aa3b97565` (a missing right to the books answers 403 again; three tests): merge that head.
- When all seven are in: 'all pieces joined' in the log; an independent join review starts at once. LOST-SAYS-1 is NOT part of 277.
- BILL-PRICE-1: BUILT, its record is final: merge `a6fa8e7ed`.

## The joined save: ACCEPT at f1fd70967 (origin/claude/review-BATCH-277-SAVE). Build in, no reread
1. Three tests with figures: (a) quantity, unit, day or currency that starts by itself BEFORE the price is looked up; (b) one refused line when the customer changes: all lines keep the old price and each says so; (c) a required price with none found at another quantity.
2. Two controls (money): the followed customer, and the order of the rules.
3. The measured time of a save of 30 lines in the record, normal and refused.
These go in together with whatever the join review of the whole batch (BATCH-277, still being read) asks for.
- PICK-LIST-1: BUILT, record final: merge `1e29cfc5b` (record only since 239832c34). BATCH-276's newest head is `8f2afafe9` (one test waits a second longer): merge it.
- LINK-START-1: BUILT, record final: merge `086ecf678` (record only since the join). KIND-COUNT-1 `4b22ffe78` is in; its record still owes GATES_NOTE.
- `74280b5bd` on this branch is the orchestrator's: `rc-given-back-after-ahead` names the third test it turns red (found by the nightly controls of main).
- As soon as batch 276 is on main (about 19:30Z): merge origin/main once, before the last quick checks.
- KIND-COUNT-1: BUILT, record final: merge `b05efd986`. PRICE-LIST-ANY-1 `9626e5a52` is in.
- PRICE-LIST-ANY-1: BUILT, record final: merge `6f22f211a`.
- PAPER-NAMES-1: BUILT, record final: merge `d8a4cc401`. Main holds 276 since 19:29Z (`135f330ca`): merge main.
