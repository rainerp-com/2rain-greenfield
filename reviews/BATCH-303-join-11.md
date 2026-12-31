Verdict: REVISE
3b4aee79b9e7b4c9811c1e5825418024186392ee

The eleventh read of the join BATCH-303, with git only; no suite was run by me. Read: 9755d6fb09..3b4aee79b9 (one commit, seven files), and with the tenth read 9e62aba19d..3b4aee79b9 as a whole. The program is right. One test cannot pass as it is written.

## Musts

1. **`test/postgres/calendar-set-button.test.ts` is red before it opens a database.** `option.existing` holds only the buttons of the SAME act (`existingOf(entry.kind)` in `popup-actions.ts`), and no button of `setCalendar` stands on the page yet. The list is empty, so `first!.revisionId` in line 55 throws. GitHub says the same at this very commit: evidence run 52974310527, job 164017787586, "Cannot read properties of undefined (reading 'revisionId')". Shard 745 of the full run at this commit will be red for it. **Cure, in the test alone:** the tree has the way out already. `NO_OTHER_CURRENCIES` in `test/helpers/books-design.ts` takes one ready part off the full company page, and `ai-limit-buttons.ts` uses it for the same purpose. Take out `first` and `room`, import it, and hand over `[NO_OTHER_CURRENCIES, button]`. Nothing in this test is about other currencies, and all it asks stays.

## Shoulds

None new.

## Is any check weaker than it was

- **The write fence: no.** I counted the calls at this commit: seven reads, three writers, one read, eleven in all, in the order of the list. The three writers are still asked for by name. For `takenBack` the test now asks for `withTrustedRequestRead(` and for no `#begin(` in its own body. That proves something, where the old entry only found the call of `worklist` below it.
- **`workflow-clock`: no.** The clock is due 90 minutes ago, so an occurrence of today at 07:00 was also found when the test ran in the hour and a half after 07:00. Twelve hours away there is none in that window at any hour, also over midnight. The time comes from the clocks of the company, in 24 hours. The two assertions are as they were.
- **`record-codes-clicks`: no.** It opens only what the button stands in, from the inside out, and the menus of the page leave one inside another open. The click still wants a button that can be seen and pressed. Hidden buttons count now when it looks for the name, so two of one name would be red, never green.
- **`calendar-set-button`: not weaker in what it asks**, but see the must.

## The cures of the tenth read

- The must (the write fence) is cured.
- The should is cured: `takenBack` hands over `storageTarget`, which every release has; the parameter takes no null any more, and this is its only caller. It is the same stored plan as `storage`, so the answer changes only where no files are composed, and there it is now right.

## Rule zero

No page, record type or trade is named by the program in this difference.

## For the owner

Nothing opens, and there is no new function, login, right or table.

## What I could not check

When this was written, `record-codes-clicks`, `workflow-clock` and `under-way-kept` still ran in that evidence run; `page-budget` was green there. Their verdict is GitHub's.
