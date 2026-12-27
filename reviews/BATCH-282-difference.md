Verdict: ACCEPT
436de781be44215c69ddd7078c9baabb7631d136
Read: the whole difference from 3d90a9cc2, open-item-history.ts, open-accounts.ts (read path), own-company-bills.ts owedOnDay, companies-together.ts linked part, 0299/0309/0348/0384 versions of stock_books_reconcile_movements. By reading only; nothing was run.

1. openOf cures the blocking point. No wrong figure found.
- Payment of 314.00 dated 30 June, put on the papers 2 July: net of the party on 30 June is 0.00 on both sides, so 0.00 is taken out: 1,000.00 and 500.00 stay. Unused credit of 14.00 on both sides: 300.00 is taken out, 0.00 and 0.00 left.
- The history is complete where it matters: openOf's only caller (open-accounts.ts:614) gets `itemsOf` only from owedOnDay, which names no party; `itemsOf` restricts nothing in the SQL. A party that is not visible gives Withheld, too many facts gives a refusal, so never a net of a part.
- Several parties: the limit is per party and currency, then added; a stranger's credit lowers nothing and a stranger's debt lifts nothing. A party without a linked paper gives no row.
- Other unlinked papers of the party: they are also between own companies, and what is taken stays at or under that party's net, so never a stranger's money.
- Over-credit: 0.00 is taken out, never a negative amount.
- Bills are 'debit' in the payable direction as well (monthly-books.ts:71), so the sign is right on both sides.
- Items without a currency are left out of the net, but the ledger then disagrees and nothing is taken out ("books").
- Entered on one side only: the smaller side decides, the difference is named.

2. The tests prove it.
- batch-282-linked-together: with the credit loose on one side, then on both, the old code takes out 314.00 instead of 300.00 and both assertions go red. A stranger's 314.00 stands beside it on the receivable side.
- Unit: part, whole and over-credit, another paper of the party, a stranger, another currency.

3. Controls and the stock test: nothing weakened.
- own-bill-day points at the new line; its mutant still counts the unlinked 55.00 and the third company's invoice, so both named tests can still go red.
- BUTTON-ACTS-1 and INTERCO-STOCK-1 only gain kills; none is removed.
- merge-live-clause-lost points at 0384, the live body. The new test compares each later statement with the one before it, which the older test did not do. The older test stays unchanged.
- LATER is honest: a comparison of 0309 to 0348 and 0348 to 0384 gives exactly the two and two lines named. 0348 puts `worth.minor` (value plus bill price) for `r.minor`; 0384 keeps the opening/difference CASE inside a coalesce and adds one clause about the account.

Filed, not blocking:
- LATER says "each with what stands for it", but the test only checks which lines are gone, not what replaced them (CHANGED does check that).
- No test has the full payment dated before a month end and applied after it, end to end; the unit test covers the amount, openItemsAt the day.
- No stranger on the payable side in the joined test.
- The state "credit applied on one side, no credit at all on the other" is no longer asserted; it is the same path as the loose one.
- No control breaks the new limit itself (`stands`); the tests above do cover it.
