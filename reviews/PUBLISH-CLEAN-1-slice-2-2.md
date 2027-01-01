Verdict: ACCEPT
43a9a7e2aeddf33ad891484e9315cbb11350fa47

The cure of the must of reviews/PUBLISH-CLEAN-1-slice-2.md: the difference 1c9cbbf7a9..43a9a7e2ae alone, one commit. By git only, nothing run. With it slice 2 is accepted as far as it is read. What was still to come after the first read (record, picture of the database, list by track_functions, shards) is not in this difference and not judged here.

Checked: seven files, all under test/. No line of packages, apps, db, docs or scripts changed.

## The must: cured
- `beforeTrialPlaces` leaves the fourth argument out, so a check runs in the company's own environment, by the road that the service still has for it. That is what a program from before did.
- company-set-up-check uses it for its killed check. The left companies stand in the company's environment again, the start has to judge them, and by the text the control `company-of-a-cut-check` bites again; its original text stands once in the code.
- trial-place-refusals, part 4: records left the old way; the test first asserts that the company's environment holds them, then starts, then finds none live. Its control takes the company's environment out of the look at the start and names that very assertion.

## Should 1: done
The three controls have their text again. I counted for all entries of both files: each original stands exactly once in its file. The five new ones aim at assertions that are there, and by the text each changes what it claims.

## Should 2: done, and more than asked
A fault of the storage, a trigger of the database that says no, and an archive that is refused: each is refused by the new road and by the old one on the same version, and the two answers are compared word for word, IDs and digests aside. Each time the version passes when the fault is gone. A missing right is compared the same way. A later version adds columns and a link from a type kept by company to a shared one over older trial rows, and goes live.

## Musts
None.

## Shoulds
1. **These tests and controls still have to run.** I saw no result for them in the commit. Above all the control `company-of-a-cut-check`, which is not in the packet's own file, so it is easily left out.
2. **No suite runs the two new files yet:** `package.json` names neither `trial-place.test.ts` nor `trial-place-refusals.test.ts`. The handoff already owes the shards (regen-shared); until then only a run by name proves them.
3. Shoulds 3 and 4 of the first read (two lines for the record and the design note) stand for the record.

## For the owner's list
Nothing new: no change outside the tests.
