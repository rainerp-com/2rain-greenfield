Verdict: ACCEPT
a83fddc83a67d5cc7dd44c34cefcc8afd42788da

# SHOP-STOCK-1, round 4
Read: the difference 1d780c4cd..a83fddc83 (product code: 241bec645), with b75889182 again. a83fddc83 came while this was read; after 006ff02f2 it only adds the second test that `ss1-date-without-the-right` turns red, which is right. Read only: no test was run. The record still says "last controls and gates running", so those are not proven here. Nothing blocks.

## B4: done
- `packages/postgres-provider/src/lot-expiry-screens.ts`, `bringStockIn`: from the receiving capability only the receipt's post (`orderActionCatalog(...)?.inbound?.post`, else the legacy name); from the posting capability only the routes `document` and `post` of the existing list; an owner's own document only where its effect is `receive`. Purchase order close, reopen, cancel and amend, and count cancel, are out. Where the catalog cannot be read whole, the legacy name is asked, which only refuses more.
- My case: Sam may cancel purchase orders and post nothing. He sets expired lot X to 31 December: `stockLot.denied`, "You may not do this in this company", and `mayDate` is false. Who may post a receipt, a stock document or a count still may.
- The database's second lock is back without names (0304, `stock_lot_date_allowed`): confirmed by a person and carried out by a capability, as 0299 asks. An owner's receiving document has both (`lifecycle-receive.ts` 320), so nobody who should date a lot lost it.
- A refused "Take the pick list off" now answers in words, on both forms of the page.

## New faults looked for
None found. Who may read is unchanged, and so is every line of the posting, the yes, the quantities and the other company's view. A robot and an AI employee are still refused by `stock_part_person`. No refusal rests on a guess from a design's shape (RULE J): the operations come from the release's own marks and route lists.

## Tests and controls
- The new test goes the real way (`setDate` and the page as the buyer, who has every right but the three posts), and asks the database about a plain edit. An added line in `shop-stock-expiry` says that an expired lot stays empty when the good ones do not suffice.
- 30 controls, each original text stands exactly once, each named test exists. Two are new: `ss1-date-by-who-cancels-orders` and `ss1-date-by-an-edit`. `ss1-list-not-added` names another message now: the owner's page instead of the first 403, because the companies of a non-owner are chosen before it. It goes red for the same claim, so it is not weaker.
- Not controlled, only tested: count cancel. Not needed.

## For the join of batch 271 (read at cf3327f4a)
- **The join may take the tip.** It also clears the two reds the batch names itself: page markup in `daily-stock.ts`, and 0306 naming a module's post action.
- **Nothing of 86a7cbe02 becomes double.** The tip has no guard on the tables. Keep the three triggers `standing_never_a_person` in 0306, the control `b271-robot-behind-an-expired-yes` and the budget's pairs. The function refuses a robot that asks; the trigger refuses one whatever writes the row.
- The lane's 0304 is the batch's 0306: carry the change of `stock_lot_date_allowed` and `stock_lot_date_set` into 0306 and leave no `0304_shop_stock.sql` behind. ELEVEN controls name the file now; the new `ss1-date-by-an-edit` must say 0306 too.
- Conflicts by text: the packet record, the controls' list, and `CLASSIFIED` (2160 at the batch, one more is expected; regenerate it). Regenerate the database picture.
- The batch's record: head and count of controls (30), and its two notes "not joined" and "red until newer heads" fall away.
- Run after the join: `shop-stock-ship`, `-expiry`, `-pick`, `standing-authority`, `learn-tour`, the architecture suite.

---

(Round 3 was about 1d780c4cd4770817e9ee191972126c8d988bca59 and said REVISE.)

# SHOP-STOCK-1, round 3
Read: the difference 82af8f99a..1d780c4cd (product code: b75889182). Read only: no test was run. One small point blocks: who may type an expiry date became wider than the design says.

## What was changed, and why
- The pages' HTML moved from `daily-stock.ts` to `surface-composition.ts`. Words, forms and escaping are the same.
- `platform.stock_lot_date_allowed` named two operations of the first-party app (`goods_receipt_post`, `inventory_transaction_post`). The name law (`test/architecture/first-party-names.policy.json`) forbids that in `db/migrations`. The commit says so only in its title. Now `bringStockIn` in `lot-expiry-screens.ts` names the operations and the database asks the person's right to each.
- **This is only about who may give a lot its date or take it off.** It is not a check on bringing stock in. No door that brings stock in asked for a date before, and none does now; a lot without a date is simply a lot without a date. The lot number itself is still demanded by the posting, which did not change. The yes to an expired lot (`stock_expired_allow`, `stock_expired_take`) did not change either.

## Blocking

**B4. People who cannot bring stock in may now change an expiry date.** `packages/postgres-provider/src/lot-expiry-screens.ts`, `POSTS_STOCK` and `bringStockIn`: every operation of the two capabilities that a person confirms counts as "brings stock in". The receiving capability also holds `purchase_order_close`, `_reopen`, `_cancel`, `_line_amend` and `_line_apply_amendment`; the posting capability also holds `stock_count_cancel`. None of them moves any stock, and each has a permission of its own.
- Example: Sam in the office may cancel purchase orders and may not post a receipt, an adjustment or a count. Lot X, 5 on hand, expired on 31 January. At 82af8f99a the database refused Sam (`stockLot.denied`). Now Sam sets X to 31 December, or empties the day, and all 5 leave with no yes and no reason. The date's history has Sam's name, but the question was never asked.
- The design says "a person who may post stock documents there", and the page says "a person who may bring stock in here".
- Smallest repair, without naming a module: for the receiving capability take only the post of the order actions, `orderActionCatalog(catalog)?.inbound?.post`, else the legacy one (`receiving-capability-executor.ts` does this in `inboundActions`); for the posting capability take only the `document` and `post` routes of `packages/canonical-model/src/inventory-legacy-routes.json`. Keep `documentPosting.effect === 'receive'` as it is.
- Test: a person whose only right is to cancel a purchase order (and to read it) is refused through `setDate`, and `mayDate` is false. The present test passes a person with no right at all and writes the operation names by hand, so it cannot see this. One control: the mutant takes every operation of the capability.

## The database's check
- **What it refused before and lets through now:** any operation other than the two names and an owner's own receiving document. The function now accepts every active operation of the live release, also one that only edits a record. If the caller named "update a customer", whoever may update a customer could set a date.
- **Can a caller do that today?** No. The names come only from `bringStockIn` on the server. The form sends act, lot and day; there is no assistant tool, API, step or import that reaches `setDate`. A name that does not exist, or an empty list, is refused. So this is a lost second lock and not an open door, once B4 is repaired.
- **Bring it back in a form without names (please, same round):** ask of the operation what 0299 `stock_difference_permitted` asks: `op->>'confirmation'='humanRequired' AND op#>>'{effect,capability,targetId}' IS NOT NULL`. The second half stood there before and was dropped without need. With it no plain edit of a record can serve. Say in the comment that the server chooses the operations.

## Better than before
- The post of a stock count now counts. That is right: a count can bring stock in. It also covers MOVE-IN-1, whose opening stock is posted as a count. Its lots have no date until somebody types one.
- A receipt whose operation has another name (a configured order) now counts too; the old check missed it.

## Smaller
- `pickPage`: a refused "Take the pick list off" now answers 422, and `renderPickList` shows no words in that case. Add `stockAlert(problem)` there.

## Controls
28, each original text stands exactly once at this commit. `ss1-date-without-the-right` follows the new line.

---

(Round 2 was about 82af8f99a5e1d32f309ada02c1a114ca1c5b0ac2 and said ACCEPT.)

# SHOP-STOCK-1, round 2
Read: the difference c7be318ee..82af8f99a. Read only: no test was run, and the record still says "controls and gates running". This judges the code; the gates must still be green. Nothing blocks.

## The three blocking points are repaired
- **B1, one lot over all lines.** `SharedLots` (`apps/web/src/stock-numbers.ts`) keeps one remaining quantity for each item, place and lot, on Take and on a shipment. X 5 and Y 8 for lines of 4 and 3 are filled in as X 4, then X 1 and Y 2. X 4 and X 3 by hand is refused before anything is confirmed. The assistant and the API meet the same sum in `line-stock-draft.ts`, so no slip for 7 of 5 is left standing Ready.
- **B2, the day it leaves.** The posting asks with `recordedPeriod`, today's business day in the company's time zone, for a slip and for a shipment. The yes is judged on the same day. Prepared on 31 January and confirmed on 3 February now asks. The design's sentence was corrected.
- **B3, never "nothing" where it does not know.** (a) "Nothing is short" needs every line known and nothing unread. (b) "Nothing is to be taken" is not said when something was unread, and the records are named. (c) Who may not see movements reads "Not known" for a dated item and is told why; an item without dates keeps its figures. (d) Only a refusal of rights leaves a record out; any other failure is an error of the page. (e) 2 BOX reads "Change the line to EA first" and takes nothing from the next line.

## Did a repair refuse something that worked?
No case found.
- The new sum runs for every company, also without dates. What is "free" at a place already has every hold taken off. "Ship" is offered only for lines with nothing reserved and makes a new hold for each, and steps cannot hold numbered items. So more than is free over the lines was always refused by the posting; it is now said earlier. The key holds item and place, so two places never share.
- `sayLateStock` throws only where `enforceBackdate` right below it throws, with the same code and message. In time, it reads nothing.
- RULE J: the refusals rest on a date somebody typed for an item the owner chose, and on quantities. Nothing is guessed from a design's shape. Without the part nothing is asked.

## Smaller points of round 1
All eight are done: closed days are not named; a slip has its own way out; tests and controls for the AI employee, the day and the changed date; the menu and the first company; "Only held until"; the unit of "How many"; `is_not_a_person`; the 60 records counted after the reader's rights.

## Controls
28 (16 and 12 new). Each original text stands exactly once in its file at this commit. The tests carry the amounts 4 / 1 / 2, 7 of 5, and 2 BOX. The pinned count 2122 to 2132 is the ten that name 0304.

## Worth knowing, not blocking
1. A shipment typed in late for goods that left while the lot was still good now needs a yes too. That was the choice offered in round 1 and the record says it.
2. The assistant's Take compares the lines with what is on hand, not with what is free. Example: 5 of X, 2 of them held for an order, lines of 3 and 2: the slip is made and its confirmation refused. It was so before this lane, and the page says it earlier.
3. A slip that is too old, while the books are also closed for today, reads "prepare it again today", and that is then refused as closed. Rare; the second refusal says why.

## For the join
As in round 1. Ten controls (not seven) now name the file 0304, and `CLASSIFIED` has to be regenerated.

---

(Round 1 was about c7be318eeaba23cd6d932920495a279d85d84073 and said REVISE.)

# SHOP-STOCK-1, full review, round 1
Base 50bda0f31. Read only: no test was run. The record still says "controls and gates running"; this judges the code, not the gates.
The frame is right: closed by name, append-only tables, the yes asked inside the posting under the item locks. Three things block.

## Blocking

**B1. The lots filled in are given to every line again, so the standard press is refused.**
`apps/web/src/take-quantities.ts` 231-235 and `startingLots` in `apps/web/src/surface-composition.ts` 8018-8037: each line calls `firstLots` on the whole free quantity of the place. Nothing remembers what the line before was given. (The pick list does, with `lot.left`.)
- Example, Take: X 5 to 31 January, Y 8 to 31 March. One job, line 1 needs 4 and line 2 needs 3, same item and place. Filled in: line 1 X 4, line 2 X 3. That is 7 of a lot of 5. `takeQuantityProblems` and `line-stock-draft.ts` 688-705 look at each line alone (4 and 3 are both at most 5), so the slip is made and stands Ready. Its confirmation is then refused with INVENTORY_STOCK_NEGATIVE, because the kernel counts each lot. The slip has to be discarded.
- Example, shipment: the same two rows run one by one. The second is refused after the first steps were done, and "Retry same request" sends the same lots again.
- Before this lane the boxes were empty, so a person chose. Now the page's own offer fails.
- Repair: share out one remaining quantity for each item, place and lot over the lines, in both places: X 4; X 1 and Y 2. Test two lines of one item on Take and on a shipment, with a control.

**B2. An expired lot leaves without a yes on a slip prepared earlier.**
`inventory-posting-service.ts` 2797-2807 asks with `businessPeriod`, the day of `effectiveAt`. For a slip that is the moment it was PREPARED (`line-stock-draft.ts` 720-733 writes `input.now` into `takenAtFieldId`; the page itself calls that column "Prepared"), not the moment the goods are taken.
- Example: X is good to 31 January. The slip is prepared on 31 January and confirmed on 3 February. The question is asked for 31 January, X is not expired on that day, and 5 of X leave with no yes, no reason and no name. This works up to the late limit of 7 days. Any document whose day is typed earlier has the same way round.
- The yes itself (`stock_expired_allow`) is judged on today's business day, so the two do not agree.
- Repair: ask with `recordedPeriod` (today's business day, in the tenant's zone, already worked out above). Goods that really left before the date and are typed in later then need a yes with that reason, which is cheap and kept. If the lane wants to keep the earlier day for a typed shipment, it must still be today for a slip. Correct the design's sentence "on the business day of the taking". Test: prepared before the date is over, confirmed after it, with a control.

**B3. The pick list says "nothing" where it does not know.** `apps/web/src/daily-stock.ts` 456-487 (`quiet`, `said`) and `pick-list-read.ts`. The design says a refused read is never 0.
- (a) "Nothing is short." is printed as soon as no row has a known shortage. Example: a line of 2 BOX of an item counted in EA, none on hand. The row says "Not known", the head of the printed list says "Nothing is short." The same for a line without a place. Say how many lines are not known, and "Nothing is short" only when every line is known.
- (b) "Nothing is to be taken." is printed when the lines (`unread: lines`) or the bookings were refused, followed by "Lines could not be read". "2 of them have nothing to take" has the same fault. Do not say either when something was unread.
- (c) Lots withheld count as not expired. In the loop over `wanted`, `onHand === 'withheld'` leaves `free` as it is. Example: 5 of X, all expired, a job needs 4. A person who may read reservations and balances but not movements reads Here 4, Short 0. A colleague with the right reads Here 0, Short 4. Where the company dates that item, show "Not known".
- (d) `get(...).catch(() => null)` in `list`: every failure, also a lost connection, drops the record without a word, so Job 2 is missing from the printed list and the head says "1 record". Leave out only what policy refuses (`SemanticQueryPolicyDeniedError`) or what is not found; anything else is an error or a name under "could not be read".
- (e) "Which first" for a line in another unit counts line units against base units: 2 BOX of 12 reads "2 of X" (it is 24), and takes 2 of X away from the next line. The comment there ("another one is converted by Take") is wrong: Take refuses such a line (`line-stock-draft.ts` 680). Leave the column empty and say why: "Change the line to EA first".
- Tests for (a) to (c) and (e), with a control for (a) and (c).

## Smaller, please do in the same round
1. **The late sentence can promise a day that is refused.** `lateStockSentence` knows only the 7 days. Example: today 5 January, books closed through 31 December, typed 27 December: it says "The last day possible today is 29 December", and that day is refused as closed. The day itself is right to the day and in the tenant's zone. Add "if the books are still open for that day", or take the later of the two days.
2. **The way out does not fit a slip.** A slip prepared ten days ago and confirmed today reads "Date it ... or later", but nobody types that day. For a slip: discard it and take again.
3. **Rights without a test or a control:** an AI employee cannot give a yes; a yes is over after a day; a yes for the old date does not serve after the date was changed. The SQL is right in all three; the brief asks for a control for each claim about rights.
4. **The menu leads to a refusal.** `shellDocument` names "Pick list" to everybody once it is open here. Who is not the owner gets a 403 where the company did not add it. Without `company` the first company is taken: in a tenant where A has no list and B has one, a worker of both never reaches B's list from the menu, because `absent` comes before the choice of company. Show the link only where a company of the reader added it (or to the owner), and choose that company. The item page's link "Expiry dates of its lots" likewise.
5. A booking in state `hold` (not confirmed, may lapse) is listed like a confirmed one. Say "held until ..." or leave it out.
6. "How many" in the form of the yes has no unit. A yes for 2 (boxes) does not serve 24 (pieces). Name the item's own unit.
7. `stock_part_person` asks only `is_ai_employee`. Since 0245 the one answer is `north_star_internal.is_not_a_person` (robots and automations too). No door was found; use the one answer.
8. The 60 records are cut before the reader's rights are asked, so "more than N" can count records the reader may not open.

## Looked at and found right
- **Doors.** Shipment and every slip (`issue`: page, assistant, API, step of another press, list of steps) pass the one check. Moves, counts, scrap, returns to the supplier and unit transfers are not takings and the record says so. Finished goods and goods bought for a job use up stock through a slip only. Numbered items cannot be merged, so a date is not lost that way.
- **The yes.** Own person, lot, date, at least the quantity summed over all lines, 24 hours, once (primary key, item locks). A refused posting gives it back. A lot is compared in its canonical form.
- **Pick list figures** otherwise: a line's hold is always at its own place; steps cannot hold numbered items and a sales hold names its lot, so held, free and expired do not overlap; booked units are taken off once; the limit for each slip is kept; free goods are given out once.
- **Who sees it.** Fields used by "lines take stock" cannot be hidden from a role, and own-records roles are refused beside stock (READ-SCOPE-1), so reading the lines beside the gateway shows nothing more than the page, given the list rights asked first. Yes and dates are shown only after the right to read movements.
- **SQL.** 0304 restates no function; everything is new, with grants to the two runtime roles only. Lots without a date keep their order after the dated ones, and nothing is filled in for them. Another company that shares the item reads none of the dates.
- **Closed.** Real sign-in and demo: nothing until `staff open-kinds`, then nothing until the owner adds it. No pins moved.
- **Controls.** 16, each original text stands exactly once in its file.

## For the join
- 0304 is also used by SALES-TAX-T4A, T7A and T8, PAPERS-LINKED-1, MOVE-IN-1, HIRE-FAULTS-2, BOOKS-MONTH-1, MADE-PLAN-1 (and 0305), SECTIONS-ONE-BILL-1, MONEY-ASKS-1 and LOOSE-ENDS-271. Renumbering must also reach the seven controls that name the file.
- `inventory-posting-service.ts`: MOVE-IN-1 changes the very line of `enforceBackdate` below the new check, and WAITING-STOCK-1 the locks above it. Keep the yes after `enforceTrackedUnits`. Lots brought in by MOVE-IN-1 have no date until somebody types one.
- `STAFF_PARTS_OPENABLE`: SALES-TAX-T7A, MOVE-IN-1, BUDGET-CHARTS-1, BOOKS-MONTH-1, MADE-PLAN-1. `refusal-sentences.ts`: HIRE-FAULTS-2, MONEY-ASKS-1.
- WAITING-STOCK-1 holds goods for waiting lines: run `shop-stock-pick` again after the join, for its held and free figures.
