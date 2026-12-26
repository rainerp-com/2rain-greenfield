# PRICE-LIST-ANY-1: price lists on lines that are there, a price per item and supplier, an amount that works itself out

Status: BUILDING (round 2 ACCEPT; the last five points are in, gates running)
CI tier: pending full
Branch `packet/PRICE-LIST-ANY-1` from `packet/BATCH-276` 8ad8ed8eb, joined once with it at cf9771dba. Critical: money is read and written on lines; nothing posts. One migration (0347, one more closed row), operation reader 254, ADR-0094 amended. No role, permission, account, tax rule or new kind of change; no question for the owner. All names and amounts are invented.

## What a person gets
1. **A line that is already there starts from a price.** Customize, "What a field starts as": the price of a line of any record type, live and with records, starts from the **price lists**. The owner chooses the item, the quantity, whose customer and which day (a date there, or today). Same finder, one SQL text (`rankedPriceSql`) for the older documents, these lines and the supplier prices.
2. **Asked again** for a new line and when its quantity changes; a price a person typed stays until they empty it. A saved line keeps its price when a list changes later. On a drafted or issued bill it stays, and the note says what it would be. The note under the price says which list, from how many and since when.
3. **Supplier prices**: item, supplier, currency, price, from how many, from and to, the supplier's own number, days to deliver. The same change makes this record type of the company where it is missing. A bought line starts from it, typed by hand or made from the buying list; with none, from the **last price paid** (only orders really placed), and it says which of the two.
4. **Another currency or another unit gets no price**, and the note says so. A price field that had to be typed may then be empty.
5. **A typed amount becomes quantity × price**, also over saved records: the owner ticks that saved lines keep their amount until their quantity or price changes, and the approver reads the same.
6. **A price with more places than the field is never rounded in silence**: the field stays empty with the price in words, and the form offers one that keeps all places ("Price exact"). It says of itself which price it tells (`fields[].tellsFieldId`), and `hiddenWith`, the one list every door reads, hides it from every role from which "Price" is hidden, whenever that is decided and also while its rule is off. It stands on no page without "Price". "Price" may be empty from then on; an amount still made of "Price" is named to the approver.

Why supplier prices are no price list: whoever reads selling prices would read what goods cost; a business that is customer and supplier would be sold to at its own purchase list; a list has no place for the supplier's number and days.

## Figures, exact in the tests
List A 10.00, from 10 9.00; list B for one customer 8.50 from 1 July. 12 pieces: ordinary 108.00; that customer 30 June 108.00, 2 July 102.00; 12 to 8 80.00; typed 9.75 stays (117.00, then 78.00). X 2.50, from 100 2.20; Y 2.40: 120 from X 264.00, 50 from Y 120.00, by hand and from the buying list. USD order: empty, "No price in USD". -2 at 8.50 is -17.00. 0.125 × 1,000: empty and said. Two trades: a distributor's orders, a repair shop's parts. Among 2,000 prices a line takes 34 ms; another customer on 100 lines 1.2 s; the page of 100 lines 0.5 s (sandbox).

## Review (`origin/claude/review-PRICE-LIST-ANY-1`)
**Round 1, REVISE at 1965fd555.** Every point red first, then cured:
1. An edit of a remark filled an empty price and moved a typed lump sum: a saved line's price is filled only when it is asked again or emptied in this very save.
2. The buying list ordered a CAD price in USD: the proposal keeps its currency; in another one it is found anew, or empty and said, before anything is made.
3. A price was rounded to two places: see 6 above.
4. -2 was priced past the list: the one finder uses the size of the quantity, for the older documents too. A line made from an earlier line copies its price as before.
5. `savedRecords` is closed in the worker and in `staff_member_closed_part` (0347, from 0346's text).
6. The note told a quantity and a date hidden from the role: price and note are withheld with them.

Built in too: the second try after a refusal keeps the old price and says "Since then: ..."; two equal prices always refuse; the texts promise only what a person can change today; a record type shared by all companies is refused for price lists (its "list prices only" could not be read); tests for the last day of a list, a box on a customer's line, copies from a quote and from a ready-made list, 100 lines. A line with an empty amount is named on the bill ("... is blank and was not billed"), as billing did before.

**Round 2, ACCEPT at aedaf1cad.** Its small points and the orchestrator's rulings, red first: "Price exact" hidden with "Price"; a required "Price" becomes optional in the same change; the page of the older priced document prices -2 and -12 as the server does; the test of two equal prices no longer depends on random ids.

**Round 3, ACCEPT at 3b1462793; round 4, ACCEPT at 9c2843ab5.** Ruled between them: hidden *whenever*, not when it is made (red first: hidden later, and while the rule is off, the technician read 0.125). On PostgreSQL a technician then reads it in no record, list, search, page, history or assistant, and in all of them again once "Price" is given back; no door showed it. A paper, an email, a customer link or an automatic step that names it stops the hiding. Lines have no download of their own; a download reads the same list.

**Found by the lane after round 2:** a design whose lines take the price of *today* could not be installed in a new business: the check of the first release saves sample lines in a company whose calendar nobody may read yet. Red first (`line-prices-buying`, second test); the check now takes the day in UTC, a person's save the company's day as before.

## Controls (money, permissions, company separation)
`test/evidence/PRICE-LIST-ANY-1.expected-red.json`: 23, each red for its declared reason and restored. For PostgreSQL the mutated half was run for each and the restored half once for each file; `pla-saved-price-moves` and `pla-quantity-keeps-the-price` also whole by the official runner.
Re-pointed at the text as it reads now, each red again: twelve on `staff_member_closed_part`, now 0347 (one of them, `sh-open-in-database`, was dead before this packet: its test read 0341; it reads the last text now), and `bfl-cancelled-covers`, `bfl-sent-back-not-counted`, `bfl-cancelled-price`, `bfl-amount-cut-off`, `g15-existing-tie`, `start-keeps-the-old-link`, `start-cleared-link-keeps`, `start-costs-the-save`, `mark-up-comes-off-the-draft`, `logic-block-site-rederive`, `mt-open-in-worker`.

## Gates
@@GATES@@

## Limits
- No change kind writes an action yet that changes the customer of a saved order or the item of a saved line (LINK-SET-LATER S3). The lines ask again when one does; the test builds that action by hand.
- An import sets no links, so an imported line has no item and no price; no test.
- A quantity that is itself worked out from its record changes the note, not the price.
- A typed price is allowed also where a company sells at list prices only. Price lists are shared by all companies, as before; supplier prices and last prices are the company's own.
- A plain number has a currency only through a price rule; two of them multiply into a money amount only then.

## Decisions
- One rule with a third source, not a new kind: closed in the real sign-in with `declareStartingValue`.
- The currency of a record whose lines start from a price is fixed when it is created: lines in two currencies on one order would follow otherwise.
- A role that reads the line must read the lists or supplier prices, or the change is refused and names both. Where a role sees only its own orders, the last price paid is refused.
- A role that may add supplier prices must see them: hiding the price takes that right away.

## Join
Reader 254, migration 0347 and shards 619, 659 to 663 are provisional: take the next free ones, then `regen-shared`. A later closed row must start from 0347's text.

## Test it yourself
1. Customize, "What a field starts as", "Price of Lines of Orders", from the price lists; item, quantity, customer, order date; approve. Add a line of 12: price and list appear by themselves. Change it to 8.
2. The same for a bought line, from supplier prices; add two for one item (from 1, from 100) and order 120 from the buying list.
3. `node --import tsx --test test/postgres/line-prices.test.ts`.

## Filed
- The last price paid may be 0.00 (a free sample). A supplier with one expired USD price and live CAD prices gives "Type the currency first".
