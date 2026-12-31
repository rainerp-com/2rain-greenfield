# FORMULAS-1: the functions people know from Excel, in every formula

Status: BUILT
CI tier: pull request
Branch `packet/FORMULAS-1` on `packet/BATCH-286` 0d9effdda6. No migration, no new package, no new kind of change. The design as it was read: this file at 0958df9c45.

**RULE ZERO.** The one block that exists is widened: a formula in Customize, its one language (`formula-text.ts`) and its one evaluator (`evaluateDerivedField`). It works on any record type; a company types, changes and takes it off in Customize, or the assistant drafts it. No code knows a type or a field; every test stands on made-up types.

## The read of the code (REVISE at 7713ed0dd7), and what became of each point
| | Cure | Test, red on the old code |
|---|---|---|
| **M1** TODAY without the day | `compiledApprovalAmount` refuses an amount that asks TODAY, itself or through a value it reads, and Customize does not offer it; `runningOf` has the page's day; `evaluateDerivedField` throws where a formula asks TODAY and no day was given | `approve-by-amount`; `clocks-fabrication` on PostgreSQL (2.75 where 5.50 is right); `formula-functions` |
| **M2** a text as a new value | up to 400 letters where it gives a text, and only there; and a rounding inside such a value is no longer refused for having "no places" | `formula-rule` (401 letters, 39 digits refused); `formula-clicks`: tried, approved, live and read on the page |
| **M3** rounded before it is used | an average, a division and a whole power inside a function, a condition typed from now on or a rounding are exact fractions (`exact-fraction.ts`) until the one rounding. INT counts as a rounding. A root, or a power with a broken exponent, right under a rounding is worked out straight to its places; deeper it is refused with the sentence that stands | the five examples of the review with their right answers, and 29 more, in `formula-functions`; what is refused and what is made in `formula-rule` |

**Chosen with M3:** the same goes for ROUND, not only for INT, ROUNDUP and ROUNDDOWN: `ROUND([Revenue] / [Cost] * 100, 2)` was refused before and is now exact. `divide(a, b, 4)` under a rounding stays refused: it was asked to round first. The old test keeps that refusal and one beside it has the exact answer. No formula that stands changes: only what was refused, or is new, holds a fraction.

**Small points:** 1 a paper refuses a figure that asks TODAY. 2 texts, yes/no and choices of a linked record are offered to a rule only. 3 `DAYS(end, start)`, also where it is printed. 4 said beside AVERAGE. 5 a new formula's figure that is too large leaves its place empty, "A number in it is too large."; a plain total keeps its refusal. 6 `-5%` works. 7 the sample has the company's day. 8 a design that keeps the typed text names the reader number too.

## The second read (REVISE at 913eb5644a): one limit for the exact fraction
- **The limit.** No exact number has more than about 4,000 digits above or below the line (`exact-fraction.ts`). A sum, difference, product or division sees it from the lengths, BEFORE it makes the large number; beyond it the answer is "A number in it is too large.", which IFERROR puts right as any other. What shortens away does not count: a loan over 360 months at 4.99 % is exact to the cent. A priced line adds up by the same limit.
- **The exponent of a broken power** is cut to 36 places where it has more. One that is short as a fraction stays exact (`8 ^ (1/3)` is 2). An exponent of more than 38 digits before the point is too large.
- **Time.** Of the first example (the sum) 16 parts took 44 seconds on the old code and 32 more than a minute; 140 parts, all that 2,000 letters hold, now take 0.3. Of the second (`2 ^ (1.0003 ^ 800)`) one took 0.35 seconds, and 96 in one formula now stay under one. The limit alone left 3 seconds, so the shortening of a fraction is worked out faster too (Lehmer's way), tried against Euclid's.
- **Tests** in `formula-functions`: each of the two examples under a second, the four ways to work out, the loan, the shortening. `line-totals-s1-subtract`, an older control, points at the line of today.
- **Small point 1**: under Limits. **Small point 2**: the patch for BULK-1 now refuses there what a calculated field refuses, in the same sentence.

## Grants
None: no function, login, right or table is new. The sample's day is read by the function and login that the record page reads it with. The kinds that carry a formula may be opened there; what this packet adds to them is closed since batch 290 (migration 0415).

## What a company can do now
- **Type what it knows from Excel**, in any case, with comma or semicolon between: 50 functions, the list stands under "Functions" in the form. What was typed is shown again as typed; after a rename, the names of today.
- **Fill** a number, a date, a text, a yes/no or a choice (by the name of its option).
- **"A new value (worked out when somebody looks)"**: the place on a record where TODAY works, in the company's day. It needs no total any more. In a saved field TODAY is refused in one sentence that says where it works.
- **A rule with a formula** (Customize, "Add validation"): a record is saved only where the formula answers yes. Two examples may be given, one that passes and one that is refused; it goes live only where they do what they say.
- The assistant writes the same formulas as text; its first call did not grow.

## How it answers
- **Exact.** Whole numbers inside, no floating point, one rounding at the end. A root or a broken power that does not end carries twelve places more than its field inside a larger formula.
- **Empty.** `+` with an empty number stays empty, as it was; the tick "Empty numbers count as 0." changes that for one formula. SUM leaves empty ones out. A condition on an empty value answers "no" in a formula typed from now on; a formula that stands keeps its value.
- **Wrong** (divided by nothing, a text that is no number): empty, never nought. The record page says "Cannot be worked out. It divides by nothing." to whoever may see all it reads.
- **Texts** are compared without regard to capitals. FIND, and SUMIF, COUNTIF and their like (the database asks those), do look at capitals; the list of functions says so.

## Done when
1. **50 names, three cases each** (`test/helpers/formula-table.ts`): in the evaluator (`test/unit/formula-functions.test.ts`); in calculated fields on eight made-up types on PostgreSQL (`test/postgres/formula-functions.test.ts`), which also shows that a hidden value is not told by a formula and that a second company has nothing; in a rule, the 41 that need no other records (`test/unit/formula-rule.test.ts`).
2. **In a bulk change: on PostgreSQL, but not in this branch.** Tried on BULK-1 at cc67407b22 with this packet's changes laid over it: 41 names, three cases each, through the preview, the yes and the real gateway (`bulk-formulas`), and BULK-1's own unit file. `docs/design-notes/FORMULAS-1-bulk-change.patch` now holds all of it: `bulk-change.ts`, `bulk-jobs.ts` (one day of the company for the whole job; what went wrong in words) and both tests. It applies to BULK-1 as it is.
3. **By hand in Customize, in a browser**: full name from two texts, "Overdue" as yes/no, end of month plus 30 days, TODAY refused in a saved field, a text that asks TODAY, and a division by nothing on the page (`test/postgres/formula-clicks.test.ts`).
4. **Every formula of the repository** (140 in 75 files, 40 rows each), the old evaluator against the new: the same to the last digit (`test/unit/formula-before-after.test.ts`).
5. **10,000 records** worked out, the evaluator alone: a product of two fields 16 ms before and 25 ms now, a discount 36 and 52, an if 31 and 51 (the middle of thirteen runs); INT of a division 53, an average times a number 64. At most two thousandths of a millisecond more for each record. With the limit: as before it, within what one run differs from the next; an average up to three thousandths more. Far below a record's read and its save.

## Controls
Six, for amounts and approvals, red and restored (`test/evidence/FORMULAS-1.expected-red.json`). Pointed at a line that moved and run red again: `old-formula-keeps-its-value`, `quotient-inside-a-rounded-calculation-refused`. Taken out earlier, their tests stay: `line-totals-s1-depth`, `totals-shown-assistant-same-change`.

## At the join
- **BULK-1**: apply the patch above; `parseTerm` keeps BULK-1's `export` and `depth = 0`. Its test takes shard 857, provisional.
- TOTALS-RULE-1 and TOTALS-LINE-1 were not final (or had a cure to come) and are not merged; both touch `line-totals.ts` and Customize.
- The reader number 299 and the shards 855 and 856 are provisional.

## Limits
- A root, or a power whose exponent is no whole number, never ends: right under a rounding it is worked out to twenty places more than are kept, and a whole power of more than 4,000 digits likewise.
- A new figure that is too large is empty. Another new formula that asks about it answers "no" and gives its other branch, without a word; only beyond 10^36.
- A standing formula cannot be changed in Customize today, only added; so the sentence "an empty value now counts as no" has no review to stand in. The assistant is told to say it.
- Conditions of buttons, workflows and lists, and report columns, take no formula of their own: they read a field that a formula fills.
- The page does not say why a value is empty when the formula reads a linked record, a total or today: that needs more than the page's own read (one read more for each such record).
- Two steps along links are refused; the sentence points to a calculated field on the linked record.
- Prices collected from other records stay numbers only.
- The assistant's short catalog line does not name texts and yes/no; it says "a value the system computes".

## Not checked
- The full run on GitHub. Ran here in the second round: the 113 unit files that name formulas, calculated fields or prices, all green; on PostgreSQL `formula-functions`, `formula-clicks`, `totals-shown` and `return-credit-discount`; with BULK-1 at cc67407b22 `bulk-formulas` (11 of 11, on PostgreSQL) and its two unit files (13 of 13); types of the whole project, lint, `regen-shared --check`, `check-expected-red`, and `line-totals-s1-subtract` red and restored. After these only a short way for short numbers was added in `exact-fraction.ts`: six unit files (104 tests), types and lint again, PostgreSQL not. The types of the PostgreSQL test in the patch were not checked alone. The round before ran 293 unit files and `clocks-fabrication`, `universal-calculations`, `line-totals-derive-and-total` and `staff-customize-page`. `check-records.sh` needs the whole history, which this machine does not hold.
- No live assistant: its words are tried with a written answer.
- Red here for the machine alone, not for the packet: tests that need a real Docker or a user that is not root (`dependency-boundaries`, `test-lock-observability`, one of `repository-hygiene`). The check of the language coverage wants the marks of a full run and was not run to its end.

## Test it yourself
Customize, "Write a formula", choose a type of your own. Fill a text field with `CONCAT([First name]; " "; [Last name])`. Then choose "A new value (worked out when somebody looks)", call it Overdue and type `[Back by] < TODAY()`. Approve, make it live, open a record. Divide a number by a field that holds 0: the page says why it is empty.
