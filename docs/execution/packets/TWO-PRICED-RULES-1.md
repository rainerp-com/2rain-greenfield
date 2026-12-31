# TWO-PRICED-RULES-1 — a bill with lines of two priced rules can be issued

Status: BUILT
CI tier: pull request
Branch `packet/TWO-PRICED-RULES-1` from `check/BATCH-296-cure` at 2a3b66cb2a. Critical: money. **RULE ZERO. Which blocks make this, and can a company build the same without us?** Two price rules on a record type, both priced by the thing or its kind; yes, in Customize. No page, block, table, function, right or migration.

## The fault
A record with two such rules (its rent and a fee) could not issue a bill with a line of each: Issue said every time that the lines had changed, and there was no way out. Nothing wrong was billed. A draft line keeps which price was agreed last, for its rule. The check before Issue kept one such answer for each record, so two rules looked like one that had moved.

## The cure
Whoever registers a check of what a line was worked out from may say which part of the record an answer is about (`partOf`, `service-use-fence.ts`). For agreed prices that is the rule, by its digest. It is general: no trade, type or rule is known. Everything else keeps one answer for each record. The locks and their order are the same: one lock for each record, in the order of the records.
A draft line of an older version of a rule and one of a newer version on one bill are each held to the last price of their own version, as they were on two bills.

## Checked
- PostgreSQL: `fee-with-time-prices` 3 of 3. New: a bill with a line of each is issued; with either of the two agreed anew it is refused, made again at the new price and issued.
- Unit: `several-units-twice` 11, with two rules of one record, and one rule at two prices.
- Controls: `tpr-each-rule-by-itself`, `tpr-one-rule-one-price`, both run red and restored.
- Not run here: the other files on issue and agreed prices, and both type checks as a whole; the join does the second.

## Test it yourself
A hire priced by its kind, with a set-up fee priced by its kind too: hand it out, a month goes by, Generate, Issue. Then agree another price while a draft lies there: Issue refuses, Generate makes it anew, Issue goes.
