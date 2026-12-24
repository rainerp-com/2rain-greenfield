# CONTROLS-268 — batch 268's expected-red entries name what they really turn red

YOUR ID: CONTROLS-268. Branch: `packet/CONTROLS-268` from `origin/packet/BATCH-268` (3a4d1866c or later). Push after every two or three entries. No PR, never main, never force, never push to packet/BATCH-268: the orchestrator merges your branch.

## What this is
Expected-red entries (`test/evidence/*.expected-red.json`) take one protection away and declare which tests must go red, with which words. Checker: `test/helpers/expected-red.mjs`, `scripts/check-expected-red.sh --run <name>` (committed tree). On GitHub, at f8f94a506, the entries below came back wrong. In all of them the protection IS noticed; the declaration is out of date after the join (more tests notice it, a test was renamed, or an earlier assertion stops first).

## The rule
- Only `test/evidence/*.json` and, if really needed, test files. NO product code, NO migration. If an entry shows a real fault of the product, stop on that entry and write it down.
- Never loosen: do not shorten `expected` to something that any failure would print, do not narrow `test.files` or `namePattern` to hide a red test, do not delete an entry. Widen `kills` with every test that goes red, each with the words it REALLY prints, read from a run with the mutation and not worked out from the code. If the first words are poor (an array printed without a message), give that assertion a message that says the harm in words and declare that.
- The checker names ONE undeclared test at a time. Quicker: apply the mutation by hand on a committed tree, run the entry's files once, list every red test with its message, restore with git, then declare all.
- After each: `scripts/check-expected-red.sh --run <name>` right, and the files of the entry green without the mutation.

## The entries
1. `correction-age` (BOOKING-1): also red: "HIRE-CORRECT-1: a return taken back goes on with the down time it ended, and the bill follows the real return" in booking-commitments.test.ts.
2. `be-booking-differs-without-a-word` and `be-other-hours-without-a-word` (BOOKING-EDGES-1): the test is called "Hold starts from the order’s dates; other hours are compared; a booked date is not changed beside its booking" now: `namePattern` and `kills`. The claim of the first speaks of dates changed after the booking; HIRE-RIGHT-1 refuses that, and the page compares when other hours were chosen at Hold: say that.
3. `batch-268-agreed-price-stops-run`: prints "Expected values to be strictly deep-equal" with 33000 / 29700 / 16200 where it declares "a price agreed on the record stops the run".
4. `batch-268-passed-over-as-settled`: also red: "a credit that is drafted is named and not asked for again, in part and in full, and a voided one is asked for again".
5. `hc1-credit-forgotten`: also red: "billed by hand for a booking that was taken back and booked again: that it is to be credited is said until it is".
6. `hc1-charge-of-another-booking`: also red: "a credit that names no line is named with its amount after a take-back and in the reminder, and the whole is not asked again beside it".
7. `hc1-down-time-ended`: also red: "HIRE-CORRECT-1: down time follows the real return also when the hand-over was corrected in between, and stays where somebody ended it".
8. `batch-268-prepared-at-old-price` was changed after f8f94a506: run it once more on the head.
More may come: before you end, `git fetch` and read `git show origin/claude/lane-briefs:lane-briefs/CONTROLS-268-NOTES.md` again; do what is new there; look once more ten minutes later.

## Setup and end
PostgreSQL recipe: FIX-252.md ("Cloud lanes can run PostgreSQL"). `initdb --locale=C.utf8`. `export ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu`. Two databases side by side at most.
At the end: `node test/helpers/expected-red.mjs validate`, prettier on touched files, typecheck if a test changed, `git diff --stat origin/packet/BATCH-268 -- packages apps db` empty. Last commit "test(CONTROLS-268): every entry names what it turns red", its body one line per entry. Trailer `Packet: BATCH-268`.
