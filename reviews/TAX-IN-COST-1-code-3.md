Verdict: ACCEPT
fd2e6a3ea5245ad0d8289a3ecf0b0ddce52794da

Read: only eb603675e..fd2e6a3ea, git reads, no test or database run. `0402` = `db/migrations/0402_tax_in_cost.sql`. The model named below is a small script of the rules, not the SQL itself.

## Blocking
None.

## Can the check call wrong books right?
**Not where it found the fault before.** The new question is asked only about a line that went back whole and does not add up; everything else is judged as before. A yes needs all of this: the bills, voids and returns of that day give another share than was booked, the rule itself allows the difference, the return gave exactly what the rule says, and every other line of the item gave its own.
- One wrong cent breaks it wherever it stands. In the last return: what it gave is no longer what stock held. In an earlier return or take: stock then held another amount. The amounts on the credit and in the journal are still compared one by one.
- Model: 60,000 histories of two or three lines of one arrival (tax rates 0, 5, 7), used, returned in parts, taken in again. One movement was then changed by 1 to 3 cents. The old check named 1,322; the new one named all of them.
- **Two faults that cancel out pass**, up to 0.05 and one cent a movement: a take 0.01 too low and the last return 0.01 too high, each also in the journal. The lane's test says so openly. Such books equal those the rule would have made from that take.

## Can it call right books wrong?
**Not for a line gone whole.** In the same histories the old check named 512 right ones, the new one none.
- **Old books:** a line that adds up is never asked, so nothing changes. Before this packet a return with such a cent was refused, so there are none to explain. Old bills carry the full cost of the line in the column that is read.
- **Returned in parts, taken in again:** the last return is asked, with what was gone and back before it. Later goods, bills and voids do not count. No costed movement may be dated before an existing one of its item, so the past cannot change under it.
- **A price corrected later:** the bill is voided and written again; numbers of the journal entries say which bill stood on the day of the return. Read, and in their test.
- **Several rates, a taxed and an untaxed line:** each line's share comes from its own bill with its own tax; the line that arrived first takes the cents, by the same order as at the press.
- **Still possible, as the record files it:** a line NOT gone whole whose rest is worth less than the rounding, so less than 0.05 in all (10 at 0.003). Rare, and it only names; it changes nothing.

## The other changes
- **Ceiling 0.05:** the same in TypeScript and SQL, over all items of one return; tests on both sides (0.05 goes, 0.06 refused, twice 0.03 refused together and accepted apart).
- **Guarantees line** now says: without tax too, billed lines only, the credit books the cents. **`void-claim-digest`** ran red and restored, by the record in a copy without four lines that are red on the base.
- **The restated check** is 0384's text, its last, with one clause and its comment changed; compared line by line. The two new functions are open to nobody. All 18 older controls point at the live text.

## Small, no new round
1. The guarantees line says the check "names any other" cent. Not quite: 3 at 10.01 with 30.02 in stock, booked back at the full 30.03, leaves -0.01 on no goods and is not named, because the line adds up. It was not named before either, and the press refuses it. Say "of a line that does not add up", or later name every item with 0 units and an amount.
2. Each line with such a cent reads all returns of the company twice. With hundreds of them the check may become slow; not measured.
3. **Join:** MADE-COST-1 states the same check in its own 0402. The later one must hold both texts; the record gives the clause. If MADE-COST-1 comes later without it, right books are called wrong again, without an error at the merge.
