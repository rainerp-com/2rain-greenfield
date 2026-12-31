# ONE-COPY-1 — exact amounts are written and read in one place

Status: BUILT (rides in BATCH-296, no pull request of its own)
CI tier: pull request
Tier: Critical (money). No migration, right, screen or database function. RULE ZERO: no page, nothing to ask.
Asked by the owner on 30 December 2026: what is copied has to be cured and checked in every copy.

## Claims

1. `packages/canonical-model/src/money-text.ts` holds five functions beside `moneyText`: `minorText`, `centsText`, `trimmedText`, `readMinor`, `groupedText`.
2. Twenty helpers in nineteen files use them and say what they said before (commit e28b628cf8). The commit before it (df08dd95b1) ran them beside the shared ones, most on about 6,000 edge and random values at 0, 2 and 3 places. The reader ran old beside new again, on 43,000 numbers and 30,000 texts at 0 to 6 places: no difference.
3. Seven more spoiled the minus of an amount below zero (compared before only from zero up, two of them only up to 999): -0.05 was `0.-5`, and -12.50 of a credit `-12.-50`. They keep it now (3277a4ebe6, seen red first).
4. An agreed deposit that cannot be read in cents stops the press; it was counted as 0.00 (353e9ec1f9, seen red first). An empty or blank one is still nothing agreed, as before.
5. `test/architecture/one-copy.test.ts` lists by file where an amount is still worked out by hand in the spellings it knows: 93 places. A copy written another way it does not see. It only lists: `strict` is false until the orchestrator says so.

## What each version does with an awkward amount

To text, two places. All agree on 0 (`0.00`), 5 (`0.05`) and 1250 (`12.50`); at no places all say `5` and `-5`.

| Version | -5 | -1250 | Now |
| --- | --- | --- | --- |
| centsAmount, centsText (taken-billing-words), formatCents, finishMoney, company-moves, formatMinor | -0.05 | -12.50 | minorText |
| charge-balance `amount` | 0.05 | 12.50 | centsText of the size; the words say the way |
| return-credit-plan `centsText` | 0.-5 | -12.-50 | claim 3 |
| pause-words, priced-by-words, posting-rule preview | 0.-5 | -12.50 | claim 3 |

Without zeros at the end, 18 places (line-stock: 9). All agree on 0, 1, 1.25 and the smallest unit.

| Version | -0.05 | Now |
| --- | --- | --- |
| unitsDecimal, exactText, count read model, count route, number trace | -0.05 | trimmedText |
| bills-paid-fact, part return, settle-rows | 0.-5 | claim 3 |
| paperAmount, credit-exposure, held-worth (grouped, two places at least) | -0.05 | moneyText of trimmedText |

From text, two places. All read `12.50`, `12.5`, `12`, `12.5000` and `-0.05` alike.

| Version | empty | `x` | `12.345` | ` 12.50 ` | Now |
| --- | --- | --- | --- | --- | --- |
| ledger-budget `minorOf` | null | null | null | null | readMinor |
| settle-rows `units` | throws | throws | throws | throws | readMinor, throws |
| return-credit-plan `cents` | throws, null is 0 | throws | throws | 1250 | readMinor after trim, throws |
| bill-rules-read `minor` | 0 | **0** | **0** | 1250 | claim 4; empty, blank and null are 0 |

Grouped: approval-card `groupedAmount` is `moneyText` (1234 is 1,234.00); open-accounts `groupedAmount` is `groupedText` (1234 is 1,234). They share a name and differ, so they stay two.

## The two finds, traced

- `return-credit-plan.ts` `centsText`: read at every call in return-credit-plan, docgen-credit, docgen-time, corrected-time-plan, unused-time-plan and record-merge-credits. Each stands behind `> 0n`, `above0`, or a stored credit or note amount; one in unused-time-plan (line 397) stands behind `was > now` only, and its draft charge lines are never below zero (billing-charge-set.ts). No way to an amount below zero was found, so nobody is known to have seen it.
- `bill-rules-read.ts` `minor`: `documentGenerationProblems` runs in the compiler on the whole design and allows two decimals at most on the deposit and on the line amount. So 12.345 cannot be stored there today. If it ever is, the press stops.

## Left on purpose

- Rounding: half-even (prices, time, depreciation) and half away from zero (line totals, costing, clearing) are two rules. Neither is touched.
- `posting-rule` `toMinorUnits` (20 digits at most), `posted-charge-values` `minor` (refuses a minus), `own-company-bills`, `bills-paid-fact` and `held-worth` reading to 18 places: other limits.
- `billing-together`, `priced-by-words`, `buying-needs` (two): they drop the point, so `12.5` would be 1.25. Their input was not traced to its end.
- `billed-shares-read` `minorOf` cuts: 12.345 is 12.34. The same design rule keeps such an amount out.
- The minus is still spoiled in copies that stand. Behind a guard: `heldAmount` in surface-runtime, ordered-for, clearing-relief, stock-numbers. Not traced: ledger-capability-executor, hosted-card, settlement-capability-executor, rate-price-words, supplied-line-words, buying-orders, web monthly-books.
- If an agreed amount ever stops the press (claim 4), the person reads the general “Save unavailable” sentence, not which amount it is.
- `figure-text`, `void-asks`, `ordered-for`, `approval-steps`: they group other text too.
- For a second cut, as other branches change them: billing-generate, rate-price-words, my-result, docgen-bill, companies-together, and the files the orchestrator named on 30 December 2026.

## Gates

On this laptop: `money-text` and `bill-rules` tests; the 50 unit test files that name a changed file of claim 2 (595 green, before claims 3 and 4); types of the changed files with all they import; lint, format, boundaries; three controls red and restored; 9,032 older control texts still found.
Red here and not by this packet: `pause-rent-amounts` test 20, also on b8ffbb94cf (the quote digest holds the time zone data of the machine; green on GitHub), and `repository-hygiene` test 19 (another session had a test database running).
**Not run:** PostgreSQL, compiler, integration and browser suites, and the whole type check. They run on GitHub in the full run of BATCH-296.

## Read

One fresh independent read of b8ffbb94cf..d1dac5e5c1: ACCEPT, no musts, seven shoulds. Six are answered in this record and in the two spellings added to the listing check after it; the seventh, a sentence that names the deposit, is left. The commit title of e28b628cf8 counts files, not helpers.

The orchestrator then read the two changes of behaviour, the new helpers and the two later commits: one point. Since 353e9ec1f9 an empty agreed amount stopped the press, where it had been 0; that is put right, seen red first. `cents` of return-credit-plan stops on an empty text too, but it always did, so it is left.
