Verdict: REVISE
913eb5644a83bff21f073ea7a679296b2612fef4

The difference 7713ed0dd7..913eb5644a alone, read with git; nothing was run. The three musts of the first read are cured. The cure of the third brings one new must, small to mend.

## Must

**1. The exact fraction has no limit, so one short formula can hold up the server for everybody.**
Seen: `fractionOf`, `plus` and `dividedBy` (`exact-fraction.ts`) shorten by the greatest common divisor and keep whatever is left. The only bound is inside `toThePower`: 4,000 digits for ONE whole power. Before this round every power, root and average was cut to at most 36 places, so nothing could pile up. The 76 digits of the binder count declared places, not the fraction, and the sample in the form does not ask the binder at all.
Example, a sum: `SUM(1/0.997^1333; 1/0.991^1333; ...)`, sums of 16 inside sums of 16. Each part has about 3,600 digits below the line and shares nothing with the next. A formula of 2,000 letters holds about 140 of them, so about 500,000 digits. The last shortening alone is about a million divisions of numbers that long. By my estimate the whole takes minutes; 16 parts take about a second or two. Not measured.
Example, an exponent: `2 ^ (1.0003 ^ 800)`. The exponent now keeps its 3,200 digits, and `toThePower` works with as many places as the exponent has digits: thousands of steps on numbers of over 3,000 digits, for 16 letters.
Harm: the evaluator runs in one go, so nobody else on that server process, of any company, is answered meanwhile. "Check with samples" is enough, before anybody approves. Once live it comes back at every save or page.
Ordinary formulas are far from it: an average of 16 values divides by at most 16, and a sum over 10,000 lines is one decimal from the database, divided once by its count.
Cure: one limit where a fraction is made (say 4,000 digits above or below the line), and beyond it the answer that exists, "A number in it is too large."; the exponent of a power that is not whole cut to 36 places, as it was. One test for each of the two examples, with a time limit.

## Asked, and in order

- **Must 1 of the first read (TODAY).** An approval refuses an amount that asks TODAY, itself or through a value it reads, and it is not offered. The running clock has the day (tested on PostgreSQL, 5.50).
- **Callers without a day.** None is left that closes a page. The page's get asks for the day whenever one of its values needs it; the approval works out only its own values, which cannot ask TODAY; a rule without a day is refused as unreadable; the sentence "Cannot be worked out" and the sample catch it; saved fields, priced lines and collected prices cannot hold TODAY.
- **Must 2 (a text).** 400 letters where it gives a text, 38 digits for all else; tried in the form, approved, live and read on the page.
- **Must 3 (rounding).** The five examples stand in the tests with the right answers: 5,016.67 twice, 1, 30.01, 0.05. By hand they follow from the code. INT counts as a rounding. A root or a broken power is worked out straight to the places of the rounding around it, on the right side of a half; deeper it is refused with the sentence. `divide(a, b, 4)` under a rounding stays refused, rightly.
- **Formulas that stand.** The same. A fraction is kept only where a division declares 18 places inside a function, a new condition or a rounding; under a rounding that was refused before, for saved fields and for values at the look alike. The comparison now leaves out terms that say something new; those could not stand before, so nothing is hidden by it. It counts 140 formulas.
- **DAYS**, end first: the kept formula holds "from" and "to", so no value changes; only its printed order does. No text with the old order is left.
- **Papers** refuse TODAY, also through another figure.
- **Bulk change.** The patch now fixes one day for the whole job, says why a value cannot be worked out, and holds a PostgreSQL test through preview, yes and the real gateway: every case of the table that needs no other records, two records with different values, and nothing written where it goes wrong. By reading it tests what it says; its green run is the lane's word, and it runs again at the join.
- **Controls.** The four new ones are about amounts and approvals and go red for what they say.

## Small points

1. A new figure that is too large is now empty, and another new formula that asks about it answers "no" and gives its other branch without a word. Only beyond 10^36, so no more than a sentence in the record.
2. In a bulk change `ROUND(SQRT(x) * 3; 2)` is let through though a field refuses it. The record says so; better the same check there at the join.
