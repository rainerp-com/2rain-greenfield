# BATCH-286-TESTS — the tests that still pressed what batch 286 moved

Status: IN PROGRESS
CI tier: pull request
Branch `packet/BATCH-286-TESTS` from `packet/BATCH-286` 540246786. Tests and test helpers only: part B of "THE FULL RUN IS RED" (run 52470684944) in the brief of BATCH-286.

**RULE ZERO.** Nothing of the program is changed or added; no page, list, form or button.

## Each red: what moved, why it was meant, what the test still proves
| Test | What moved, by which piece | What the test still proves | Here, on PostgreSQL 16 |
|---|---|---|---|
| `money-asks-void` (426) | BUTTON-ACTS-2 made "Mark as sent" a company's own button, so an invoice now has "Custom actions" inside "More", and the test opened the last menu it found: that inner one. "Void" itself stands in "More" as before. | A person still sees "Void" with one press on "More": the test opens the one menu that holds the button and no second one, and fails where there are two. All else is unchanged. | 10 of 10, 173 s |

## For part A
1. **`combined-business-publish-set-2` (shard 425 of run 52470684944) reached its own limit of 470 s: the draft is slower, not the machine alone.** Drafting set 2 took 157 s, against 63 s in batch 285's run (52430996794); set 1 took 74 s against 44 s. Small changes take as long as before, and the second test on that runner was 1.2 times slower.
   By reading, not measured: `packages/postgres-provider/src/customization-service.ts:4008` to `4019` prepares and compiles the whole application once more whenever `withEngineButtons` wrote a button into the change. Since BUTTON-ACTS-2 every document of money, line fill, customer link and booking slot brings one (`packages/customization/src/brings-buttons.ts:19`), so nearly every such change is compiled twice. The buttons could be worked out before the first compile. No limit is raised here.
2. **`speed-fixes` (339) is yours now; my change of the test (d251240ee) is taken back**, and the file is as it was at 540246786. To know when you take the script off pages without a form: on such a page `take` in `apps/web/src/scan-client.ts` says today that a scan "was not taken: this page takes no scan"; without the script that is not said.
3. **`merge-running-time` (yours):** half a cure, tried here and left out, so that you need not begin at nothing. The design needs the button (`buttonStep('party', 'mergeDuplicate')` of `test/helpers/as-saved.ts`), and `pageOf` presses it with `engineHttp(...).review` and `{ other: keepId, stays: 'other' }`. A merge that is refused answers 422, not 200. Whether both reasons are still said there I did not read to the end; the other eleven tests of the file pass.
