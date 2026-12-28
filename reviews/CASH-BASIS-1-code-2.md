Verdict: ACCEPT
7e301c0d0e80715685311edb4b108f1d7825b606

Read: only 4353b7c76..7e301c0d0, with git. Amounts worked out by hand from the SQL; no test was run by me. No blocking fault found.

## The cures
- C1 done. Wages 5,000.00 against other current debts in January: -5,000.00 in January; the payment in February stands outside the profit. Total 5,000.00 once.
  Mixed entry, 5,000.00 of wages, 3,800.00 against another debt and 1,200.00 against costs owed: -5,000.00 and +1,200.00 on its day, -1,200.00 when paid. Total 5,000.00.
  Cost 100.00 with 5.00 tax against costs owed 105.00: -100.00 and +105.00 on its day, -105.00 when paid. Total 100.00; the tax is no cost.
- C2 done. Sold or used, 50.00 of outside work and 40.00 of parts: -50.00 -40.00, finish +40.00 +50.00, sale -90.00. Total -90.00, with the bill paid before or after the finish, and with the finish undone and done again.
- C3 done. 300 drawn cases, everything settled in the end, both answers about goods, over more than 25 ways; "Not sorted" entries are left out on purpose. The controls `cb1-other-debt-never` and `cb1-finished-goods-twice` put back each of the two old faults and name this test as red. That they do go red is the lane's own statement; I did not run them.
- C4 done. Dated and plain line on one account: 1,200.00 and 300.00 as two rows, no refusal. Settlements read once. A line whose months have not begun names its account.

## New holes looked for, none found
- A reversal: the opposite entry has the same sums with the other sign, so it takes the same branch; the total is 0.00.
- Money in the entry: wages 100.00, 60.00 from the bank, 40.00 costs owed: -100.00 and +40.00 that day, -40.00 later. Total 100.00.
- A part-paid paper: its branch comes before the new rule and did not change.
- A closed month: a row depends on its own entry and on settlements by their day, not on later entries.
- Opening stock and opening balances: their waiting lines stay out ("before").
- The difference report: the moved costs left the proof and entered the profit in the same change. What is left over is still computed and still shown as "Not explained"; its control stands.
- Rights: gate, grants (only the two functions, to the application's role) and hidden types are unchanged. The new row type holds no data. Nothing is shown beyond what the owner will be told.

## Does a new way of posting fail loudly? Partly
`when-paid-ways` goes red on a new reason word, a new kind of entry and a new "not posted" word. It does NOT go red when a KNOWN reason gets a new line. That is no fault today, because no such entry exists at this commit. It is a trap for the next lane:

**For MADE-COST-1, before it lands (its design at 47102bac4 keeps the reason `stock.finished`).**
Goods count when paid for. Wages 247.00 are paid and count -247.00. They wait on "Being built" (new reason `stock.costWaits`): the test goes red and the lane answers "left out". Then the finish: stock 900.00 / Being built 247.00, costs 653.00. `stock.finished` already has an answer, so the test stays green. Other current assets do not wait since C1, so the entry is not even: +653.00 -900.00 = -247.00 again. The wages count twice, 494.00.
Cure in that lane, one place: the accounts a company lets costs wait on count as waiting when goods count when paid for, as the clearing account does (`waits` in `whole`). Then the waiting and the finish both come to 0.00 and are left out. Its cases (wait, back, finish, finish undone, own equipment and back) join the drawn test of C3, which would find it.

**TAX-IN-COST-1** (design at 24166b6de): fits as it stands. It adds no reason, kind, account kind or way of splitting. Bill 120.00 with 8.40 not claimed and 6.00 claimed: goods 128.40 when paid, tax 6.00 outside. With 4 of 10 gone, sold or used: 3.36 on the bill's day. One such bill belongs in the drawn cases.

## Take along
1. `when-paid-ways` should also list the kinds of account (`platform.ledger_core_roles`) and the values of `stock_cost_additions_split_check`, each with its answer. Case: a sixth way of splitting would not be taken off the bill (0402 names `value`, `quantity`, `typed`), and with goods "sold or used" its cost would stand on the bill and again in the cost of goods, with no test red.
2. A line in the test's head: a reason built from parts, or handed over from TypeScript, is not seen by its pattern.
3. Known and written under "Limits", no change asked: a machine of 12,000.00 written by hand against costs owed shows +12,000.00 that month and -12,000.00 when paid.

## For the owner
- `ledger_cash_lines`: whoever may already read the company's statements sees, day by day, which income and costs were really paid, and so also how much of each journal entry was paid and when; no names and no links to papers they may not open.
- `ledger_cash_steps`: the same people see, paper by paper, why that profit differs from the profit in the books, to the cent; what cannot be explained is shown as "Not explained".
Neither function changes anything.
