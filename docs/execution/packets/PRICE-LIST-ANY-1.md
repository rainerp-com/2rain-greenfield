# PRICE-LIST-ANY-1: price lists on lines that are there, a price per item and supplier, an amount that works itself out

Status: BUILDING
CI tier: pending full
Branch `packet/PRICE-LIST-ANY-1` from `packet/BATCH-276` 8ad8ed8eb (PRICES-HOME-1 4fa16250d is in it). Critical: money is read and written on lines; nothing posts. No migration, role, ledger role, account, tax rule or new kind of change; no question for the owner so far. All names and amounts are invented.

## What exists and is reused
- The finder `readResolvedValue`: priority of the list, then quantity break, then newest start; customers of a list, dates, currency, the item's own price, "sell at list prices only", two equal rows refused.
- LOOKUP-KEEP-1's rule "What a field starts as" (`declareStartingValue`): empty is filled, typed stays, emptied asks again, two evidence fields only the server writes, withheld with what it was made from, not on an invoice, not in an approved change. Closed in the real sign-in with its kind, so no new row in `staff_member_closed_part`.
- The buying list, "worked out" fields (`addDerivedValue`), and the storage step that lets a required field be empty.

## What is new
1. **A third source of that rule: prices.** `resolvedValues[].prices` on a `start` rule names the item link, the quantity, whose customer decides (a link of the record or of the record its lines belong to), the day (a date there, or today in the company's calendar) and the currency. No second engine: the ranked part of `readResolvedValue` becomes one function that both callers use.
2. **Asked again** when the quantity, the item or the customer changes and nobody typed over the price; a later change of the list or of the order's date changes no saved line. The note names the list, the quantity it starts from and the day.
3. **Another currency:** left empty, and the note says so. A line in another unit than the item's own as well. A price field that must be filled becomes optional in the same change, or this could not be said.
4. **Supplier prices** are a record type of the company, made by the same change where it is missing: item, supplier, currency, price, from how many, from and to dates, the supplier's own item number, days to deliver. The same finder reads it.
   *Why not the price lists themselves:* (a) whoever reads selling prices would read what the goods cost; (b) a business that is both customer and supplier would be sold to at its own purchase list; (c) a list has no place for the supplier's number and days, and adding them changes every company's release.
5. **With no supplier price, the last price paid:** the newest line for that item, supplier, currency and unit on an order that was really placed (`stagesOf` of the buying list), only where the lines count as on order. The note says which of the two it is. The buying list proposes by the same function, for the quantity on the page.
6. **An amount that must be typed can be worked out:** `addDerivedValue` lets the field be empty and says beforehand that saved lines keep their amount until their quantity or price changes. The buying list stops writing that amount.

## Doors and functions that change
`starting-value-schema.ts`, `line-totals.ts` (binder), `starting-value.ts` (words), `link-set-dependents.ts`; `module-runtime-interpreter.ts`: `readResolvedValue`, `resolveStartingValues`, `readStartingValue`, `refillAfterLinkSet` (now also the lines of a record whose customer changed); `buying-orders.ts`, `order-from-list.ts`; `declare-starting-value.ts`, `starting-value-offers.ts`, `derived-value.ts`, `render.ts`. Pages: the same Customize form, line forms, the buying list. One new operation reader: an older server would leave the price out.

## Who sees it
Every role that reads the line's price must read the lists (or the supplier prices), or the change is refused and names both; hidden from a role, the price takes note, amount and totals with it. Where a role sees only its own orders, the last price paid is refused for that field: it would tell somebody else's.

## Protections, each with a red test and a control
A price of another company's list of the same name; of another currency; of another customer; a supplier price told to a role without it; a typed price replaced; a saved line that moves with the list; a saved amount that moves when the rule goes live; an older server.

## Figures the tests state
List A 10.00, from 10 pieces 9.00; list B for one customer 8.50 from 1 July. 12 pieces: ordinary customer 108.00; that customer 30 June 108.00, 2 July 102.00; 12 to 8 gives 80.00; typed 9.75 stays. Supplier X 2.50, from 100 2.20; Y 2.40: 120 from X 264.00, 50 from Y 120.00. A USD order takes no CAD price. Two trades: a distributor's orders, a repair shop's parts.
