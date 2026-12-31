Verdict: ACCEPT
aa7aa06fc5a5b25df35e6676ccd4b7fb66bc1719

The third read, with git only: the difference from 27f2175411 and what it touches. Nothing was run. The one must of the second read is cured in the code, with its case and its control. No must is left.

## Musts

None.

## Shoulds

1. The refusal says "by a credit that names no line" (`paid-amount.ts`, the sentence of `loose`). A credit of the lines of another bill does name a line, so whoever looks for it finds a credit note with one. "By a credit that names no line of them" is true for both. Only words; it can go with the join, with the tests that quote it.

## What holds

- **The must.** `usesOn` counts a use as a credit of lines only where its note, in the same tenant and environment, names the very bill it is used on. Any other use is `loose`, so `settled` is false and the strict way holds. In the case of the second read (two visits of 100.00, a credit of 100.00 of an older bill, 100.00 paid) each visit now has 100.00 less 100.00 for the other: neither goes.
- **It is enough.** The database refuses a credit whose lines are not lines of the bill its note names (`creditLineOfAnotherInvoice`, 0241), and that link is frozen once issued. So on a settled bill without `loose`, what credits took off by use is never more than what they took off its lines, and what its records can claim together is never more than the money received, but for the cent of rounding the record names.
- **Mixed cases, worked out by hand:** a credit of this bill used on another one, used half here and half there, and beside a credit of an older bill: one payment never carries two records.
- **What must not move does not.** The share takes `credited + loose` off, the same sum as before. Money received is counted as before. Held money reads only `money`.
- **The question itself:** the columns of the inner and the outer table cannot be mixed up; a note of another type of bill can never match; the link to the bill is a required one. No new lock is needed, for that link cannot change after the issue.
- **The tests.** The new case pays the rest and asks both visits. The old case, a credit on the line of another record, is unchanged and still goes through, so the cure does not refuse too much. The new control takes away exactly the new comparison and is red by the new case. All 17 control texts of the file stand once in the file they name, the moved ones too.
- **Should 1 is taken:** a workflow's proposal is refused at 499.99 and goes through at 500.00.
- **Should 2:** the reason in the record is right as far as I read it: a hold is issued from one source for its whole total.
- **RULE ZERO:** no type, page or trade is named. No migration, function, login, right, table or setting in this difference.

## For the join (BATCH-303)

What the first two reads say under "For the join" stays true. `usesOn` is not in 302 or 303 yet: take it whole as it stands here, with the alias `used` in both questions.

## For the owner

Nothing new. The lists of the first two reads stay.

## What I could not check

I ran nothing. That the new case was red on 27f2175411, and what was green in the sandbox, is what the record says.
