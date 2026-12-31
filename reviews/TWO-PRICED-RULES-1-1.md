Verdict: ACCEPT
fe01bcad2f3b17b1cb073e3bd588d9d5d2f97fc3

Read by git only, from 2a3b66cb2a: the two program files, both callers of `useFencesTogether`, `billing_agreed_stands` (0290), publishing (0290, 0291), what a draft keeps and when Generate makes it again. No suite was run. No musts.

## Can a draft go out at a price that is not the last one agreed?
I found no way that this change opens.
- **Two rules, one record.** Each line keeps the digest of its rule and the last price agreed. Issue now asks the database once for each rule, and one "no" refuses the whole bill. Before, the two answers were taken for one that had moved.
- **One rule at two prices.** Same digest, two answers: still `null`, still refused.
- **Two versions of one rule on one bill.** New: this was refused before and can go out now. Generate keeps an unissued line when the record, its use and the last agreed price are unchanged, so a January line of version 1 can stand beside a February line of version 2. That is safe: a price for version 2 names the digest of version 2, so it is written on the record after version 2 is live; writing it moves the record's revision, and Issue refuses the January line for that. The record of the work says the same in plain words.
- **The digest.** It is 64 hex characters, so the cut at the first colon is right. It holds the rule's name, version and bindings, so two rules never share one. "No price agreed" is kept as an empty version and compared as such.
- **Presses at once.** The lock is still one for each record, taken in the order of the records and after all other uses at Issue. A second question on the same record takes a lock already held. Agreeing takes the coverage row and then this lock, as before. Generate passes no agreed price to this function, so nothing changes there.
- **Everything else.** Only agreed prices say `partOf`; the use of a booking keeps one answer for each record.

RULE ZERO holds: no trade, type or rule is named. No function, login, right, table or migration is new; the record says so and it is true. The files are the same in 296, 298, 301, 302 and 303 as at the start commit, so the join meets nobody else's lines.

## Shoulds
1. **An older control no longer turns red for the reason it names.** `su-two-cursors` in `test/evidence/SEVERAL-UNITS-1.expected-red.json` expects "Expected values to be strictly". This work gave that same assertion words of its own ("one record at two cursors has moved"), and then Node leaves the standard sentence out (tried on a two-line test). The runner would say "failed for a different reason". No check tells it by itself, because only changed controls are run. Cure: put the new words into `expected` of that control. The new `tpr-one-rule-one-price` makes the same change to the same line and does work, so no protection is lost meanwhile.
2. **What the PostgreSQL test proves.** It proves that a bill with both lines is issued. Its two refusals would also come without the price check, because agreeing moves the record on and that alone refuses the draft (`batch-268-prepared-price.test.ts` says so). The price check itself is proven for one rule by `sf269-old-price-issued`, and for two rules by the unit test only. When this file is next opened: a draft made between writing the price and confirming it, with two rules on the bill.

## For the owner
Nothing to decide.
