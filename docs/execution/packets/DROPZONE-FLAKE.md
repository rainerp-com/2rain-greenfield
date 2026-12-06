# DROPZONE-FLAKE — the composed dropzone spec's Enter step timed out intermittently

Status: BUILT
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/47692972556
CI tier (second run, same code): full https://github.com/rainerp-com/2rain-greenfield/actions/runs/47695757089

## Cause

The step "The tile is a real button: Enter opens the file picker" created a
one-shot `page.waitForEvent('filechooser')` and pressed Enter at once.
Playwright switches file-chooser interception on asynchronously when that
waiter is created, so the press could open a picker nobody was listening for,
and the step timed out. **The page was correct.** The runs that failed
(47674132035, 47679862195) were on a branch that does not touch
`surface-client.ts`.

Evidence it is the test, not the product (local Chromium, no database):

- A control page with no product code (a `hidden` button, `input.click()` on
  click, one-shot `waitForEvent` then Enter) failed 13 of 100.
- The same control with the waiter registered before navigation failed 0 of 100.
- The shipped script with the waiter registered first, two files blocks, the
  list answer delayed 0-42 ms so a redraw lands before, during or after the
  key: 0 of 240 failed on the unchanged script. The in-page log showed user
  activation live and the click reaching the file input in every failing run.
- Candidates checked and ruled out: focus restore order against the `hidden`
  toggle, a second render, a region replacement, activation lost after
  `focus()` (activation was true at the input click).

## Fix (test only; the product is unchanged)

`apps/web/test/browser/files-dropzone-journey.ts`: a persistent `filechooser`
listener is registered first and collects every picker. The step now holds the
list answer, reloads, presses Enter before the list answers, then releases the
list and presses Enter again, asserting the tile kept focus and both pickers
open (`isMultiple()` still asserted). Nothing the step asserted was weakened.
`files-dropzone-page.spec.ts` gains the same two-order step as a runnable
regression without the database.

## Evidence

- `files-dropzone-page.spec.ts` new step, `--repeat-each=20 --workers=1`: 20/20.
- tsc, eslint, prettier clean.
- The composed spec needs PostgreSQL, absent in this cloud lane, so it was not
  repeated 20 times locally. Full CI on the final code passed twice (the job
  failed 2 of 3 before).
