Verdict: REVISE
7713ed0dd741da90d5d904174a8c0e436553da6f

Read only (no test was run, nothing was changed). Three musts, each a short cure. The language itself, the old formulas and the rights hold.

## Musts

**1. An approval by amount works out a TODAY formula without the day, so it can ask too few people.**
Seen: `readApprovalAmount` (`module-runtime-interpreter.ts`, near 11357) calls `withRollups` without the fifth value, the company's day. Only the page's own read gives it (near 19947). Without it TODAY is empty, and a comparison with an empty value answers "no". `compiledApprovalAmount` (`approval-amount.ts`) lets such a value through, because TODAY is not among the fields a formula reads.
Example: a new value "To approve" = `IF([Due] < TODAY(); [Total] * 2; [Total])`, [Total] being the sum of the record's own lines, 10,000.00, and the record is late. The page shows 20,000.00. The approval goes by 10,000.00. With a step from 15,000.00 on, nobody is asked.
The same gap in `runningOf` (near 28091): while a clock runs, the page's figure "with the running time" is worked out without the day and takes the other branch.
Cure: refuse in `compiledApprovalAmount` every amount that asks TODAY, itself or through a value it reads. The reason is the one that stands there already: it can change after somebody said yes. Give `runningOf` the day. Let `evaluateDerivedField` throw where a formula asks TODAY and no day was given, instead of reading it as empty: then no later caller can forget it in silence. One test each.

**2. A "new value" that gives a text can never be made.**
Seen: `apply/derived-value.ts` writes `precision: 400` for a text (`MAXIMUM_SHOWN_TEXT`), but the design's own schema allows at most 38 (`line-totals-schema.ts`, `derivedTotal.precision`, `max(38)`; the comment beside `gives` still says "fixed 1 and 0"). The design is refused for a number nobody typed.
Example: new value "State" = `IF([Back by] < TODAY(); "late"; "")`. This is almost word for word the example the assistant is given. The form accepts it and its sample works; the design does not.
Not caught, because every value worked out at the look in the table and in the browser test is a number or a yes/no.
Cure: allow up to 400 there where `gives` is a text (and only there), and test one text value through Customize, the release and the page.

**3. Some amounts are rounded before they are used, and the answer is off without a word.**
The program has a rule for this: a rounding is applied once, and a division elsewhere under a ROUND is refused with a sentence (`roundsAQuotientTwice`). Three new ways go around it.
 a. AVERAGE and AVERAGEIF over the records of a collection become a plain division, which inside a larger formula keeps only the places of the value it fills (more only beside a written 10, 100 and so on). Lines priced 1.00, 1.00 and 1.01, [Quantity] 5,000: `AVERAGE([Lines].[Price]) * [Quantity]` in a value with 2 places gives 5,000.00; right is 5,016.67. `AVERAGE([A]; [B]; [C]) * [Quantity]` over the same three numbers gives 5,016.67, since that one carries twelve places more. One name, two answers.
 b. INT is not looked at by that check. `INT([Cases] / 12 * 3)` with 4 cases gives 0; right, and in Excel, is 1 (0.333333333333333333 x 3 is just below 1, then cut off). ROUNDDOWN of the same is refused, as it should be.
 c. ROUNDUP and ROUNDDOWN over an average, a root or a power inside a sum. `ROUNDDOWN(AVERAGE([A]; [B]; [C]) * 3; 2)` with 10.00, 10.00 and 10.01 gives 30.00; right is 30.01. `ROUNDUP(...)` with 0.01, 0.01 and 0.03 gives 0.06; right is 0.05.
Cure: (a) let an average over records keep the places the other average keeps. (b, c) count INT as a rounding in `roundsAQuotientTwice`, and a root, an average or a power as a division there, so that they get the sentence that stands. Directly under the rounding (`INT([Hours] / 8)`) the division stays allowed. An average, a root or a power directly under one must be worked out straight to those places, or be refused too.

## Asked, and in order

- **Formulas that stand.** The comparison is real: the old evaluator is a copy, and 138 written formulas run over zero, negative, many places, very large and empty numbers, month ends and a leap day. By reading, the paths for old terms are the same: an old IF stays empty on an empty value, and the least, greatest, round and divide paths are untouched. New keys appear only where something new is said, so old designs keep their bytes. The comparison does not cover dates with a time, "empty counts as 0", or places other than 2; reading found no difference there.
- **Rounding and size.** Whole numbers throughout; half away from zero, half even only where chosen; roots and powers carry enough places. Unary minus before ^ goes as in Excel (`-[A]^2` is the square of -A).
- **Rights.** A value that reads a hidden field, also inside a function, is withheld with it. The sentence "Cannot be worked out" is told only where the page holds every value read. A role cannot be kept from a field that a save rule reads: the release refuses that pair, so a formula rule opens no new way to ask step by step. Linked fields go through the same check as before. A second company is tested.
- **Saved against the day.** TODAY in a saved field is refused by the binder, not only by the form. Rules and pages use the same company day.
- **Load.** 2,000 letters, 16 values, 24 cases, texts of 10,000 letters and powers of about 4,000 digits are bounded. No typed text reaches SQL as text. The patterns do not run away.
- **Bulk change.** The patch uses the one evaluator and refuses TODAY without a day. It is still owed on PostgreSQL.
- **Controls.** The two new ones go red for what they say. Two older ones were taken out, not three (nesting depth, where the assistant shows a total); neither is about money, stock, rights or companies, and their tests stay. Rule zero is kept.

## Small points

1. A paper may print a value that asks TODAY, while other figures "a paper could not tell later whether it changed" are refused. Refuse it there too, or say so.
2. The list of fields offers texts, yes/no and choices of a linked record or the header (`[Customer].[Name]`), but a saved field refuses them. Leave them out for a saved field, or name it under Limits.
3. `DAYS(start, end)` is the other way round than in Excel (end first), so a person who types it as in Excel gets a minus. Say so beside the name.
4. AVERAGE over lines is empty as soon as one line has no amount; Excel leaves that line out. The help says only "leave empty values out". Say the difference.
5. A POWER at the look between 10^36 and 10^38 does not fit a new value with 2 places, and then the whole record page fails to open. Leave it empty with "too large".
6. `-5%` is refused although `5%` works.
7. The sample in the form uses the day of universal time, not the company's.
8. A design that only keeps the typed text (`typed`) carries no reader number.
