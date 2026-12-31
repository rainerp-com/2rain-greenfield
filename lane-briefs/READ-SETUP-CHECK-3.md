# READ-SETUP-CHECK-3: does "nothing found" hold now

You did not build this and you owe it nothing. You change no product code. Aim at an hour to an hour and a half.
**Read first, all binding:** `AGENTS.md`; `READ.md` on `origin/claude/board` for the form of the review (this read may and must run things: that line of it does not hold here); from `origin/claude/lane-briefs`, folder `lane-briefs`: `RULE-ZERO.md`, `OWNER-RULES-1225.md`, and from `FIELD-MEANING-1.md` the parts INSTALLS, POSTGRES IN THE SANDBOX, TEST DATABASE SIZE. Then the piece: `origin/packet/SETUP-CHECK-1` at the commit "CODE FINAL SETUP-CHECK-3" (a1e291cbad) with its record `docs/execution/packets/SETUP-CHECK-1.md`; the two reads before you on `origin/claude/read-setup-check-1` and `-2`; the order of the last part, `lane-briefs/SETUP-CHECK-3.md` on `origin/claude/fit-brief`.
**Branch:** new, `claude/review-SETUP-CHECK-1-3`, from a1e291cbad. If it exists: stop.

**What it is.** A check that says, before anybody works with a company's set-up, what in it will not fit. Its worst mistake is "nothing found" (`holds`) where a person will be refused. Of the new wrong designs of the first reader it called 13 of 26 fine, of the second 10 of 18. Since then a yes needs a reason out of a closed list (`Met`, `Reason` in `config-contract.ts`).

## 1. The measure, first
**Twenty new wrong designs, each with a right twin, written down and pushed before you run the check on any of them.** None like those in `test/helpers/config-reader.ts`, `config-reader-two.ts`, `config-worked.ts`, `config-wrong.ts`, `config-faults.ts` or `test/unit/setup-check.test.ts`. Think of ordinary small companies and of what they would set up together, not of the code. Then run the check, and press on PostgreSQL every wrong one it calls fine and every right one it calls wrong.
Give the number plainly: of the wrong designs that Customize and the compiler take, how many read "nothing found", and how many of these the program refuses.
A design that reads "not known" is honest; but if more than half do, make some more out of blocks the check does know, until at least ten wrong ones had the chance to be called fine.

## 2. The reasons
Go through every place in `config-check.ts` that gives a reason, `notAsked` first (24 places), and ask of each: can it be given where something IS asked, or where nobody looked? Make a design for each one you doubt, and press it. Look also at what makes several answers into one (`toldOr`, `worstOf`, lists that may be empty): can "nobody looked" come out as a yes there?

## 3. False alarms
Six ordinary designs that work. Is one told as a fault?

## What counts
MUST: "nothing found" on a design an ordinary company could well make, and the program refuses; a fault told on an ordinary design that works; a way in the types round the reasons. SHOULD: the same on a design hardly anybody would make. For each MUST: one case or a whole class, and the smallest cure.
Rule for the end, set before you began: if at most one of the wrong designs that could be called fine is wrongly called fine, and it is one case and no class, that is ACCEPT with that case as a should. A class is REVISE. Nobody sees this check yet, and at first it only warns.

**Hand in** `reviews/SETUP-CHECK-1-3.md`, at most 60 lines: line 1 `Verdict: ACCEPT` or `Verdict: REVISE`, line 2 the full commit you read, then eight lines for the owner in plain words with one example and the number of part 1; your designs as a runnable file beside it; each finding marked RAN, READ or NOT CHECKED. Then post the finding `read-SETUP-CHECK-1-3` on the board as READ.md says (`BOARD_ME=READ-SETUP-CHECK-3`). Invented names only, the repository is public. Push after every part to your own branch, never force, no pull request, no run on GitHub, no advisor tool, no other agents. Never write that you ran what you did not run. The last commit is `DONE READ-SETUP-CHECK-3: <verdict>` or `STOPPED READ-SETUP-CHECK-3: <plain reason>`.
