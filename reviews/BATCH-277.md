Verdict: ACCEPT
359055870d8fadbd85c38b2a5fb19d9c47fb04a8

Third read, only the difference since 032c01454, with git only; nothing was run here. No blocking fault. What the review owed is in the tree. The merge still waits for the green full run on the final commit.

## 1. Changed production code: right, and no wider than it says
- **Trigger renamed** (0348, `with_its_bill_price`). Same function, same table, same moment. PostgreSQL fires by name, so `standing_never_a_person` is asked first now and a robot gets its own refusal. Both still refuse; the schema picture has the new name.
- **The plain list of a paper** (`linked-names.ts`) asks the shared `inspectPredicateForExecution`, which accepts only the literal `true`. Same answer for every valid design, narrower for a malformed one.
- **The Customize page** names an empty tab icon, as the other pages do. `booking.ts` changed in a comment only, and `run-matrix.sh` got shards 727 to 732.
- Nothing here touches rights, amounts, stock or the line between companies.

## 2. Tests: not weaker, with one small gap
**The starter in four files.** Every check of the long journey still stands: rounds of 2, 11 and 4 steps, then the 3, then the last 1, together 21; one change for each round; the four sentences read before approval; every step live; and the whole trade with the same figures (15 on hand, 37.50, 110.00 both sides). `RELEASE_WAIT` went from 240 to 480 s: a limit on waiting, no assertion. The browser now starts inside the `try`, so a failed start closes the application.
Gap, filed: the company that trades is INSTALLED with the starter, no longer the one that took it by approvals. No test now uses a starter company right after its last "Activate now". One order saved and opened at the end of `starter-complete-last` would close it.

**The controls of 9109aeddd.** For each I read the protection removed and the assertion that then speaks. Each needle stands once in its file.
- `b277-other-company-on-the-list`: South's list no longer equals the one from before. Right. Its second test turns red only because the first stopped before the goods went (3 there, not 2): a knock-on.
- `b277-lost-one-given`: "the lost one is never given". Right. `b277-lost-one-counted`: 3 free instead of 2. Right; "3 !== 1" is a knock-on.
- `b277-list-takes-the-kind`: 1 !== 0 is PostgreSQL's count of deadlocks. Right.
- `b277-followed-customer`, four tests: old price, no "Since then", saved instead of refused, old price on 30 lines. Right.
- `b277-price-of-before`: the save goes through, so the rejection is missing. `b277-price-comes-last`: not 12 at 9.00 for 108.00. Both right.
- `bill-price-shop-of-each-take`: "a shop archived" speaks with its own words. In "the whole way and back" every other comparison has words of its own, so the bare "strictly deep-equal" is the amount for each shop. Right.
- `bill-price-order-not-held`: the first test names the protection itself ("an act holds the order and waits for the item"). In "two bills for the same goods" the second bill is still refused, but as "The reviewed document changed" instead of having nothing left to bill. That follows from the changed order of locks, no cent is booked twice, and the declaration is honest. A consequence, not the proof.
- `drafter-template-listed-field`: it had survived, because its test never reached the text it removes. It is now pressed the page's way, header and column; the old test stays. Stronger.
- `paper-names-signature-hidden-field`: the assertion that who signed is not told has words of its own. Right.
- `pla-equal-prices-pass-in-silence`: "succeeded" where "equally close" must stand. Right. `pla-proposal-in-another-currency`: the price is not asked anew when the currency goes back to CAD. Same condition, right; the harmful direction, a CAD price in USD, is hidden there by the changed quantity.
- `rc-given-back-after-ahead` (RHYTHM-CUSTOMER-1, one test added): "that needs a credit". Right.

**Other tests.** `batch-277-kind-places` now expects the second machine's change of place to be refused while its stock is asked for, and still names the short hire: stricter. `line-prices-roles` is two files with nothing lost.

## 3. What the review owed: all there
- B1 with two companies: North asks 1, South reads nothing and its goods go; South asks 2, it is said and refused, and the figure is 2. With its control.
- Four asked for, then one lost: the hire is named with 1 missing; taken back, nobody.
- A lot past its day: three free, all three handed over.
- The whole starter with the new choices: opens, saves, goes back.
- The save review: 12 at 9.00 is 108.00; one refused line of three keeps all at 8.50 and says so; a required price that is gone is refused and 9.00 stays; both controls; 30 lines 481 ms, with one refused 722 ms.
- The general rule answers for all seven pieces.

## Filed (no round)
- `batch-277-price-words` lost its test of a REFUSAL, because such a price may now stay empty. By reading, the sentence can still tell a figure in one narrow case, unchanged since the accepted head: an order whose bill is compared keeps its price required; somebody who may edit but not add lines, and from whom the price is hidden, changes the quantity, and the supplier's price is 0.125. The refusal quotes `found.basis` (`module-runtime-interpreter.ts` 8366): "The price is 0.125, more decimal places ...". Not run. Cure when next there: leave the figure out of that refusal for whom the price is hidden, and put the test back on such an order.
- The record still holds `@@PG@@` and `@@PT@@` in its gates; fill them in before BUILT.
- I saw no result of the corrected controls on GitHub; they must be red for these reasons in the batch's run.

---

# Second read, at 032c01454e52faf15a6f465a6afd1a4256686690: ACCEPT

Second read, only the difference since 2dea49ac3, with git only; nothing was run here. This accepts the code. The tests named below are still missing, and the merge waits for them and for the green full run.

## The code
1. **B1 is cured** (0352, `booking_stock_shown`). `kept` holds the company of each thing, and only requests of that company count, per kind and company. South, which asked for nothing, reads nothing when North confirms 1; when South itself asks for 3 the words stand. The `asked` figure of `stock.askedByKind` counts only the company whose stock moves, and is 0 rather than empty. Whether a move is refused is unchanged.
2. **A lost machine of a kind (cb91b75d1): right, and a real hole.** The first read was wrong to call this good. `chooseUnit` compares what is missing before and after; a lost one is out on both sides, so it could be picked where the design has no stage "Lost" that stops bookings. Now `chooseUnit` refuses it (`booking.resourceBlocked`) under the lock of thing and kind, before the claim goes down, and the page's figure for that machine is 0. Only members of a kind with a pick are touched: every other unit keeps its rule. `batch-277-kind-bare` has the figures: 3 free; one lost, 2 free, the good one 1 and the lost one 0; two picks, 0 free; taken back, 1 free.
3. **The plain list of a paper (e98a1d43f):** `value` instead of `value === true` on a value that is a boolean there. No difference in what it answers.
4. The new text of every function of 0352 stands in the schema picture, and the 78 controls on 0352 and `linked-names.ts` each find their text once. `batch-277-kind-places` is two tests now and still asks the same: the words on the list, the refused transfer, the short hire named with 1 missing.

## Still missing (none is in the tree at this commit)
- **B1's test and its control** (company separation): two companies with stock and one shared kind. North asks for 1: South's list says nothing and its Take of 1 goes through. South asks for 3: the words stand and Take is refused, with `asked` 3 and not 4. The control leaves out `x.company=k.company`. This one belongs in before the merge.
- 3 asked for and confirmed first, then one lost: that hire is named with 1 missing; taken back, nobody.
- A kind whose lot is past its day.
- The starter with every step taken and the seven new choices beside it.
- Of the save review: three tests (a quantity that starts from a record, with a price: 12 at 9.00 is 108.00; another customer where the check refuses one of three lines; a required price that is no longer found), two controls (the followed customer; the order of the rules), and the measured time of 30 lines and of one refused change.
- The record's "general rule" still answers for three of seven pieces.

## Filed
- Hold by name of a lost member: the page offers 0, but the engine itself still takes a Hold sent past the page, as for every unit since LOST-UNIT-1B (its record says so). It is marked lost, nobody is sent to fetch it, and it takes nothing from the count of the kind.

---

# First read, at 2dea49ac303028580554ee4fbea7e796c2b86399: REVISE

Read: the join of the seven pieces on batch 276 (d136d0b50), with git only; nothing was run here. From 4cdb4793b to this commit only tests, lists, records, the schema picture and one sentence of the short list changed. The joined save of PRICE-LIST-ANY-1 with LINK-START-1 has its own reader (BATCH-277-SAVE.md) and is left out. One point blocks: one condition in one function that the join itself wrote. Everything else holds.

## Blocking

**B1. The pick list tells one company that another company asked for a kind they share, and warns for nothing.** `db/migrations/0352_kind_count.sql` 1620 to 1631, `booking_stock_shown`. The join added this part (it is not in KIND-COUNT-1's 0345), so no review has read it.
- `kept` is cut to the reader's companies; `kinds` is not: it asks whether ANY booking by kind stands (`booking_class_demand`, whose `company` column is not looked at).
- **Reachable from the forms:** "Shared across companies" is the first choice for a new record type, so the kinds are easily shared while the machines, being stock, belong to one company. `addMember` allows that on purpose (0352:1023 to 1026).
- **Scenario.** South has P-1 to P-3 (3 pieces at its depot, a sale of 1 on today's list), North has P-4. All four belong to the shared kind "Small". South asks for nothing by kind. North confirms 1 of Small. South's pick list now reads "Small pump, some are asked for by kind, so Take may be refused": 1 needed, 3 there. North cancels: the words go away.
- **Two things are wrong.** South learns that another company has a booking open, which KIND-COUNT-1 forbids by its own control (`kc1-other-company-read`: not even the number). And it is untrue: `booking_kind_suits` (0352:290) never gives South's machines to North, so South's Take goes through.
- **Cure:** in `kinds`, keep the company of the place with the class (`kept` also selects `u.legal_entity_id`), and count only requests of that company: `... AND x.company=kept.company`. Then the flag is per item, place and company. New schema picture; nothing else moves.
- **Test:** `kind-count-shared` or `batch-277-kind-places` with two companies, a shared kind and stock: North asks 1, South's list has no such words and Take of 1 succeeds; South asks 3 itself, the words stand and Take is refused.

## Checked, and good

1. **Migrations 0348 to 0352.** Every restated function starts from its last text on the joined line; `staff_member_closed_part` goes 0347, 0348, 0349, 0350, 0352 and only grows; `staff_part_waits` 0347 to 0352 adds `byKind`. The joined texts are the pieces' own but for closed rows, comments and the lines the join announces (lost things, the lock, the flag of B1). All 167 function texts from 0335 on stand in the schema picture. Grants, PUBLIC and search_path are in order. Readers: operation 256, 258, 259, 260; page 257; each once.
2. **Bill at another price.** `batch-277-supplier-price` asserts the asked figures: ordered at 12.00, 4 of 10 gone, billed 13.00: stock 72.00 to 78.00, the job 48.00 to 52.00, clearing 120.00, payable 130.00; void brings all back; 11.50 of the other supplier untouched; an order whose bill is compared keeps its price required. The cost right of COST-HOME-1 is asked (`stock_cost_readable`); a credit of the bill's own lines (CREDIT-LINE-ACCOUNT-1) is refused by its own name; ORDERED-PARTS-1 goes by quantity, so 13.00 leaves nothing ordered twice; lots are not touched.
3. **Kinds.** Lost: 3, then 2, then 3 again, as stock and without stock, the lost one never chosen. Other yard: transfer refused under "stop", the short hire named after Kept at changed. Exchange under "stop" and "warn". List: "2 of Small, not chosen yet", then one by name and one waiting, then two by name, nothing twice. A loss written off at the depot is not refused by its own kind: the lost one is out both before and after.
4. **Locks.** `lock_record_allocations` takes a thing with its kinds in one ordered statement; a list and the undo of a loss use it before any row; at commit kinds wait 0.7 s, then "try again". The race test runs a report and its undo beside a hand-over and a return of another machine and asks for no deadlock.
5. **Rights.** Names withheld on a paper, with a link that was filled in: no name in the question, on the paper or in the "comes from" words. Exact price: not on the record, list, search, own save or refusal. Pick list: hidden unit without name, lost unit without name. In the real sign-in: billPrice, via, savedRecords and byKind closed in worker and database; starting values and stock costs closed whole; the starter's steps made of parts closed.
6. **A company that adds none of it.** New keys appear only where chosen; the pins of compiled releases are unchanged, only the assistant's lists grew; every kind function ends at once where no kind stands.
7. **Controls.** 652 files, no name gone or doubled, every text found exactly once at its place; 106 new ones, all of the pieces, each accepted with its own.

## Tests the join still owes
- B1's test, as above.
- KIND x LOST: 3 asked for and confirmed first, then one reported lost: the short list names that hire with 1 missing; taken back, nobody. Today the loss comes before the asking.
- KIND x LOT-EXPIRY-1: three machines of a lot past its day: what the count calls free is what a hand-over can take. (One piece of L-7 beside five of L-8 is tested: one free.)
- STARTER-2: one design with every step taken and the seven new choices beside it: opens, saves, goes back.

## Filed
- `stock.askedByKind` adds up the requests of all companies in its details (`asked`, 0352:1303). No page shows it; cut it to the company in the same edit as B1.
- A press on a record that others follow (`module-runtime-interpreter.ts` 2992 ff.) takes the customers of an undone loss early, but not its thing and kind (`units` is not used there). At worst PostgreSQL ends one of two presses and it is made again; use `units` there as in `#lockStepList`.
- The record's "general rule" section answers for three pieces only; PRICE-LIST-ANY-1, PICK-LIST-1, LINK-START-1 and KIND-COUNT-1 are missing. Its Status and Gates wait for the full run.
- The merge still waits for the green full run on the final commit.
