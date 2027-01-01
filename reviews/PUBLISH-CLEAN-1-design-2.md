Verdict: ACCEPT
e92664f003d7a876c6b10f135e14e0ccd55b8317

Second read of the design of PUBLISH-CLEAN-1 slice 2 (docs/design-notes/PUBLISH-CLEAN.md): the difference 4d6a92aa5..e92664f00 alone, against the code it speaks of. By git only, nothing run. It accepts the DESIGN; the code still needs its own read.

RULE ZERO: no breach. Nothing in the difference names a type, page or trade.

## The two musts

**1. A stop between the two evidence rows: cured.** Point 4 now says that the trial row is read without the question for workflow evidence, that the programs are tried again in the company's environment, and that the company's evidence and workflow rows go in one transaction. That fits the code: the question stands in `read()` alone and not in `readDurableVerificationEvidence`, so it can be left out for the trial row only; `#persistEvidence` already writes both kinds in one transaction. The proof asked for is there: a design with a workflow, by Customize and by the staff worker, no scenario run again.

**2. What an older program left in the company's environment: cured.** Point 5 names all four places that look in both environments, and keeps `leftByUnfinishedCheck` on the company's. The proof is there.

## Musts
None.

## Shoulds (for the code; none needs another read of the note)

1. **The new check on the evidence row meets tests that stand today.** Say in the record what becomes of them, and weaken none.
   - The three harnesses test/fixtures/g2/{party,location,catalog}/runtime-harness.ts make their proof in one environment and name it from two others, one of them of ANOTHER tenant; releases.test.ts names a second environment of the same tenant. The rule refuses all of these as they are. The harnesses also make a release live in the environment of the proof, so it cannot become a trial one. "Keeps to its tests" and "only through the same rule" cannot both be: either the service goes and each harness proves in its own environment, or those suites turn red.
   - staff-review-recovery.test.ts (forge) and staff-review-requests.test.ts (point 9) copy an evidence row, change its ID and root, and leave `executed_evidence_id` on the old row. The new check would refuse the copy first, and the tests would no longer reach what they are for: that the worker refuses a well-formed forgery. Let the forgery name itself as executed, so that it still gets in and the witness still refuses it.
2. **Who can see the trial row when the check is made.** `release_verification_evidence` has FORCE ROW LEVEL SECURITY, and a session in the company's environment sees no row of the trial one. A trigger that runs as its caller would find nothing and refuse every publish. A foreign key that also holds root and digest does not have this trouble; only `trial_of` then needs a function. Prove it on the runtime login, not on the installer's.
3. **The owner's list can grow.** "One that a scenario needs gets the plan of the candidate" means a change to a guard of the database that all companies use. If the list of pointer readers finds one, the changed function belongs in the owner's list and in the read, with a proof that it does in a company's environment what it did before.
4. **The number.** Point 1 says 0515 is free. The board keeps it for RULE-ACCOUNT-1; the next free one is 0516 (note open-next-batch). Taken at the join, as the note says.

## The six shoulds of the first read
All taken: quiet guards said as they are, with a list before code is done and a refusal by the database in control (b); the link held by the database (shoulds 1 and 2 above); the name from the ID, and `ensureScope` refuses a trial one; the limit of `module_table_exceeds`; the key of the role and the company of a membership, for one identity alone; 2c has its own design and read.

Not checked: the count "1,376 definer functions, 39 that never name an environment". It comes from a database picture, and git alone cannot show it. The note calls it a first count and still owes the list before code is done.

## For the owner's list
Complete for what is planned: one column, two functions (one for the installer alone), one trigger, one check on the evidence row; see should 3. Nothing opens, nobody gets a right.
