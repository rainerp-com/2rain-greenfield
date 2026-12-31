# Expected, written before anything was pressed (READ-ADOPT-1-S1-A)
Commit bdef2f2612702d2042a99efbd2e04fd83e6937d7. All in cents, worked out by hand. **P** = what the account of customers (1100) or suppliers (2000)
holds, debit less credit, and just the same on the open papers that are in the books. **O** = Opening balances (3900), debit less credit.
A use put on or taken off moves neither. Money or a credit of today moves P alone. An old paper made void moves both by its whole total.

| World | Papers | On entering | Order A | Order B |
|---|---|---|---|---|
| 1 part paid | invoice 123.45; payment 67.89, all on it | P 5556, O -5556 | new money 20.01: 3555, -5556; put on the invoice: same; old use off: same; old payment void: 10344, -12345; new use off, invoice void: -2001, 0; new money void: 0, 0 | old use off: same; credit of today 10.10: 4546, -5556; on the invoice and off: same; invoice void: -7799, 6789; old payment void: -1010, 0; credit void: 0, 0 |
| 2 one payment on three | invoices 99.99, 80.02, 75.50; payment 250.00: 99.99, 80.02, 60.00 used | 551, -551 | its last 9.99 on the third: same; all off: same; payment void: 25551, -25551; invoices void in turn: 15552, 7550, 0 (O the opposite) | new money 5.51, put on the third: 0, -551; old uses off: same; first void: -9999, 9448; payment void: 15001, -15552; new use off, third void: 7451, -8002; second void: -551, 0; new money void: 0, 0 |
| 3 a credit that names it | invoice 45.67; its credit 12.34, on it | 3333, -3333 | credit off and void: 4567, -4567; new money 45.67 on it: 0, -4567; off, invoice void: -4567, 0; new money void: 0, 0 | credit of today 3.33 on it: 3000, -3333; off; old credit off; invoice void while its credit lives: refused; old credit void: 4234, -4567; invoice void: -333, 0; credit void: 0, 0 |
| 4 supplier | bill 310.10; payments 100.05 and 60.06 on it | P -14999, O 14999 | new payment 50.00 on it: -9999, 14999; off; first old one off and void: -20004, 25004; second off and void: -26010, 31010; bill void: 5000, 0; new one void: 0, 0 | both off; bill void: 16011, -16011; second void: 10005, -10005; first void: 0, 0 |
| 5 money on nothing | payment 77.77 | -7777, 7777 | invoice of today 100.00: 2223, 7777; the old money on it and off: same; old payment void: 10000, 0; invoice void: 0, 0 | invoice of today 10.00: -6777, 7777; void: -7777, 7777; old payment void: 0, 0 |
| 6 two kinds in one group | invoice 88.88; payment 50.00 (30.01 used); credit 20.20, all used | 1868, -1868 | credit off and void: 3888, -3888; payment off, invoice void: -5000, 5000; payment void: 0, 0 | payment off and void: 6868, -6868; new money 15.15 on the invoice: 5353, -6868; it and the credit off, invoice void: -3535, 2020; credit void: -1515, 0; new money void: 0, 0 |

Expected of the attacks: a group without one of its papers, with one twice, or with a total that changed: refused by name, no entry. An entry
in the same transaction, before or after: refused. The day before the books, a closed month, a first day moved, an account switched off
or exchanged after the yes: refused, and a new yes goes. Books in USD and a paper in CAD: whole at the rate of that day, papers = account in CAD.
