Verdict: ACCEPT
1f246db095e2ea16e07c556c9599cfdeed802c96

The one read, about money: `git diff a29a3ecd9d..1f246db095`, with the code around it. Read only; nothing was run. What ran is by the record.

## Blocking
Nothing.

## Answers
1. **Is there a case left where the balance and the price above differ in their prices?** I found none, so the sentence may go.
   - Time that is over or not begun: the balance takes the very answer the price was made from (`next.get(planId)`). An ended discount, a
     customer price, a month or 28-day price and part days cannot part them. Two rules: the price is the sum, each balance names its own cost.
   - Time that goes on: a second question to the same `nextOf`, only until now. The amount differs, and the words say "by now".
   - Tax: both are before tax, and the credit says so. Two currencies are refused. A voided bill no longer counts; days that were let go are
     valued by the same answer. A credit or an invoice by hand changes what stands billed, not the price.
   - A bill to another customer: both fall back together to today's prices. Older and still so: the form can say "the next charge settles the
     difference", while Generate stops until that invoice is voided and then bills the whole.
2. **The forms for a hand-over, a return or a stop:** right on each. They left out the earlier booking's lines before, so nothing is counted
   twice; they were only silent about them. Taking back the last hand-over names both bills, and together they are the sum Generate names.
   - Rights: no customer's name is ever said, only invoice numbers and amounts. The rights to the prices and to the invoices with their lines
     are asked first; without them neither sentence nor balance is given. A role that sees only its own records of a type cannot be
     declared for a type that is issued as an invoice, so looking at every customer of the record opens nothing new to such a person.
3. **Generate:** the same lines (issued, not voided, before `since`), marks, customers (of all stored lines), credits and words, at the same
   place. It speaks only above zero, as before, and names the drafted credits only then. This sentence never enters an amount: no bill
   moves by a cent.
4. **The control:** the new one guards the same harm, that the form and Generate ask for two different credits, and more directly. The old
   one held the old prices, which is no longer wanted. Two things are held by less than a control:
   - Prices: going back to the old prices in the balance turns the 900.00 and 800.00 case red, but no control proves it.
   - `again`: the control takes it away too, but no case turns red for that. In the case with 40.00 credited, 30.00 comes out with or without
     it. Example B below would show it. Worth one test case with the next change here; the code is right.
5. **Two examples by hand.**
   - **A, another booking, a credit stands.** Four days at 120.00 are billed: 480.00. The hand-over is taken back, 130.00 is credited, and
     another booking is made. The price is now 110.00 and three days are asked. Price 330.00; the form asks for a credit of
     480.00 - 130.00 = 350.00; Generate says 350.00 and bills 330.00. The customer ends at 480.00 - 130.00 - 350.00 + 330.00 = **330.00**. Right.
   - **B, the same booking, a credit and an invoice by hand.** Three days at 90.00 are billed: 270.00. 40.00 is billed by hand for the same
     booking and 100.00 of the 270.00 is credited. The hand-over is taken back; the same start, now two days: 180.00. Of the charge 170.00 counts,
     so the next charge bills 10.00. 210.00 stands billed. Too much: 210.00 + 10.00 - 180.00 = 40.00, and the form asks for 40.00. The customer
     ends at **180.00**. Before this change the form asked for 30.00 and the customer ended at 190.00: `again` was not known yet. A gain the
     record does not name.

## Small, older, not of this change
- Generate's own balance of a corrected booking (`afterCorrections`) still takes the kept prices the old way. With a draft waiting and a price
  agreed since, its words can name 900.00 as the next charge where it bills 800.00 and the form says 800.00. The sum a person must bill or
  credit is the same. Cure: hand it the prices of the charge it is about to make.
- 40.00 billed by hand for a booking that was never put right is said by the form only, not by Generate afterwards. The record says so.
- The form names one sentence for each rule, also where both stand on one invoice. Right, a little long.

## Not read
Whether the shard numbers in `ci.yml` add up; the words in a browser.
