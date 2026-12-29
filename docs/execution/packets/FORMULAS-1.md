# FORMULAS-1: the functions people know from Excel, in every formula

Status: DESIGN
CI tier: pull request
Branch `packet/FORMULAS-1` from `packet/BATCH-286` 20055a1c5b. No migration. No new package. No new kind of change.

**RULE ZERO. Which blocks make this, and can a company build the same without us?** The one that exists: a formula in Customize (`addDerivedValue`), its one language (`formula-text.ts`) and one evaluator (`evaluateDerivedField`). Both are widened. Yes: on any record type, typed, changed and taken off in Customize or drafted by the assistant.

## Grants
None: no function, login, right or table is new.

## What is widened
1. **The language.** Beside numbers and dates a formula takes and gives text, yes/no and choices. Few new terms: a named function with its values (`call`), several cases (`choose`), a condition as a yes/no value (`test`), and written text, yes/no and dates. Conditions also know "not" and "this yes/no is yes". Everything that stands keeps its shape and its bytes.
2. **What is typed.** Names in any case, comma or semicolon between, a leading `=`, `"text"`, `&`, `^`, a date `+ 30`. With semicolons `1,5` is one and a half. What was typed is kept beside the term and shown again, as long as it still reads to the same term; after a rename the names of today are shown.
3. **What it fills.** Stored fields: a number, amount, quantity, date, date with time, and now text, yes/no and a choice (by its label; an answer that is no option leaves it empty).
4. **The value worked out at the look** (`derivedTotals`, shown on the page and in the list) takes the same language, gives each of these kinds, no longer needs a total, and is the one place of a record where TODAY works.
5. **Rules and conditions** (`ValidationPredicate`: when/then, a rule on an action, conditions of buttons and workflows) take a formula where they take a field today: one new operand, worked out by the same evaluator over what the rule may read anyway.
6. **Bulk changes** (BULK-1) read `parseTerm` and the evaluator and have the functions once it is merged. **Reports** have no formula of their own today; a report column is a calculated field, so it shows the new kinds as fields.

## Rules
- **Exact.** Whole-number arithmetic everywhere, no floating point. SQRT, AVERAGE and POWER with a fraction or below nothing are rounded half up to the places of the field; inside a larger formula they carry twelve more places and the field rounds once. Customize says so under the result.
- **Empty.** Text joins without the empty part. SUM and AVERAGE of values leave empty ones out. ISBLANK tells it; `= ""` means the same. A condition on an empty value is "no" (see question 2).
- **Error.** Dividing by nothing, a text that is no number, a root of a minus, a text not found: the field stays empty, and the result in Customize says why in one sentence. IFERROR gives another value; an empty value is no error.
- **TODAY.** In a stored field, and in a bulk change: refused: "A saved value does not change by itself overnight, so TODAY cannot stand in it. Use it in a value that is worked out when somebody looks, or in a rule." The day is the company's.
- **Where ours differs from Excel, said in the list of functions:** DAYS keeps today's order (start, end). Text is compared letter by letter, also capitals. MIN and MAX with an empty value are empty, as today. INDEX/MATCH and XLOOKUP find in the records that link here; if several fit with different values, the answer is empty with a sentence. VLOOKUP takes the same three parts, no column number.
- **Depth.** Four levels as today; a function inside counts a quarter of one, and the cases of IFS and SWITCH lie side by side.

## What a person reads and presses
Customize, "Calculated value": choose the field (now also text, yes/no, choice, date), type, "Check with these values": the result or the sentence; "Draft". Refusals name the function and the kinds: "LEFT takes a text and a whole number." / "“Open” is a choice; compare it with one of its options." / "“foo” is not a function." with the nearest names.

## Two at once, once only, undo, a changed design
Nothing new: a stored value is worked out in the write that changes what it reads, under the locks of today. Undo of the design is that of every change. A field a formula reads is named by the design check as today, so a rename or a removal finds it.

## Rights and companies
A value read by a formula is read as today: hidden for this person, the result is hidden; the exposure check of linked values holds for each new kind. Another company's records are never read.

## Stored
In the design: the term, and `typed` (at most 2,000 letters). In a record: the value alone. One new reader number (provisional) for a design that uses any of it, so that an older server refuses it instead of guessing.

## Cost on 10,000 records
Numbers go the same way through the evaluator as today; the new kinds are one more case of the same switch. Measured before and after.

## Left out, and why
Two steps along links: a stored value locks the linked record and is worked out again when that changes; a second step means a second lock order and a search through two tables at each write. A calculated field on the linked record gives the same. FIRST of several, regular expressions, month names in other languages, INDEX by a value of this record (a total's condition compares with a fixed value today).

## Questions for the reader (I go on with the default)
1. The order says "nothing plus five is five as today". **It is not so today:** `[A] + 5` with A empty is empty, unless the draft says "empty counts as 0" (`absentAs`), which only the assistant can. Default: `+` stays; SUM([A], 5) is five; and the form gets the tick "Empty numbers count as 0".
2. A standing test says "an empty margin is never a silent 0": `if([Margin] > 0, [Margin] * [Rate], 0)` with no margin is empty, not 0. So "a condition on an empty value is no" cannot hold there. Default: where the answer is a **number**, a comparison of an empty number or date leaves it empty, as today; where the answer is a text, yes/no, choice or date, and for every comparison of a text, choice or yes/no, empty is "no". So a missing price never becomes nought in silence, and "overdue" with no date is "no".
3. A rule is tried out before it goes live with an example it accepts and one it refuses. For a formula the examples come from the values written in it. Default: where none is found, Customize refuses the rule and says so.

## Done when
Table test of the 50 names, three cases each, in a calculated field, a rule and a bulk change of a made-up type; by hand once in Customize; every formula of the repository, old evaluator against new; 10,000 records timed.
