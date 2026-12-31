Verdict: REVISE
3ac02ffcbf77b4e50aaa3c27cda629fdd8fd518b

Read with git only: the difference from 981f10969d against my own second read. The program is cured and I would accept it as it stands. One line of an older control must follow, or the full run is red.

## Must
1. **An older control lost its place, so no control runs at all and the full run stops red.**
   - What happens: `sign-slot-publish-edge` in `test/evidence/SIGN-SLOT-CUSTOMIZE-S1.expected-red.json` quotes `  )?.publish;` from `candidate.ts`. The cure put that call on one line, so the text is gone. `check-expected-red.sh` then refuses before it runs anything: `EXPECTED_RED_VICTIM_ABSENT`. Seen on GitHub at this commit: run 52927509691, where the new control was therefore never tried. `ci.yml` asks the same script in the full run.
   - Cure, in that file alone: `original` becomes `normalized)?.publish;` and `replacement` becomes `normalized)?.publish && null;`. The text stands exactly once. The claim, the test and the red it names stay as they are.
   - By script: of the 9,621 controls, 68 quote a file that this difference changes. This is the only one that drifted.
   - Then run `sign-slot-publish-edge` and `b301-an-older-company-keeps-its-list-of-rights`. Neither has been shown red on this code.

## Should
1. Nothing proves the half of the cure that keeps it strict: that a right the change LOSES is still refused. The new control only takes the whole cut away. With `parent.permissions` left out of `known`, no test I could find would notice. A small unit test through `compileCustomizationCandidate` (a parent that declares a listed right, a list that names it, a result without it) and a control on that line. This may come after the landing.

## What the handoff asked
**Must 1 of the second read, cured. It is not too wide.** I had asked for the cut at one change only; every compile is better, for these reasons:
- An entry is left out only if neither the parent nor the result declares that right. It gives nobody anything: the compiler only compares the list with the design, and nothing of it goes into the release.
- On the current version the served design declares the whole list (`servedAcknowledgement` cuts it to that), so nothing changes there.
- Unbound rights are still refused: the cut only removes entries of rights that are not in the result, so it cannot hide one that is.
- Wrong resource, listed twice, or bound and listed as well: still refused for every right the design has.
- Drafting, approving, publishing and making an upgrade again all go through this one place, with the list that was kept. The same list and the same designs give the same cut, so nothing more has to be kept with the draft. Recorded history (`historical`) is cut as before.
- The rights that a change itself brings (`applied.permissionBindings`) are added after the cut, as before.

**Must 2, cured, and the tests ask as much as before.**
- `MOST_IN_A_PLACE` is 32 at this commit; the 48 of the first commit is gone.
- `books-parts-older`: taking the seven acts by the part itself is enough. The 24 are still counted by hand and compared by name with everything that is left. An act added to the part of currencies later would pass unseen here, rightly: no older page had it.
- `books-ease-written`: dollars are set up first. "No CAD in the review" had to go, for the worth in the books stands there now; 4.05 (3.00 at 1.35) is asked instead, which is more. The check that the other statement's line does not show stays.
- `books-ease-jobs` and `ai-five-together` take "Other currencies" off. Neither asks anything of that part.

**Shoulds 1, 2 and 3: done.** The three sentences are in LIVE, the reds are named with their cure, the comment stands in its place again.

## GitHub at this commit, when I wrote this
Run 52927505673: `books-ease-written`, `ai-five-together` and `declare-ready-before-customize` green; `books-parts-older`, `books-ease-jobs` and `step-buttons` still under way. `books-parts-older` is the proof of must 1: do not merge before it is green for both companies.

## For the next read
Only the lines of that control, if nothing else changes.
