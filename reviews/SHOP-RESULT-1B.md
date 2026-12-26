Verdict: ACCEPT
4cd59cf474d5a494396f6c4874fa07e664d040b5

Independent code review, round 2, by reading only (`git diff 967968150..4cd59cf47`); nothing was run. Round 1 said REVISE at 967968150 for one point, B1. It is cured, and nothing new blocks.

## B1, "Others" with two currencies: cured
`db/migrations/0326_result_report.sql`: `parts` is no longer cut by the currency; `sizes` ranks over every currency of the period; the currency limits `placed` (and so the rows) and `undivided` only. `marks` and `rest` therefore depend on company, kind and period alone, which every link carries.
- **All currencies.** The example of round 1 (CAD 1,400.00 down to 100.00, USD 1.00 up to 14.00): "Others (3)" is S12, S13, S14 on the page and in the click, USD 39.00 both times, no longer 6.00.
- **One currency.** The same columns in the same order; a shop without an amount there shows 0.00 and opens nothing.
- **A currency only one of the others has.** "Others" exists in the click too, so it no longer ends in "Report unavailable".
- **More than 30 shops.** The first 30 are the same in both reads, and "Others" opens all that is not in a column of its own, so `rest` is in it.
- **Hidden shops.** Which of them are among the first 30 no longer depends on the currency. "Shops you may not see" opens what it sums, and no name or ID is told.

The last two follow from the text; no database test has more than 30 shops. That is not asked for: the ranking is one expression, and the unit test holds the rule for `rest`.

## The test and the control
- The new test books fourteen shops in CAD and USD with the order turned round, and EUR for one shop among the others. It opens every amount from the page of all currencies and from each currency alone, and compares columns and cells. On the old text it goes red at USD "Others (3)".
- The control `result-same-columns-in-every-currency` puts the old fault back into the ranking only, is about money, and declares the message that this fault gives (its brackets are escaped, as the runner reads a pattern). The added kill under `result-entries-of-their-column` is right: that fault breaks the first shop opened.

## What the change could have broken, and did not
- The three readers of `parts` are `sizes`, `placed` and `undivided`; the last two each have the currency filter. Rows, their limit of 500, whole and "Not marked" are as before for the asked currency.
- "Marks since" was already read over all currencies and is unchanged.
- Rights, search_path, grants, tenant and company in the joins, and the function of the entries are untouched. The snapshot of the schema holds the new text.
- The page without a kind is untouched.

## Filed in round 1
- The sentence before the first mark, and the title of the browser test: done.
- Price difference called goods: my remark was wrong. That account is an origin account (0251), so the one writer refuses a journal by hand or a posting rule on it. The new test tries the journal.
- Page budget: the record now names the cause found by BATCH-272. Not this packet's; not checked here.
