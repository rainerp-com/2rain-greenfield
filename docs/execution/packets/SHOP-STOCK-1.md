# SHOP-STOCK-1 — Daily stock: a pick list, stock typed in late, and an expiry date on a lot

Status: BUILT (code accepted; the record finished by the joining lane of BATCH-271; full CI rides the orchestrator batch)
CI tier: pending full
Branch `packet/SHOP-STOCK-1` from `packet/BATCH-270` at `50bda0f31`. Critical: stock, the posting kernel, one migration (`0306_shop_stock.sql`, the join renumbers). No permission, role, ledger role, account, tax rule, change kind or reader rung. No STOP. No pin of customer B moved. Fits any trade that keeps stock: repair, food, building supplies, hire.

## What a person sees
- **Stock typed in late.** Same limit (7 days), same code. The page and the assistant say the day typed, the last day possible and the way out: that day with the real day in the note, or a stock count. A day whose books are closed is never named. A slip prepared too long ago is told to be discarded and prepared again.
- **Expiry on a lot.** Item page, "Expiry dates of its lots": the owner turns it on for one item of one company, and off again (the dates stay). Whoever may post a receipt, a stock document or a count there gives each lot its day; every change keeps the name. The same page lists what ends within a number of days, expired first.
- **Offered first.** Take and a shipment start filled in from the usable dated lots, first to end first, each lot shared once over all lines. Lots without a date come next, empty, expired ones last. An item that is not switched on is offered as before.
- **An expired lot** is refused at the confirmation, on the day it really leaves, until the same person says yes for that lot, date and quantity with a reason. One yes serves one posting within a day and stays with name, reason and what it took. No AI employee can say it. Counts, scrap, moves and returns to the supplier ask nothing.
- **Pick list.** Menu, "Pick list", once the owner added it to the company: a record type, its day field and a day, or ticked records. By place: how many of what, for which record, what is here, what is short, which lots first; booked units not yet out. A page to print. It writes nothing; the records' own buttons take.

| Need 7 | X, 5, to 31 Jan | Y, 8, to 31 Mar | | 6 free at one shelf | needs | here | short |
|---|---|---|---|---|---|---|---|
| filled in | 5 | 2 | | Job 1 | 4 | 4 | 0 |
| two lines, 4 and 3 | 4, then 1 | 2 | | Job 2 | 5 | 2 | 3 |

## Who may, and what is closed
- Closed in the real sign-in and in the demo until `staff open-kinds lotExpiry` and `pickList` with the owner's ruling (0277). Then each company still has neither until its owner seat adds it. Another company that shares the item reads no date, and a company without the list has no link and no page.
- The list shows figures by the reader's own rights. What may not be read, or could not be, is named with its record and never shown as "nothing". Expired stock is not counted as here.
- Undo: dates and switches change back. The yes and the history are kept; the four tables take no update or delete.

## Where
`0306_shop_stock.sql`; `stock-lot-expiry.ts` (asked by the posting after `enforceTrackedUnits`), `lot-expiry-screens.ts`, `pick-list-read.ts`, `sayLateStock` in the kernel, `lateStockSentence` in the runtime; `SharedLots` in `apps/web/src/stock-numbers.ts`; `daily-stock.ts` decides the pages, `surface-composition.ts` draws them.

## Review
- Round 1, REVISE: one lot was filled in for every line; a slip was asked about on the day it was prepared; the list said "nothing" where it did not know. All three and the eight smaller points repaired. Round 2, ACCEPT at `82af8f99a`.
- **Product change after the ACCEPT:** two architecture guards were red (page markup in its own file; two action names in the migration). The repair let whoever cancels orders date a lot (B4, round 3). Repaired in `241bec645`: only the posts that can bring stock in, and the database asks again that the operation is confirmed by a person and carried out by a capability.

## Controls
30 (`test/evidence/SHOP-STOCK-1.expected-red.json`): on the joined batch, on GitHub. This lane ended before it had written down which were red here.

## Gates (run by the joining lane on trees of BATCH-271, sandbox PostgreSQL 16, Node 22.22.2, Chromium)
`shop-stock-ship` 9, `shop-stock-expiry` 9 (it ran out of time once beside other runs and was green alone), `shop-stock-pick` 13, `owner-clicks-shop-stock` 5, `standing-authority` 15 (its three tables with a person had no guard against a robot; the join added it to the migration). None red.

## Not verified
The full run on GitHub and the controls; the real sign-in; a phone. What this lane itself ran on its own tree is not known to the joining lane.

## Limits and follow-ups
- A date is typed after the goods came in, not while receiving. No dates on serial numbers. No pick list for the built-in sales order.
- Goods that left while the lot was good and are typed in later need the yes too.
- A line in another unit than its item is "Not known": Take refuses it as well, and the list says to change the line.
- The assistant's Take compares with what is on hand, not with what is free of holds, as before this packet; the page says it earlier.

## For the join
- 0304 is taken by other lanes too; controls name the file. Keep the yes after `enforceTrackedUnits`. Run `shop-stock-pick` again after WAITING-STOCK-1.
- `db/schema.snapshot.json` was already stale at the base, so its difference here holds more than this packet's objects.

## Test it yourself
1. As the installer: `staff open-kinds --ruling "my yes, today" lotExpiry pickList`.
2. Open an item followed by lot, "Expiry dates of its lots", turn it on, give two lots a day.
3. Press Take on a record that needs more than the first lot holds: both boxes are filled in.
4. Set the first lot's day to yesterday and take it: refused. Give your yes with a reason, confirm again.
5. Menu, "Pick list", add it, choose a day, "Page to print".
