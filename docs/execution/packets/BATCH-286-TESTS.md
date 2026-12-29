# BATCH-286-TESTS — the tests that still pressed what batch 286 moved

Status: IN PROGRESS
CI tier: pull request
Branch `packet/BATCH-286-TESTS` from `packet/BATCH-286` 540246786. Tests and test helpers only: part B of "THE FULL RUN IS RED" (run 52470684944) in the brief of BATCH-286.

**RULE ZERO.** Nothing of the program is changed or added; no page, list, form or button.

## Each red: what moved, why it was meant, what the test still proves
| Test | What moved, by which piece | What the test still proves | Here, on PostgreSQL 16 |
|---|---|---|---|
| `money-asks-void` (426) | BUTTON-ACTS-2 made "Mark as sent" a company's own button, so an invoice now has "Custom actions" inside "More", and the test opened the last menu it found: that inner one. "Void" itself stands in "More" as before. | A person still sees "Void" with one press on "More": the test opens the one menu that holds the button and no second one, and fails where there are two. All else is unchanged. | 10 of 10, 173 s |
| `speed-fixes` (339) | SCAN-1 gives every page of a signed-in person the one script (`withPageScript`), also a page without one of its own; the word `data-task-recovery` stands in that script. The page "Your app is not available" needs it: a scan there would else be lost without a word, and now the page says "was not taken: this page takes no scan" (`scan-client.ts`, `take`). It has no form a scan could send. Whole, because the pages pin the hash of one script. | The failed Confirm has no notice (the `section` or `main` that carries the mark) and, new, no "Retry same request" in words or as a button; the page before it, which does offer the retry, is asked for the same mark. | 1 of 1, 204 s |

## For part A
Nothing so far.
