# LOT-EXPIRY-1 — The day a lot is good to: asked when it arrives, the company's own rule, and what runs out soon

Status: BUILDING
CI tier: pending full
Branch `packet/LOT-EXPIRY-1` from `packet/BATCH-274` at `610cd3762`. Critical: stock, one migration (`0327_lot_expiry_arrival.sql`). No new role, permission, ledger role, account, tax rule, change kind or reader rung. No question for the owner.

## What exists and is reused (SHOP-STOCK-1, migration 0306; the brief's "LOT-SERIAL-2 left it out" was cured in part by it)
- The switch for one item of one company, off by default, set by the owner. The day of each lot and its history. Every form that offers lots (Take, shipment, Reserve, transfer, counter sale) shows the day, the oldest first, those without a day next, those past it last. The yes with a reason, one for one posting. A list of what ends within a number of days.
- All of it is closed in the real sign-in and in the demo behind the word `lotExpiry` (0277); everything new here stands behind the same word, then behind the company's own switch.

## What is missing and is built
1. **Asked at arrival.** The page where a person confirms something that brings stock in asks, beside each lot of such an item, for its day; it may stay empty. One mechanism for a goods receipt (rows typed in the Task), and for documents with stored lines: a stock count (the opening count too), an adjustment, an owner's own receipt, "Put into stock" of a finished product. A lot that has a day shows it and is not asked. The day is stored BEFORE the goods are posted: a typed day is never lost, and a lot that has another day by then stops the posting in words.
2. **From a file.** On the list: rows "item, lot, day" pasted from a spreadsheet, for lots on hand. All rows or none; each wrong row is named.
3. **The company's choice** for a lot past its day: ask for a yes with a reason (default), or refuse. Refused means no yes counts, also none given earlier.
4. **"Runs out soon"**: the company sets the number of days (30 until it does); by place, with quantity and, only for who may see costs, value (quantity times the item's average cost, from the item's own value query). It says how many lots on hand have no day.
5. **A day typed wrong** is corrected with a reason; without one nothing changes. The old day, who and why stay in the history.
6. **On paper.** A paper made from an owner's template prints the day beside the lot, wherever a lot of such an item is printed.

## Doors and functions that change
- Migration 0327: table `platform.stock_lot_rules` (append-only: refuse or ask, days); `stock_lot_dates.reason`; new `stock_lot_rule_set`, `stock_lot_rule`; stated again from 0306: `stock_lot_date_set` (a reason, and one lock for each lot), `stock_lot_date_changes` (the reason), `stock_expired_allow` and `stock_expired_take` (the refusal).
- `lot-expiry-screens.ts`, `stock-lot-expiry.ts`; new `lot-arrivals.ts` (which lots a document brings in); `daily-stock.ts`; the Task in `surface-composition.ts`; `document-template-sources.ts`.
- Locks: the lock on a lot's day is taken alone, in its own transaction, and nothing after it; the posting takes none. ADR-0094 point 9 is not touched.

## Unchanged
Sums of stock and books. A company, or an item, without the switch reads, prints and posts exactly what it did. Counts, scrap, moves and returns to the supplier ask for no yes. Two trades: sealants and oils in repair, paint and resin in making.
