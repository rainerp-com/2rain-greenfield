# CI rules since 27 December 2026 (PR 383 is on main, 34ad0c2a4)
1. A record that lands by pull request says `CI tier: pull request`, from its first commit. No run is pasted in later, no commit only to cite one.
2. A pull request that is not finished is a DRAFT: it starts no full run. It is made ready when the work is final and the quick checks are green.
3. After a red full run: let it finish, cure EVERY red, push ONCE, without merging main in between. If only tests, helpers, controls or records changed, only what they can touch runs again. A new base means a full run.
4. The merge queue runs everything, as before. Lanes still open no pull request themselves unless their brief says so.

5. After a red full run: put cures on the head as ordinary commits. A merge commit in between (also of a lane branch) ends the narrow rerun and everything runs again (27 December, PR 384).

## Since 28 December 2026 (owner's words: "if we dont expect to benefit from a procedure then we dont do it")
CI-ONCE-1, in packet/BATCH-283 from 309b48101:
- The merge queue no longer repeats what passed on the same files and the same main. Its gate then says yes in minutes.
- A red run in the merge queue counts as a full run: cure its reds in tests and push once, that gets a small run.
- Documents (Markdown) after a full run get the quick jobs only.
- Before an OPTIONAL run, read or round, name what it could still catch. Nothing to name: leave it out. Do not run again what passed on the same files. A small fix: its own tests, and a few important ones where it matters.
- Not loosened: one full run and one read for money, stock, permissions, company separation and migrations. A required check is never skipped or bypassed; one that asks for more than it finds is REPORTED to the orchestrator, who has it changed.

CI-ONCE-2 (accepted; it reaches main with the screens batch, take it with your next merge of main):
- A full run starts only when docs/execution/packets/<ID>.md says `Status: BUILT` or `Status: CODE FINAL`. Until then keep STOP or BUILDING.
- A push of tests, records or documents waits for a full run that is 30 minutes old or more and repeats only what was not green. A fix of the program itself always runs full.
- A red that looks like chance is repeated ONCE, by the orchestrator. A note or an empty commit does not start the count again. The same test red by chance a second time is a defect: cure it.
- After a landing main runs the security scans only; main runs full once a night.
- Before every push run `bash scripts/check-expected-red.sh` (under two minutes): it finds a control that quotes a line you changed. It cost batch 283 a full run on 28 December.

A FAULT OF 29 DECEMBER, binding for every lane that merges packet/BATCH-286 or anything standing on it (COPY-RECORD-1, OUTSIDE-1-JOIN, PAPERS-GAPS-1, SETS-1, TOTALS-LINE-1, TOTALS-RULE-1 have it now): `.github/workflows/ci.yml` held the job `postgres-b` twice, so GitHub refused the whole file and ran nothing. Merge packet/BATCH-286 at 540246786 or later before your last commit; its new test in `test/architecture/ci-tiers.test.ts` ("no job of a workflow is written down twice") must be green. After every merge that touches ci.yml: `grep -E '^  [a-zA-Z0-9_-]+:$' .github/workflows/ci.yml | sort | uniq -d` prints nothing.
