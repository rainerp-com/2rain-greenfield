# COUNT-BUTTON-1: a button that can never work is not shown

**The fault, RUN on PostgreSQL** (`docs/design-notes/behave/acts/booking.md` and `acts/booking/left-out.proof.ts`, FAULT 1, on `origin/claude/list-booking-1`): a record that has no lines may ask for one of a kind only (`booking.kindNeedsLines`). Its page still has the button "Change how many ... by kind", and every answer is refused: 0, 1, 2, a half, nothing. The button is written for every record in `packages/customization/src/booking-slot-kind.ts`, task `changeCount`.
**Read first, all binding:** `AGENTS.md`; from `origin/claude/lane-briefs`, folder `lane-briefs`: `RULE-ZERO.md`, `OWNER-RULES-1225.md`, `CI-RULES-1227.md`, and from `FIELD-MEANING-1.md` the parts INSTALLS, POSTGRES IN THE SANDBOX, TEST DATABASE SIZE.
**Branch:** new, `packet/COUNT-BUTTON-1`, from `origin/main`. If it exists: stop.

## What to do
1. First find out for yourself, by reading and by a run, when each answer is refused, and that this holds for every record type without lines. If a case exists in which an answer goes through there, say so and keep the button for that case.
2. The page offers the button only where an answer can go through. Ask the design the same question the refusal asks (has this record type lines of its own?), in one place if the two can share it, for every record type, with no name of any type, trade or role. The operation and its refusal stay as they are: a workflow, the assistant and the API meet the same refusal as today.
3. Look at the way there and back, and test it: a company adds lines to such a record later (the button has to come), and one where the lines are taken off again, if Customize allows that. If the button cannot follow by itself, find the block that writes it again; if that is more than some twenty lines, stop there and say what it takes.
4. A company that has the button today and changes nothing: say what it sees after the update, and when the button goes. No migration for this piece. If it needs one, STOPPED with the reason.
5. Look whether the other buttons "by kind" and those of `booking-slot.ts` have the same fault: offered where no answer can go through. Only say so in the record, with the place; do not cure them here.

## How we see that it is right
A test that is red on main: a made-up record without lines, on PostgreSQL, whose page offers no action that refuses every answer; beside it one with lines, where "Change how many" is offered and works. The existing tests of booking by kind stay as they are; a snapshot that changes only by this button may be made anew, and the record names it.
**Limits:** no new right, table, migration, page, setting or package. `packet/BATCH-300` changes the same file: read its diff, keep off its lines, and say in the record how the two are joined.

**Hand in** the code and the record `docs/execution/packets/COUNT-BUTTON-1.md`, at most 40 lines, the first five for the owner in plain words with an example, the line "CI tier: pull request", and "RULE ZERO. Which blocks make this?". Before the end: your files and neighbours, both type checks (`NODE_OPTIONS=--max-old-space-size=5120`), eslint, prettier, `scripts/check-expected-red.sh`, `test/architecture`. Invented names only, the repository is public. Push after every part to your own branch alone, never force, no pull request, no run on GitHub, no advisor tool, no other agents. Never write that something is so that you did not run. The last commit is `CODE FINAL COUNT-BUTTON-1` or `STOPPED COUNT-BUTTON-1: <plain reason>`.
