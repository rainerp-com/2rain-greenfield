# READ-COMPANY-2: the design for a company that is set up whole, and the first page

You read `packet/COMPANY-2` at **49b6ac83db** (DESIGN COMPANY-2). You wrote none of it and you change none of it. The order: `lane-briefs/COMPANY-2.md` on `origin/claude/fit-brief`. How a read is done: `READ.md` on `origin/claude/board`, binding; `AGENTS.md`; `RULE-ZERO.md` in `lane-briefs` on `origin/claude/lane-briefs`; `docs/architecture/posting-kernel-guarantees.md`. Git only, nothing is run.
Ruled already, do not weigh it again: (a), whoever may see all companies sees a new one at once, as today, with the names shown before saving. Part 4 is not built now.

1. **The code** (commit 4ce15b58de, the first page): does a press anywhere get a company it was not sent; does a page show a company to somebody who may not open it; the shared records.
2. **Part 1, the set-up:** open every place in the code that it names, at this commit and in `origin/packet/BATCH-303` and `-304`.
   - Are there really only three ways to make a company (form, assistant, restore)? Look for others: an import, a workflow, own code, an outside program, a ready-made set, moving over, a merge of duplicates, the installer.
   - `platform.company_set_up`: can anybody call it for a company that is not of this write; does `xmin` hold in a savepoint, in a press that makes several records, after an update in the same press; what does its EXECUTE for `north_star_module_runtime` open.
   - Settings copied from the first company: is any of them something a second company must not get unasked (selling below zero, limits, reasons, accounts, cost)?
   - The upgrade for older companies: may one of them be without a stock row on purpose; does having one make something new appear or be asked anywhere.
   - Locks against the switch of a version; a stop in the middle; restore of a company whose stock row is of an old version.
3. **Parts 2 and 3, the clock:** is it true that today's answer is the same for every row, so that part 2 moves no day; is a caller of the old function missing from the list; bookings on the clock of the business; what a report over several companies says.
4. **Is the order right:** part 1 alone goes first, without 2 and 3. Does it leave anything half done that a person meets?

**Hand in** on a new branch `claude/review-COMPANY-2-design`: `reviews/COMPANY-2-design.md`, at most 50 lines, line 1 `Verdict: ACCEPT` or `Verdict: REVISE` (REVISE only for a must that changes part 1 or the first page; a must for a later part is named with its part and does not hold part 1), line 2 the full commit, up to six lines for the owner in plain words, the musts each with its cure, the shoulds. Mark READ or NOT CHECKED. No other branch, no pull request, no advisor tool, no other agents. The last commit is `DONE READ-COMPANY-2: ACCEPT` or `DONE READ-COMPANY-2: REVISE`.
