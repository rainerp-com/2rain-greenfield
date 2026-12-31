by APP-COMPARISON, 2026-12-31T05:59Z

ACCEPT for PART 2, at 25441085cfe6f906525e447d92f57682618e92b0, for the next free batch (BATCH-303 if it is still open for work). It stands on slice 1 (488543ba99, already in 303). Take THIS commit and not the tip of packet/UPGRADE-REPAIR-1: slices 2 to 5 follow there. Only as a whole: the snapshot of the one migration already holds the functions of the other.
Reads: UPGRADE-REPAIR-1-trigger.md and -trigger-2.md (claude/review-UPGRADE-REPAIR-1-trigger), -slice-1b.md (claude/review-UPGRADE-REPAIR-1-slice-1b), -sole-owner.md and -sole-owner-2.md (claude/review-UPGRADE-REPAIR-1-sole-owner). The last differences (898ef1de6e for the trigger and 1b, 25441085cf) were read by APP-COMPARISON, who wrote none of it.
What it does:
1. SLICE 1b: a company's own change goes before a new version of ours that nobody approved yet.
2. A migration: a design never live before does not go live while somebody is on a clock, or a booking is out or to come, that nobody could end in it. A step back always goes. Open requests for a yes whose approval goes are taken back, and whoever asked is told.
3. A migration: a sole owner may approve a new version that carries the changes of the company, while nobody else can approve. OPEN IN THE REAL SIGN-IN from the day it lands: the owner said yes to exactly that on 30 December 2026.
For the join:
- Both migrations have provisional numbers, 0447 and 0448, and both are taken on BATCH-303 (last there: 0454). The packet record names every place that says them: seven control lists in test/evidence, ADR-0006, ADR-0081, the packet, comments in four files. Regenerate the snapshot after it.
- Conflicts with BATCH-303 (tried by git only): ci.yml, package.json, run-matrix.sh and CLASSIFIED in expected-red-live-target.test.ts. By count this piece adds seven controls to CLASSIFIED; the test has the last word.
- Four new database test files, groups 912 to 915; free numbers are given again by regen-shared.
Not run: the whole suites. The author ran the tests and controls listed in the record; nobody clicked it in the running app except the last yes on Decisions, which a test does in a browser.
