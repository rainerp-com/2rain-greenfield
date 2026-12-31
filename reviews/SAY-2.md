Verdict: REVISE
Commit read: 171184937456ced61d12ab314c9adf27e1ed16f0 (`packet/SAY-2`, against b4d65b8848, without what its merge of `packet/SETUP-CHECK-1` brought)

- **For the owner.** Most of it is true: holding, waiting, writing a slip, the credit and the orders from a list are told as the program does them.
- But refusals are left out in three places, and the bar was two. Goods that are held for somebody else are one: six lie on the shelf, five are held for a repair, and three sold over the counter are refused. The check says only that the goods have to lie there.
- **Example.** A role at the bench may confirm slips, but may not see what goods cost. The check names it among those who can. The program refuses it every time.
- Nothing I found moves stock or books money wrongly, and no advice of the check does.
- The cure is small: three statements; for two of them SAY-1-CURE has the tool already.

## 1. The habits of the elder brothers

- **B1, blocking, RAN (W1). Who reads what the act reads.** Where `costing` is `actual`, whoever confirms a slip or its return has to be able to read stock movements and arrivals with their cost, or hold the tick "without seeing the cost" (inventory-posting-service.ts:4083, `withTick`). `sees` of `issueOf` and `putOf` (config-blocks-lines.ts) names neither. Both acts: Bench got `{"missing":"stockCost"}`, the owner went. Cure: `costsOf` of `packet/SAY-1` (8f765e95f, config-blocks-goods.ts:92), with the tick, which counts for these two. READ: `statedTakeBack` lacks it too, and no tick helps there.
- **B2, blocking, RAN (W2). A limit beside a check of the company's own.** The company holds what is asked to nothing or below; "Take from stock" is then refused on every record. The act has no finding and stands among those that can be done. Cure: `keptTo` of `packet/SAY-1` on every limit that names a box, first the quantity of a line.
- **Quiet, READ.** All entries hold; none hides a refusal. **Switched off or put away since, RAN.** A ware or a place cannot be put away while a slip names it. Accounts: S1.

## 2. Four acts, from the press to the database (`EXPECT.md`, pushed before I opened the record)

- **B3, blocking, RAN (R1). A slip is confirmed** and what it takes is held for another record: `FULFILLMENT_RESERVATION_SHORTAGE` (inventory-posting-service.ts:7335). Only "has to lie there" is stated. Silent beside it, READ: booked by a visit (`INVENTORY_STOCK_BOOKED`), a place or lot that is held (`INVENTORY_STOCK_HELD`), a lot past its day (`INVENTORY_LOT_EXPIRED`). Cure: a sentence for each, as "Open" has for the hold.
- **S1, RAN (R2). The same act, in the books,** where an earlier slip of that ware still waits because an account was switched off: refused, though its arrival is booked and the books are open. Stated is only that "the arrival" may not wait, with the cure "reopen the books". Say: nothing of that ware may wait; and: make the account active.
- **Goods are put back:** nothing but B1. **Orders from a list:** nothing left out; a check of the company that the list cannot meet is told as a fault (RAN, the check alone). **The record is edited while it holds:** I had expected a gap (another place). There is none: Customize refuses a place that may change later (RAN).
- All of these are silent by name too. The slips read "not known" today for another reason (they begin in "Ready"). Once that can be said, B1 and B3 would read "nothing found".

## 3. Settings (RAN, the check on R1 with each option written in)

- "Not known" by its own name: the most on a slip, sets, a later ware, planned cost, whose cost (on the line and on the slip), lines that follow, the four of an approval, delivered by the supplier, kept releases, and a key nobody knows. Silent: `waits` and `beforeApproval`, rightly, for they refuse nothing (READ).

## 4. Four designs (`designs.ts`, `check.mts`, `press.proof.ts`)

| Design | The check | Pressed |
| --- | --- | --- |
| R1 repairs hold parts, sales take from the same shelf | not known: a slip begins in "Ready"; no fault | repairs went, out and back; the sale refused (B3) |
| R2 builds at cost, stock in the books | the same; no fault once each act is switched on | out, a part back, all went; then S1 |
| W1 as R2 outside the books, Bench may not see costs | **Bench can** | Bench refused, twice (B1) |
| W2 what leaves is typed with a minus | **"Take from stock" can be done** | refused, always (B2) |

After the push I changed two: W2 says "nothing or below" (the compiler refused "below"), and Bench may confirm returns too. No ways of the check were pressed: it gives none for a type that is "not known".

## 5. The changed test of SAY-1

- **S2, RAN. A false alarm** for a caller who does not say whether the stock is in the books: "not switched on" is told as a fault, also to a company that keeps it outside. It goes once they say so; hence no blocking point. `insideOf` is the right place. In a copy I made what only one answer of an untold setting needs "not known", **with its page**: the alarm went, the faults for "yes" and "no" stayed, and of 122 tests (papers, taken, check, walk) only the changed one turned red. Without the page a test of SAY-1 turns red too.

## 6. Its five faults of today, on `origin/packet/BATCH-304` (cdc865f74): all still so (READ)

1. **Wrong advice:** 0407_bill_first.sql:900, words at inventory-posting-service.ts:14407. It comes with open books too (S1, RAN on this commit). Cure: for goods that leave, a sentence of its own: something of this ware still waits for the books; release it first.
2. **Before the books:** `ledger.beforeBooksStart` (0450_currency_month_end.sql:253) is not in the table, so :14565 answers. Cure: that word beside `stockAccounting.beforeBooks` (:14399), with its sentence.
3. **No calendar:** open-item-detail.ts:32 by docgen-credit.ts:447; 0073_business_calendar.sql:202. Cure: one sentence that names the calendar, at both.
4. **A code in a sentence:** line-stock-draft.ts:1320; inventory-posting-error.ts:117 puts it there. Cure: take off `code: ` before `refuse`.
5. **A slip by hand:** customization/src/apply/line-stock.ts:1513 keeps the create on purpose, for the check of a release. It moves nothing. Smallest cure: the check leaves these acts out of what people can do.

**NOT CHECKED:** other currencies, several people at once, numbers and lots, a credit with tax, the packet's counts, gates, proofs and 300 worlds. RAN means at the gateway on PostgreSQL 16 in this sandbox, or the check itself where I say so.
