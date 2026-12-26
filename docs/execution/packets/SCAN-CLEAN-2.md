# SCAN-CLEAN-2: the rest of code scanning's open findings on main

Status: BUILDING
CI tier: pending full

Base `packet/BATCH-274` (610cd3762), with SCAN-CLEAN-1 in it. No migration, grant, message or product id changes.

## Exists and is reused
`canonical-model/src/linear-text.ts` (`withoutTrailing`); `test/helpers/visible-text.ts` (one-pass tag and entity reader).
Already cured in this base: the trims in `buying-orders.ts`, `docgen-capability-executor.ts`, `open-item-capability-executor.ts`,
and `validateMutationInput` (`enteredDecimal`, BATCH-273, with its timed test).

## Changes
- `line-words.ts` `FIELD_ID`: a long run of letters is read once, not once from every letter.
- `taken-billing-words.ts` `plainDecimal`: `withoutTrailing`, same results.
- `test/helpers/visible-text.ts`: adds `pageText` and `bodyRows`; the other test files use these or `withoutTags`.
- Two tests compare a sentence with `includes` instead of a pattern built from a value; `workflow-host` quotes a constant plainly.

## Left as it is (one line each in the final record)
Cookies (4), SHA-1 stored name (1), `evidence.yml` (6, nothing in `.github` is touched). No questions for the owner.
