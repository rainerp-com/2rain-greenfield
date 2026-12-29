# FORMULAS-1: the functions people know from Excel, in every formula

Status: BUILT
CI tier: pull request
Branch `packet/FORMULAS-1` on `packet/BATCH-286` 0d9effdda6. No migration, no new package, no new kind of change. The design as it was read: this file at 0958df9c45.

**RULE ZERO.** The one block that exists is widened: a formula in Customize, its one language (`formula-text.ts`) and its one evaluator (`evaluateDerivedField`). It works on any record type; a company types, changes and takes it off in Customize, or the assistant drafts it. No code knows a type or a field; every test stands on made-up types.

## Grants
None: no function, login, right or table is new. The kinds that carry a formula are closed behind the real sign-in, as before.

## What a company can do now
- **Type what it knows from Excel**, in any case, with comma or semicolon between: 50 functions, the list stands under "Functions" in the form. What was typed is shown again as typed; after a rename, the names of today.
- **Fill** a number, a date, a text, a yes/no or a choice (by the name of its option).
- **"A new value (worked out when somebody looks)"**: the place on a record where TODAY works, in the company's day. It needs no total any more. In a saved field TODAY is refused in one sentence that says where it works.
- **A rule with a formula** (Customize, "Add validation"): a record is saved only where the formula answers yes. Two examples may be given, one that passes and one that is refused; it goes live only where they do what they say.
- The assistant writes the same formulas as text; its first call did not grow.

## How it answers
- **Exact.** Whole numbers inside, no floating point. A root, an average or a power with a fraction is rounded to the places of the field.
- **Empty.** `+` with an empty number stays empty, as it was; the tick "Empty numbers count as 0." changes that for one formula. SUM leaves empty ones out. A condition on an empty value answers "no" in a formula typed from now on; a formula that stands keeps its value.
- **Wrong** (divided by nothing, a text that is no number): empty, never nought. The record page says "Cannot be worked out. It divides by nothing." to whoever may see all it reads.
- **Texts** are compared without regard to capitals. FIND, and SUMIF, COUNTIF and their like (the database asks those), do look at capitals; the list of functions says so.

## Done when
1. **50 names, three cases each** (`test/helpers/formula-table.ts`): in the evaluator (`test/unit/formula-functions.test.ts`); in calculated fields on eight made-up types on PostgreSQL (`test/postgres/formula-functions.test.ts`), which also shows that a hidden value is not told by a formula and that a second company has nothing; in a rule, the 41 that need no other records (`test/unit/formula-rule.test.ts`).
2. **In a bulk change: proved, but not in this branch.** BULK-1 was final only at the end (cc67407b22), and its merge has 16 conflicts, 15 of them with batch 286 and not with this packet; it is left to the join. Its `bulk-change.ts` refuses a worked-out text, yes/no or choice. The change it needs, with the same table as its test, stands ready in `docs/design-notes/FORMULAS-1-bulk-change.patch`. Tried on BULK-1's file, the same in f64a552fbc and cc67407b22: 41 names, three cases each, green, and so are the five tests of that file that ask nothing else of BULK-1.
3. **By hand in Customize, in a browser**: full name from two texts, "Overdue" as yes/no, end of month plus 30 days, TODAY refused in a saved field, and a division by nothing on the page (`test/postgres/formula-clicks.test.ts`).
4. **Every formula of the repository** (138 in 72 files, 5,520 rows), the old evaluator against the new: the same to the last digit (`test/unit/formula-before-after.test.ts`).
5. **10,000 records** worked out, the evaluator alone: a product of two fields 22 ms before and 29 ms now, a discount 30 and 37, an if 27 and 36 (the middle of twelve runs on a busy machine). Under a thousandth of a millisecond more for each record, far below its read and its save.

## Controls
Two new, both for amounts, red and restored (`test/evidence/FORMULAS-1.expected-red.json`). Older ones that quoted a line that moved: pointed at it again and run red: `division-rounds-half-away`, `nested-quotient-keeps-the-multiplier-places`, `line-totals-s1-absent-as-operand`, `stored-half-even`. Taken out, as not about money, stock, rights or companies: `line-totals-s1-depth`, `totals-shown-assistant-same-change`. Their tests stay.

## At the join
- **BULK-1**: apply the patch above; give `bulkValueOf` the company's day, fixed once for the whole job, or TODAY is not worked out there. Its sentence "is no number and no date" for `notWorkedOut` must then say that the formula does not fit the field. `parseTerm` keeps BULK-1's `export` and `depth = 0`.
- TOTALS-RULE-1 and TOTALS-LINE-1 were not final (or had a cure to come) and are not merged; both touch `line-totals.ts` and Customize.
- The reader number 299 and the shards 855 and 856 are provisional.

## Limits
- A standing formula cannot be changed in Customize today, only added; so the sentence "an empty value now counts as no" has no review to stand in. The assistant is told to say it.
- Conditions of buttons, workflows and lists, and report columns, take no formula of their own: they read a field that a formula fills.
- The page does not say why a value is empty when the formula reads a linked record, a total or today: that needs more than the page's own read (one read more for each such record).
- Two steps along links are refused; the sentence points to a calculated field on the linked record.
- Prices collected from other records stay numbers only.
- The assistant's short catalog line does not name texts and yes/no; it says "a value the system computes".

## Not checked
- A bulk change on PostgreSQL with these formulas (see above): owed at the join.
- The full run on GitHub. Here ran: every unit file that reaches the changed code, 29 PostgreSQL files, types, lint, boundaries, the shipped design's own check.
- No live assistant: its words are tried with a written answer.
- Red here for the machine alone, not for the packet: tests that need a real Docker or a user that is not root (`dependency-boundaries`, `test-lock-observability`, one of `repository-hygiene`). The check of the language coverage wants the marks of a full run and was not run to its end.

## Test it yourself
Customize, "Write a formula", choose a type of your own. Fill a text field with `CONCAT([First name]; " "; [Last name])`. Then choose "A new value (worked out when somebody looks)", call it Overdue and type `[Back by] < TODAY()`. Approve, make it live, open a record. Divide a number by a field that holds 0: the page says why it is empty.
