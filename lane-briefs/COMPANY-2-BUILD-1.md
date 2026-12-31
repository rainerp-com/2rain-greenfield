# COMPANY-2, part 1: build the set-up

Go on with `packet/COMPANY-2` at 49b6ac83db (another head: stop). Binding: `lane-briefs/COMPANY-2.md` on `origin/claude/fit-brief` with all it names; the design on the branch, `docs/execution/packets/COMPANY-2-design.md`; and its read, `reviews/COMPANY-2-design.md` on `origin/claude/review-COMPANY-2-design` (REVISE). First correct the design by the read and by this, in few lines; then build **part 1 alone**. Parts 2, 3 and 4 are not yours.

## Rulings
1. **Our own check of a version** (must 1): as the read cures it. The interpreter decides by the mode, in `insertRecord` and `setArchiveState`; the upgrade passes by what an unfinished check left behind. The database never asks who the person is.
2. **"Seen at once by ..."** (must 2) leaves part 1. It becomes part 1b, by the read's cure: one entry in the shared catalogue of facts, found by the mark of the storage plan, shown by the general form and the general "read it and say yes". Write it into the design; build it only after part 1 is handed in with its own commit, and only if it takes one entry and no wire to one page. If it takes more, say so and leave it.
3. **A copy of a company** (must 3): it stays possible. In the table of ways, and in the tests: copy a company, take 10 in. The app that asks a person is named too.
4. **All shoulds of part 1 and of the first page are taken**, among them `age(xmin)<=0`, the clock asked only where there is a stock row to copy, `toRead: !feedback`, and the program's own writer that leaves `insertRecord` early.
5. **Settings:** a new company begins with `reject` for stock below zero, whatever the first one has. The rest is copied. Say in the design which settings these are, by name.
6. No own clock is written. Nothing is said to be closed that is not, and nothing opens.

## Proof
The tests of the design's section 8, part 1, and of must 1 and 3; each control turns red for the reason it names. All on made-up companies and types; one design where the company type has another name. Two at the same moment, a stop in the middle, the switch of a version both ways round. A company made in a press that makes several records.
When BATCH-303 or 304 comes to main while you work, merge `origin/main`; the set-up goes last in the write, after their checks. The migration's number is given at the join.

**Hand in** the code, the design corrected, and the record `docs/execution/packets/COMPANY-2.md` (at most 90 lines, "Status: CODE FINAL", CI tier, the first six lines for the owner with one example, the complete list of new functions with login and what each may, what people who work today notice). Before the end: your files and neighbours, both type checks (`NODE_OPTIONS=--max-old-space-size=7000`), eslint, prettier, `regen-shared --check`, `scripts/check-expected-red.sh`, `test/architecture`, the PostgreSQL files that name what you touch. Push after every part, never force, no pull request, no run on GitHub, no advisor tool, no other agents. Never write that something is so that you did not run. The last commit is `CODE FINAL COMPANY-2 PART 1` or `STOPPED COMPANY-2: <plain reason>`. Its read follows, by the same reader.
