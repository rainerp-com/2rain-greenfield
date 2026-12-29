Verdict: ACCEPT
dd472256390e45967ef570c1ef2b5c25c70b1695

The difference 913eb5644a..dd47225639 and the record, read with git; nothing was run. No musts: the one of the second read is cured.

## Asked

- **Before the number is made?** Yes, in a sum, difference, product, exact division, average, MOD, a priced line, and SUM over values: the lengths are looked at first (`fits`), and only then is anything multiplied. A whole power counts its digits first. The exponent of a broken power is cut to 36 places before the long work starts. One way in is not under the limit, see small point 1; it cannot hold up the server.
- **What comes from outside** is short: a field or a total of lines from the database has at most 38 digits, VALUE takes at most 38 and 18, a typed number is no longer than the formula. A stored formula is read by the same evaluator, so it meets the same limit.
- **Program and database.** The formula is worked out in one place only, the program. The database adds up lines and compares conditions, and works out no formula, so there is no second limit that could differ.
- **An ordinary sum of a business.** Averages, percentages, prices, and one loan over 360 months do not come near it: at 4.99 % the power has about 1,830 digits, and what is long shortens away before it is counted. It can be met by two loans of 360 months with unlike rates of five decimals in ONE formula, written with a power of minus 360: about 2,190 digits each, together over 4,000. The person then finds the value empty, in the form and on the page "A number in it is too large."; never a wrong figure. IFERROR catches it. Two values instead of one put it right.
- **Did a right figure change?** I found none. Adding, subtracting and multiplying of standing formulas now go through the shared functions and give the same digits. The gross of a priced line is the same fraction, only written less short; the one rounding does not see that. The new way to shorten a fraction only swaps and takes away, so what two numbers share stays the same; it is tried against the plain way on 2,000 pairs, and on the pair with the most steps. A third as an exponent is still a third.
- **The older control** (`line-totals-s1-subtract`): the same claim, the same test, 8.75. The line it changes is the one that subtracts today; with the change it adds, so the test goes red for the reason it names. Every control on the changed files still finds its line exactly once.
- **Bulk change.** The patch refuses there what a calculated field refuses, in the same sentence, with a unit test and one on PostgreSQL. Where it cannot tell that an exponent is whole it refuses, the safe side. Its green run is the lane's word; it runs again at the join.
- **Time.** The two examples have tests under a second. The times in the record are the lane's.

## Small points

1. A division that is rounded where it stands (`exactQuotient`, outside a function or a rounding) does not ask the limit: `1/0.003^1300/0.003^1300/...` grows by about 3,300 digits with each part. It grows in a straight line and shortens nothing, so by my estimate 2,000 letters cost about a second at most, and only in the sample: a saved formula has at most four levels. Ask `fits` there too when that file is next open.
2. "A number in it is too large." is not quite what happened to the two loans: the number is too long, not large. "... too large or too long to work out exactly" would tell the person more.
3. The last step (the short way for short numbers) ran on unit files only, as the record says. The full run covers PostgreSQL.
