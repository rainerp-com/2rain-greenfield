# FIT-CURE: correct the one design after its independent read

Design work only: no product code, no test of the project. You correct three files on branch `claude/fit-whole`: `docs/design-notes/fit/WHOLE.md`, `PARTS.json`, `check-parts.mjs`.

**Read whole first:** `git show origin/claude/fit-brief:lane-briefs/FIT-1.md` and `FIT-WHOLE.md` (the owner's words and the rules; both bind you), then on `origin/claude/fit-whole` the three files, then `git show origin/claude/fit-read:docs/design-notes/fit/READ.md` (the read: ACCEPT WITH CHANGES, nine musts). Where a cure touches a lane's subject, that lane's report on `origin/claude/fit-<lane>`. Code: main `412a72fd2054fd4f9db5a28e8af2fe3ae4aad9b8`, `origin/packet/BOOKS-PARTS-1`.
Setup: `git fetch --unshallow || true; git fetch origin '+refs/heads/claude/fit-*:refs/remotes/origin/claude/fit-*' '+refs/heads/packet/*:refs/remotes/origin/packet/*'; git switch -c claude/fit-whole origin/claude/fit-whole`. If its last commit is not `e51f88839e`, somebody else is at work there: stop and change nothing.

## 1. The nine musts
The orchestrator opened the code behind musts 1, 2, 4, 5, 7, 8, 9 and the counts: they are right. Cure all nine **in the text of the mechanism itself**, not as an appendix, so that a builder reads one rule and no exception list. Take the reader's smallest cure unless you find a smaller one that also holds; then say why in one line. After the cures these sentences must be true everywhere in the design, with no other sentence against them:
1. No row is not there, for every company, also when there is only one. A new company has no part of the widths company or item until somebody chose it.
2. A part that is put away stops nobody. What stops or changes an act belongs to the part and goes with it; checks that never go are named in one list.
3. Ending works for every width, says who refuses the start and who lets the finish through, and needs nobody to write "ended".
4. A part of one company closes that company's buttons, pages, menu places, reports and presses in the other companies, not only its boxes; asked in the company of the record, in the transaction of the act.
5. A value that is filled in is filled in one place that form, import, own button, assistant, automation and outside application all pass.
6. How an item is followed is answered by one function for company, item and day, and every reader asks it. Goods that went out before the day, and counts that are open on it, have a rule.
7. A company is set up whole on every road that can make or restore one.
8. A record of a person can never be marked as a test record.
9. An upgrade takes nothing away and brings nothing new.
Play the six cases of FIT-READ section 1 (a to f) through the corrected mechanism in a short table: case, what happens, which function decides. If two musts together make the mechanism larger, look once for the smaller shape that cures both before you write.

## 2. The shoulds
Do all of them, or say in one line why not. In particular:
- **Order.** Give the four branch packets their real files (`git diff --name-only` against their own base), run the check again and set the waits it then asks for. Cut ENDS-1 and ADOPT-1 as the reader says. Every packet of step 1 must be startable from its text: what a builder would have to ask is answered there, or the packet names the owner question it waits for.
- **What is missing.** Each of the 14 parts marked "missing" has a packet, an open branch, or a reason beside it; the month's papers for an outside accountant, which A, B, C, D and H need, get a packet. Extend `check-parts.mjs` so that it fails without one.
- **The lost wish** (`OWED:owed.opening`): a part of its own.
- Extend `check-parts.mjs` for whatever else the read found that a script can see (branch files; each part of width company or item that brings a button, menu, page or report says how it is closed; a part that stops an act names the condition). Prove each new rule by breaking a copy once.

## 3. The questions for the owner
- Move the hidden decisions into questions as the reader says: a waiting yes and a customer's link that live on (F.13), own hours seen without a right (F.20), money straight to the bank (F.14), the written reason (F.7). Add one the orchestrator found: F.22 keeps "selling below zero" refused, but STOCK asks the owner whether a small shop may choose it, with a list of what is below zero.
- Still at most EIGHT, and each one decision that can be answered with one yes or no. Questions 3, 5 and 7 hold several today. Order them by what they hold up. A question that holds nothing up for the first two steps goes to a second list, "later", one line each, with your recommendation; the owner need not answer those now.
- Mark which wait for an accountant. Never recommend a tax treatment.

## 4. The first 40 lines
The owner is no programmer. Keep the shape: what is wrong today, what will be different, one company that grows, the order in five steps, the questions. Every sentence must be true of the corrected design, and every number the one that was measured: setting up takes 99 clicks and 6 yeses, 121 and 9 with the first invoice made and paid. Say which figures are measured and which are the aim.

## 5. What you hand in
The three files, `WHOLE.md` at most 480 lines, with a section "After the read": one line for each must and should and where it is cured. Run `node docs/design-notes/fit/check-parts.mjs` on the last state and put its output at the end. Commit and push after each section of this brief. The last commit has the subject `DONE FIT-CURE`, only when the check passes; else `STOPPED FIT-CURE: <plain reason>`.

**Limits:** section 9 of FIT-1. Push only to `claude/fit-whole`, never with force; no pull request, no workflow dispatch, no advisor tool, no other agents. The read can be wrong too: if a must does not hold in the code, say so with file and line instead of curing it.
