# SCAN-CLEAN-2: the rest of code scanning's open findings on main

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51982220225

Base `packet/BATCH-274` (610cd3762), with SCAN-CLEAN-1 in it. No migration, grant, message or product id changes.
The alert list answers 403 here; the places come from the CodeQL notes on pull requests #340 to #375 and add up to the brief's 38.

## Exists and is reused
`canonical-model/src/linear-text.ts` (`withoutTrailing`); `test/helpers/visible-text.ts` (one-pass tag and entity reader).
Already cured in the base: the trims in `buying-orders.ts`, `docgen-capability-executor.ts`, `open-item-capability-executor.ts`,
and `validateMutationInput` (`enteredDecimal`, BATCH-273, with its timed test).

## Changed, red first (old timings in this sandbox)
| Place | Real? | Cure |
|---|---|---|
| `line-words.ts` `FIELD_ID` | yes: a company's own design text; 100,000 letters took 11.7 s | a run of letters is read once |
| `taken-billing-words.ts` `plainDecimal` | only for a very long decimal (stored amounts are bounded); 200,000 zeros took 28 s | `withoutTrailing` |
| `staff-reversal-by-hand.test.ts` row expression | test only; 28 unclosed cells took 10 s | `bodyRows`, one pass |
| 3 page helpers, `step-posting-world`, 6 test files (tags, double decoding) | test only; escaped text could read back decoded twice | `pageText`, `visibleText`, `withoutTags` |
| `bill-stages`, `document-numbering` patterns built from a value | test only | compared as text |
| `workflow-host` | test only | a constant quoted plainly |
| `visible-text.test.ts` comparison | no: it is the old rule, kept to compare with | same result with `split` |
| After the review: `canonicalDecimal` (`control-semantics`, a posted decimal field), `plainDecimal` (`stock-numbers`, a typed lot quantity), `literal` (`formula-text`), `canonicalDecimal` (inventory posting, a line quantity) | yes for the first: 65,000 zeros held the server 1.7 to 3.5 s; the others have the same shape (a formula is also capped at 2,000 characters) | `withoutTrailing`, the same result for every text; one timed test each, red at about 1.6 s |

Bounded text, left: the other `/0+$/u` trims were not swept here; the four the review found bounded only by the 64 KiB request cap are cured above.

## Left as they are
- Cookies (4, `contact-http`, `staff-erp-transport`, `staff-identity-http`): the browser must send back the value as stored; `__Host-`, Secure, HttpOnly, SameSite=Lax. Any change would change sessions.
- SHA-1 in `uuidV5` (`linked-step-runner`): a stored name, fixed by UUID version 5, not a secret; changing it would change stored request keys.
- `evidence.yml` cache (6): see below. Nothing in `.github` is touched.

## For the orchestrator: `evidence.yml`
A dispatched run uses the cache scope of the ref it was dispatched from (usually main) but checks out and runs `inputs.ref`.
Code from that ref (install, build, tests) could write to that scope, which later runs read (the one cache user is
`.github/actions/install-chromium`). Only people with write access can dispatch; labelled pull-request runs stay in their own scope.
Smallest cure: in `select-controls`, `snapshot-dispatch` and `select-files`, refuse a dispatch whose resolved commit is not
`$GITHUB_SHA`, and dispatch with `gh workflow run evidence.yml --ref <branch>`, so the scope is the branch's own.
Whether the scan then stops reporting it is not verified.

## Gates
- Review: ACCEPT at 25f983030 (`claude/review-SCAN-CLEAN-2`). The four places it filed were cured after it and are not reviewed.
- After them, Node 22.22.2: `tsc --noEmit` 0 errors; `eslint .` clean; `regen-shared --check` current; `expected-red validate` OK.
- Unit: 7,135 tests, all pass (`record-import-task` wants a clean tree, so it was run again after the commit). Integration: 480 pass, 2 skipped.
- Architecture: 449 of 455. Not runnable here: the fake Docker has no `ps` (`matrix pre-lock guard sweeps a planted stale PostgreSQL container`,
  `matrix pre-lock guard does not touch a concurrent lane container`, `matrix refuses to start when a recent planted container remains after lock acquisition`,
  `matrix lock and legacy-process waits fail busy at their bounded deadline`) and the sandbox runs as root (`the matrix refuses to run when it cannot record its lease`,
  `the wrapper refuses when it cannot record its own lease`).
- PostgreSQL 16, around the four files: 20 files (inventory, posting, stock tracking, formulas, calculations, request view), 150 pass, 0 fail or skip.
- Before the review (25f983030): the 34 PostgreSQL files that were changed or use a changed helper, 268 pass.
- No expected-red control: nothing here is in the five areas (owner's rules of 25 December). No older control changed.

## Not verified
- Full CI. The code scan was not rerun: whether it accepts the new forms is seen on the batch.

## Test it yourself
`node --import tsx --test test/unit/linear-text.test.ts test/unit/visible-text.test.ts`: all pass, including the long inputs.
In the app nothing should look different.
