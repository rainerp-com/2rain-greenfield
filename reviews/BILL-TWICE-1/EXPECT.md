# What should happen, written before the first press (READ-BILL-TWICE-1)

Read against 2d0b11df671e253d146eb1ec637105f0a4d99e50. Invented names and amounts. "Out" is a company whose stock is outside its books, "In" one whose stock is in them. 10 came at 5.00 unless it says another.

## A small shop (Out)
- S1 A bill for 4, then one for 6: both go. One more for 1 is refused and names both.
- S2 Bill of 10 at a wrong price, made void, written again: goes.
- S3 4 of 10 go back before the bill. The supplier's papers say 10 (50.00) and a credit of 4 (20.00). There has to be a way to have 30.00 owed at the end, and the refusal has to lead to it.
- S4 10 billed, 4 go back, a credit by quantity: goes. Nothing more can be billed. A credit by money alone (an ordinary one): goes, and frees nothing.
- S5 The bill comes and is paid before the goods. The payment is entered alone, the goods come, the bill is issued, the payment is used on it: each step goes.
- S6 The other bill is wrong and paid already. "Make it void first" has to work, or the next refusal says what comes before it.
- S7 A bill written on the wrong arrival (goods taken in twice by mistake, the second sent back whole): refused. The advice, followed to the letter, must lead to an issued bill of the right arrival.

## A builder (Out)
- B1 One bill over two deliveries of 6 and 4, a line for each: goes.
- B2 The same as one line of 10 on the first delivery: refused; the line made 6 and a second line of 4: goes.
- B3 1 came, billed as 0.333333333 three times, then the last 0.000000001: all go, and nothing more.
- B4 Bought by the box: 24 EA came, the paper says 2 BOX in two bills of one box. The first goes, the second is refused; "make void and write in EA" followed: both go.
- B5 Another currency: goes, both prices are told, no difference is worked out.
- B6 A line with quantity 0 or below nothing and an amount of 50.00: it bills money for the delivery and says no goods. It must be refused, or at least never let the delivery be billed again.

## A wholesaler
- W1 Two bills that stand twice today (planted): each can be paid, credited and made void.
- W2 A bill with 1, 50 and 500 lines, and one line of an arrival of the item with 1,000 older bills: seconds before (b058cad449) and after. Bar: not more than twice as long, and under 60 seconds.
- W3 (In) S1, S2, S4 give the same books as before.
- W4 A sales clerk who may not read the other type of bill: the refusal gives no number and no name of it.

## At one moment
- M1 The same bill issued twice; two bills of one type; two types: one stands.
- M2 A bill issued while the other is made void: either it is refused, or the other is void. Never two that stand.
- M3 A bill issued while goods go back: ends, and nobody waits for ever.
- M4 Two types over the same two arrival lines in the opposite order, one of them in a list that issues two: ends within seconds.

## Goes twice?
- T1 Type taken off, link replaced: how does a company do that at all; is it an ordinary road?
- T2 Old bill brought in (carry-in), an older paper adopted (bdef2f2612): counted.
- T3 Goods delivered straight to the customer: the bill of the arrival still goes, once.
