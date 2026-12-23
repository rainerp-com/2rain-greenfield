# EXT-FIELDS-1: join it to today's code and finish it
YOUR ID: EXT-FIELDS-1. The packet is BUILT on packet/EXT-FIELDS-1 (built-in records take decimal, quantity, long text, currency and money fields, and links). It was cut from batch 251. Read FIX-252.md in this folder first.
1. Merge origin/packet/BATCH-263 into it (never rebase); keep both sides' behaviour; regenerate shared values; run its tests, both PostgreSQL files and the files it changed.
2. Prove the case it is wanted for: a customer record gets "Own hourly rate" (money, CAD), 85.00; a job for that customer reads it through its link and bills 3 hours at 85.00 = 255.00; another customer without a rate falls back to the price list; changing it later changes no issued bill. If a job cannot read it through the link, say which part refuses, and build that if it is small and changes no option of an action.
3. A person without the right to see prices does not see it.
Push `fix(EXT-FIELDS-1): code final`, then gates, controls, record. No PR, never main, never force. Installs as in FIX-252.md. Never name another product of the owner in this repository.

## Ruling after code review round 1 (REVISE at d9c409f12, 21:55Z)
Full text: claude/review-EXT-FIELDS-1. Fix both blockers HERE:
1. B1: `workedOut` follows `totals` too; copies made by a button and by an owner's own calculation are hidden the same way when the review can trace them; where that is not possible, the approval and the form say plainly what stays visible. Test and control.
2. B2: a money field that comes back in ANOTHER currency never shows or bills the old amounts: refuse the reuse of the old column in words ("this name held amounts in CAD; choose another name"), in the shared rule of label-key.ts, for every money field an owner adds. Test and control, and look for other owner-made money fields with the same hole.
Also: the missing control for money that names its own currency, not read through a link; and the sentence about a changed rate says the truth (a job keeps the amounts it shows until somebody saves it; the bill takes what the page shows), with one test for each of the two jobs.
Then gates, controls, record. Push `fix(EXT-FIELDS-1): round 1 done`; only that is read again.
