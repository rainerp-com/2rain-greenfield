# READ-COMPANY-2-2: the code by which a company is set up whole

You read `packet/COMPANY-2` from 3f4df9ca5b to **5353b2dc17** (CODE FINAL COMPANY-2 PART 1), the code whole and once. You wrote none of it and change none of it. Orders: `lane-briefs/COMPANY-2-BUILD-1.md` on `origin/claude/fit-brief`; the design's read with its three musts: `reviews/COMPANY-2-design.md` on `origin/claude/review-COMPANY-2-design`; how to read: `READ.md` on `origin/claude/board`; `AGENTS.md`; `docs/architecture/posting-kernel-guarantees.md`; `RULE-ZERO.md`, and from `FIELD-MEANING-1.md` INSTALLS and POSTGRES IN THE SANDBOX, in `lane-briefs` on `origin/claude/lane-briefs`.

1. The three musts and the shoulds of the design's read: cured, each with its line?
2. `0472_company_set_up.sql`: who can call what, for which company, in which transaction; the search path and the rights of `SECURITY DEFINER`; `age(xmin)<=0` under a savepoint and long after; the lock against a switch of version; settings that a new company takes over.
3. `setUpCompaniesThatStand` at every start and switch: the cost with many companies; one failing company must not keep the application from starting, or say why it must; a check that was cut.
4. The writer that leaves `insertRecord` early; whether any other place writes a company.
5. **RUN:** the four `company-set-up*` files and the eleven controls. And the two files that the record calls red without this work, `inventory-backup-restore` and `proof2-repair-stock`: are they red on 3f4df9ca5b too, and is it the sandbox or the program? Say which.
6. The first page (`workspace-entry.ts`, `surface-runtime.ts`).
7. A trial join: `git merge-tree` with `origin/packet/BATCH-304`: conflicts, and places that join without a conflict and are wrong all the same (`insertRecord`, `setArchiveState`, the erasing rules, tests that give a company a clock after it is made).

**The bar:** REVISE for a must. **Hand in** on a new branch `claude/review-COMPANY-2-2`: `reviews/COMPANY-2-2.md`, at most 45 lines, line 1 the verdict, line 2 the full commit, up to four lines for the owner, musts with cures, shoulds, notes for the join; RAN, READ, NOT CHECKED. No other branch, no pull request, no run on GitHub, no advisor tool, no other agents. The last commit is `DONE READ-COMPANY-2-2: ACCEPT` or `DONE READ-COMPANY-2-2: REVISE`.
