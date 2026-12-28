# A part that comes back for money

Design only (GOING-OUT-1, 2026-12-28). Nothing of it is built. Invented figures.

**What a shop needs.** A part is sold at 180.00. The buyer gets 45.00 when the old one comes back. The old one is
another article than the part sold: worn, and worth little or something in stock. It comes back the same day,
weeks later, or never. The 45.00 is either on top (the bill says 180.00 + 45.00 = 225.00) or inside the 180.00
(135.00 stays when the old one is back). Both are met; the company says which.

**What the blocks make today**

| Step | Block that exists | What it does here |
|---|---|---|
| Say the 45.00 on the sale | price list and line prices | A second line "old one owed back", 1 at 45.00. A person adds it by hand |
| Bill it | the invoice button of the record | 180.00 and 45.00 as two lines, so each can be credited alone |
| The old one comes in | a stock slip, or `Record custody` for things owed back | Custody counts how many are still out for each party (X41-RETURNABLES-S1). It holds no money |
| Give 45.00 back | a credit note on that one line | Never more than was billed; settled with an open bill or refunded |
| Who still owes one | a list, and "due by a day" on a stage | What is not back after, say, 30 days |

So a company can do it by hand today: two lines, one slip, one credit note. Nothing ties the three together.
"Draft a credit for what came back" does not fit: it credits the goods that were SOLD when those come back, at
their price. **Held money does not fit either:** a hold is made from a payment already received and is never
on a bill, so the 45.00 would be missing from what the customer is asked to pay.

**What is missing, each a widening of a block and none a page**

1. **A price line that brings a second one.** The price list names, beside 180.00, an amount owed back and what has
   to come back for it. Choosing the part writes both lines; taking it off takes both. Widens the price list.
2. **Another article that answers for a line.** The return button accepts "the old one of line 1", as an article the
   company names, at a stock value the company names (0.00 allowed). Widens the return of a slip.
3. **The credit reads what came back.** The existing credit button drafts 45.00 for each old one that came in, never more
   than was billed on that second line, once. 2 sold, 1 back: 45.00 of 90.00. A person still issues it.
4. **Never back.** After a day the company names, a list shows it. What happens to the 45.00 then is the accountant's
   (question 3); until it is answered it only stands on the list.

Not proposed: giving money back by itself, or a rule that posts with nobody watching. A cracked or wrong old one
is a person's decision on the draft credit, which can be lowered.

**What an accountant must decide (nothing is built before)**

1. Is the 45.00 income on the day of the sale, or money owed back (a liability) until the old one is in? It changes
   the account of the second line and whether revenue shows 225.00 or 180.00.
2. Sales tax: is it due on 225.00, on 180.00, or on 135.00 once the old one is back, and does the credit give the tax
   on the 45.00 back? This differs by place, and is not ours to choose.
3. When the old one never comes: does the 45.00 become income, on which day, and does tax follow?
4. At what value does the old one enter stock: 0.00, 45.00, or what it would cost to buy? With 45.00 the cost of the
   part sold goes down, and the difference needs an account.
5. If the shop itself sends the old one to its supplier for money: is that a separate claim (proposed), or set against
   what the supplier's part cost?

**Recommended order.** Ask the accountant 1, 2 and 4. Then slices 1 and 3 together (the money is right with the old
one counted by hand), then 2, then 4. Each is Critical: money, and from slice 2 stock.
