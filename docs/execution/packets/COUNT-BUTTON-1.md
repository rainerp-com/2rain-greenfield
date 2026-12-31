A page no longer shows a button that can never work. Example: a job asks for "one jig of this kind". It may have one only, yet its page offered "Change how many", and every answer was refused.
That button is gone from such a record. It stays where it works: on the lines of a record. The line of a job asks for one jig, then for two, then for one again, and each goes through.
Giving the job lines later does not make the button work on the job itself: the job still takes one only. The lines can ask for more, and their page has the button.
A company that has the button today keeps seeing it, still refused, until its next platform upgrade, or until it switches asking by kind off and on again. Then it goes by itself. Any other change leaves it.
Found beside it and not cured here: with one jig by name and one by kind on the same job, "Choose the jig" was refused for both jigs tried, until one booking is cancelled.

# COUNT-BUTTON-1
Status: CODE FINAL
CI tier: pull request
Branch `packet/COUNT-BUTTON-1` from main b8ffbb94c. No migration, right, table, page, setting or package.
**RULE ZERO. Which blocks make this?** The buttons of a booking role ("ask by kind" in Customize) on the record page. A company builds the same without us. No type, trade or role is named in the code; proven on made-up jobs, jigs and job lines.

## When each answer is refused (RUN on PostgreSQL)
- On a job: 0, 0.5, 1, 2, 3, 100000, 100001, nothing and a word are all refused (`kindNeedsLines` above one, else `invalidQuantity`). The same on a job that HAS lines.
- **The brief's question was not the refusal's.** The refusal asks whether the record IS a line of another record, not whether it has lines of its own. So the button does not come on a job that gets lines; it is there on the lines once their own role asks by kind.
- No exception found (READ): one booked by kind on a record that is no line is always one, and a line type is born as one (`addLineTable`). Customize has no change that makes a record type a line, or takes a line table off, so there is no way back to test.

## What changed
- `isLineType` (`booking-kind.ts`) is the one question. The refusal asks it of the stored links, the page (through `isLineEntity`) of the design. The operation and its refusal are as they were for workflow, assistant and API.
- `booking-slot-kind.ts`: no "Change how many" where the owner is no line; such a page needs room for four buttons, not five.
- `surface-contract.ts`: without its button the web drew a bare one under "More". The rule against bare booking commands now also holds for the pick and the count by kind.

## A company that has the button (RUN as a unit test on a stored design)
A save applies only the new change to the stored design, so the button stays; a platform upgrade makes all changes again, and it is gone. Stripping it at every save was left out on purpose: another change would then bring this one along. A draft to ask by kind that waits for approval over the update, on a record that is no line, has to be drafted again (READ).

## The same fault elsewhere (only told)
- "Choose the ..." (`booking-slot-kind.ts`, `writeTasks`): on a record that is no line and has one by name too, both jigs tried were refused, `slotOccupied`. RUN.
- There the box "Onto another ... of the same record" refuses every other record, `kindOtherRecord`; left empty it works. RUN. "Hold by kind" asks "How many", and only 1 goes through.
- After asking is switched off, "Change how many" on a line that asks for one: more is `kindEnded`, one is `invalidQuantity`. READ (`0352_kind_count.sql`).
- `booking-slot.ts` (Hold, Confirm, Cancel, Hand over, Return): none found. READ.

## Joining with BATCH-300
Tried with `git merge-tree`: `booking-slot-kind.ts` and the executor join by themselves. Only derived lists conflict (`ci.yml`, `package.json`, hygiene, reachability): take main's side and run `regen-shared.mjs`.

## Gates (this sandbox: Node 22.24.0, not the pinned 22.22.2; PostgreSQL 16)
- Red on main: `count-button.test.ts` (PostgreSQL), "the page of the job offers it"; green now. No snapshot was made anew, no existing test changed.
- PostgreSQL, 134 of 134: all `kind-count*` but `-many` and `-corners`, `batch-277-kind-*`, `batch-277-starter`, `batch-279-kind-collected`, `several-units-kind`, `booking-class-reservation`, `booking-slot-tracked`, `price-of-time-lines`, the new one.
- Unit and integration neighbours green (33 and 4 files, and `reworded-kinds-1` to `-4`); both type checks, eslint, prettier, `regen-shared --check` and `check-expected-red.sh` clean.
- `test/architecture` green but for what this sandbox cannot run, for the orchestrator by name: `dependency-boundaries` "matrix pre-lock guard sweeps a planted stale PostgreSQL container", "... does not touch a concurrent lane container", "matrix refuses to start when a recent planted container remains after lock acquisition"; `repository-hygiene` "matrix lock and legacy-process waits fail busy at their bounded deadline"; the file `test-lock-observability` (one red as root, then out of time). Not run on main here.
