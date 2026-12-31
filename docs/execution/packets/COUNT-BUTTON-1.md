A page no longer shows a button that can never work. Example: a job asks for "one jig of this kind". It may have one only, yet its page offered "Change how many", and every answer was refused.
The button goes at once for everybody, with the update itself: no company has to change, approve or upgrade anything.
It stays where it works: on the lines of a record. The line of a job asks for one jig, then for two, then for one again, and each goes through.
A company that placed a button of its own on it does not see that one any more either, since it never worked. Customize says why, and there it can be taken off. All its other buttons stay and work.
Found beside it and not cured here: with one jig by name and one by kind on the same job, "Choose the jig" was refused for both jigs tried, until one booking is cancelled.

# COUNT-BUTTON-1 (second form, COUNT-BUTTON-2)
Status: CODE FINAL
CI tier: pull request
Branch `packet/COUNT-BUTTON-1`, main 19cfb859f3 merged in. No migration, right, table, page, setting or package.
**RULE ZERO. Which blocks make this?** The buttons of a booking role ("ask by kind" in Customize). A company builds the same without us. No type, trade or role is named in the code; proven on made-up jobs, jigs and job lines.

## What the first form did wrong
It took the Task out of the design, which gave the Tasks behind it other numbers. An own button keeps a digest of its Task, number included. RUN: a chain written on b8ffbb94cf with own buttons on "Cancel ... by kind", on a Task added later and on "Change how many" is refused by the upgrade at f4a86d3cf8 (twice `INCOMPATIBLE_TYPE`, once `RETIRED_TARGET`). On this branch the same chain is `applied`, all three buttons still in the design.

## What it does now
- `booking-slot-kind.ts`, `editor.ts` and `surface-contract.ts` are main's again. RUN: the designs of the job alone and with lines have the same SHA-256 on main 19cfb859f3 and here.
- The page sees operations, queries and pages, but no links. The place that sees them is the loader of a release (`request-runtime-view-service.ts`), which reads the stored design. There `neverAnswered` (`booking-kind.ts`) asks `isLineType`, as the refusal does, and the view carries the operations that refuse every answer. The refusal is unchanged for workflow, assistant and API.

## Every place that offers a Task
- Page of the record (buttons, next step, menu) and opening its Task: `firstStepGuardHolds`. Withheld. RUN.
- The company's own button, drawn or opened: `availablePopups`. Withheld. RUN.
- Buttons beside each row of a list or line table, or on a form: `loadRowButtons` asked neither of the two; it now asks too. List RUN, the others are the same function.
- A scan: asks `availablePopups`. RUN: it only goes to the page. It never started a Task that asks for a live booking, before either (READ). Filling in from a file asks the same function (READ).
- Ticked rows, and acts of engines: never had it. RUN. Bare under "More": not drawn, because the Task in the design owns it. RUN.
- Customize and the assistant's drafts: no choice for a new own button; one that is there can only be taken off. RUN (unit). Arranging the buttons of a page still lists it, so that a stored arrangement stays valid; it has no effect (READ).

## Gates (this sandbox: Node 22.24.0, not the pinned 22.22.2; PostgreSQL 16)
- Each check taken out by itself turns `count-button.test.ts` (PostgreSQL) red: `firstStepGuardHolds` "the page of the job offers it", `availablePopups` "the own button is still drawn", `loadRowButtons` "a row of the list offers it", the loader's line as the first.
- PostgreSQL, 25 of 25: `count-button`, `kind-count`, `kind-count-doors`, `batch-277-kind-bare`, `booking-slot-ui-tasks`, `presentation-list`, `own-buttons-clicks`. Unit neighbours 289 of 289 and 334 of 334.
- Both type checks, eslint, prettier, `regen-shared --check`, `check-expected-red.sh` clean.
- `test/architecture`, the files that name what this touches: two reds. `ci-checkout` "a job whose tests name an older commit fetches it": this clone is shallow. `repository-hygiene` "matrix lock and legacy-process waits fail busy at their bounded deadline": red here in the first form too. Not run: `test-lock-observability` (runs out of time here). These three are the orchestrator's to run.
- BATCH-300: this branch no longer touches `booking-slot-kind.ts`. Tried with `git merge-tree`: only derived lists conflict (`ci.yml`, `package.json`, reachability): take main's side and run `regen-shared.mjs`.
