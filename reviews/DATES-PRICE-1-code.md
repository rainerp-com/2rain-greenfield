Verdict: ACCEPT
a29a3ecd9dc160bbedac8ef5719d71324142c296

The one read, about money: `git diff f93ef867be..a29a3ecd9d`, with the code around it. Read only; nothing was run, no browser.
What the lane ran is taken from its record.

## Blocking
Nothing. The price the form names is now chosen as Generate chooses it, and no bill changes. The false figures that remain beside
it are older and are on main; they are listed under 5 and 8 and should be the next small order.

## Answers
1. **Does the form name what the next bill asks?** Yes, in every case I could follow. The amount comes from the same review as
   before; only the choice of kept prices changed, to Generate's own (`coverageEvidence`, `usablePins`). So a started day, a month
   price, the cheapest of day, week and 28 days, a discount, an agreed price and a price changed since come out as on the bill.
   - "Asks" means the price of the whole time. What stands billed for the same booking comes off it.
   - Tax: "before tax" is said. Two currencies in the rules of one record are refused, as before.
   - Quantity: invoiced days keep the quantity they were invoiced for. A hire not yet out is priced as one unit, as before; if
     two go out, the bill is higher.
   - "For the dates now: 270.00" beside 300.00 is right by the code: a price is kept by the moment its period opened, and the new
     start has none. No test shows that Generate bills 270.00 when the dates stay.
2. **Correcting a hand-over, a return or a stop:** right in each. There the record has use, so the database's own answer
   (`since`, `again`) is taken, as Generate does. The saved change makes a waiting draft old, and the form counts it as old.
   A hand-over that never was gives 0.00 both ways. A rule billed by agreed time may keep its draft; the price is the same.
3. **An invoice of the customer before:** the figure is right. Generate refuses until that invoice is voided; after that it keeps
   no price of it. The old way keeps none for another customer either, so both use the prices of today. The form does not say
   that the next charge stops until the void; that is older.
4. **Two hand-overs, both taken back:** refusing is safe. What Generate would bill, from `booking_owner_corrected` (migration 0336):
   - The booking that stands goes out again: bills from before its own first hand-over count no more and are to be credited whole;
     its own earlier bill still counts, keeps its price, and only the difference is billed.
   - A third booking is made instead: all earlier bills are to be credited and it is billed whole. The form does price this one.
   So it can be told in most cases; it is only not worked out. Also, the sentence says "billed for more than one hand-over", but
   the code counts hand-overs taken back, not bills: with one of them never billed the reason given is not exact. Small.
5. **The new sentence:** true if "price" is read as the rate, which its first half suggests. Not plain if read as an amount:
   - Billed by hand (tested text): "The next charge bills CAD 180.00 by itself", then "the next charge asks the price above",
     which is 300.00. 300.00 is right. The 180.00 is false and older; the new sentence makes it visible.
   - By reading, not run: a first period of 900.00 is invoiced, a draft of 900.00 waits, a price of 800.00 is agreed on the record
     for the second period, then the return is corrected. The price above is right, 1,700.00. The balance says the next charge
     bills 900.00 (older, false); it will bill 800.00, not "the price above".
   Better in both: "What is invoiced is compared at the prices it was billed at; the next charge is worked out at the new price."
   I do not block on it: the price and the bill are right, and the cure in 8 removes most places where it shows.
6. **leastAdded:** nobody loses a warning. Only `price-of-time.ts` reads it, and it asks for it.
7. **Rule zero** is kept: no type, page or paper is named. **Hidden prices** stay hidden: the right to read is asked first, the
   sentence is not said where balances are withheld, and the new refusal names no amount. **Tests:** no older one is weakened;
   one older control only names the file its text moved to. The new file has 7 red cases without the cure, by the record.
8. **90.00 on the form, 270.00 from Generate.** It depends on whose invoice it is.
   - Invoice of ANOTHER booking whose hand-over was taken back: **Generate is right.** Nothing of it was used, and the new booking
     is billed whole, 200.00 for two days. All 270.00 goes back. With the form's 90.00 the customer would pay
     270.00 - 90.00 + 200.00 = 380.00 for two days. A rental business expects 200.00.
   - The SAME booking, moved or handed over again: **only the difference** is right, because its invoice counts toward it. There
     the form and Generate already agree.
   - Why: before it goes out the database cannot name `since` yet. The price now works it out (`takenBack`); the balance does
     not, and still counts the earlier booking's lines.
   - Smallest general cure, in `priceForDates`: give the balance the same `since` and `again` as the price. Lines of an earlier
     booking leave the balance, and what stands of them is said in Generate's own sentence, from one shared function (now in
     `billing-generate.ts`, to move to `billing-corrected.ts`). Reckon the rest at the next charge's price. Then 180.00 and
     90.00 are gone, and the new sentence is hardly needed.
   - Tests: these two cases, with the form's credit and next charge compared with Generate's, and the same booking moved.
   - How bad until then: a person who follows the form gives 90.00. The next Generate names the rest, less what was given, so it
     is caught, but late. Do this before companies use taking back in earnest.

## Not read or not checked
Whether the new shard numbers in `ci.yml` add up; other migrations than 0293 and 0336 in these parts; screens in a browser.
