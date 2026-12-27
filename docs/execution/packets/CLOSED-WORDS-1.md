# CLOSED-WORDS-1 — every refusal a person can meet says what stopped it and what to do

Status: CODE FINAL (gates green in lane; waits for its one full review)
CI tier: pending full
Branch `packet/CLOSED-WORDS-1` from `packet/BATCH-277` 13bc904ac. Words only: no rule, right, figure or migration changes. Findings F6 and F7 of TASKS-BOOKS, "Words only" and the archive line of TASKS-RENTAL and TASKS-BOOKS. No question to the owner.

## What a person reads now
- **(a) A closed month:** "The books are closed through 31 January 2026. Use a later date, or ask who may reopen them."
- **(b) Closed too early:** "A month can be closed from the day after its last day." A step that the database refused by name never says "Earlier steps may have committed"; steps before it "are done and stay done".
- **(c) A list that is not theirs** is not in the menu. Its address says "You may not open Customer invoices. Ask who gives out roles here.", the same for a record that is there and one that is not. A company they do not work in keeps "Company access required".
- **(d) "Ready to check"** says "is billed at its start" or "at its end" as the price rule says; a rule that is gone says neither.
- **(e) A hand-over taken back** names the linked job: "Delivery job Deliver L-1 is linked to this hire and stays “Done”. Move it yourself where that no longer fits."
- **(f) An archive** names every kind in the way and the first three records of each that the person may see; of a kind they may not see only that something is there.

## The list, `apps/web/src/refusal-words.ts`
- The 1,152 codes of the database’s live functions and 509 of the services were read by script. Each has its own sentence, one from a table that was there before, or that of its kind: changed meanwhile, a missing right, busy, input, set-up missing, an inner check (this one gives the code to pass on).
- The older tables speak first. The list is asked only where the page would have drawn "Save unavailable" or "Operation refused"; the diagnostic code of the page stays. No value of a refusal is shown, but the last closed day.
- A missing right does not claim that nothing was written, and such a step keeps the cautious text beside its sentence. An unknown code keeps today's text.
- `test/architecture/refusal-words.test.ts` keeps it whole: a new code without a sentence turns it red by name; so do a code listed twice, one nothing raises, and a sentence with a hole in it. Files that never answer a press stand there with the reason.

## Functions that change
- `refusalSentence` (plain-refusals.ts), `renderApplicationDiagnostic`, `messageBody`; `typedRefusal` and the refused step in surface-composition.ts; `stepActionRefusal`, `madeRefusal`, `repeatRefusal`, `runRefusal`.
- `closedLists`, `linkedRecords`, `openCompanies` (linked-records.ts), `loadShellMenu`, `resolveWorkspaceEntry` (says which companies refused), `notYoursPage`.
- `billedWhen`, `whyNow`; `linkedMovesThatStay`; `blockedBySentence`, `assertNoActiveDependents` (gives every link in the way, in the same one statement).

## Where it meets the neighbours
- ROLE-LINE-1 says the sentence of a rule on a line (`MODULE_VALIDATION_OPERAND_UNREADABLE`): here is only a general one, behind theirs.
- **The join:** a piece that brings a refusal code adds its sentence here; the test names the code. Do not leave the code out of the test.

## Decisions
- A Task whose first step the database refused by name closes its journal, after the check that no receipt exists: before, its record page went on saying that the step "may already be done".
- The menu asks each list once per page from the rights that page already read; above ten companies it leaves the menu as it is.
- The menu test of `surface-data-binding` counts reads, no longer the menu's question. Journeys that clicked a list that is not theirs now open it by address, and the menu is checked not to name it.

## Filed
- Refusals the database words without a code ("move approval release changed") cannot be listed by a code; they keep the general text.

## Controls
None added: words only. `publish-speed-archive-restrict-one-statement` (PUBLISH-SPEED-1) points at the new line.

## Gates (Node 22.22.2, PostgreSQL 16 en_US.UTF-8)
- PostgreSQL, 37 files, 305 tests, 0 failed on the last run of each: `closed-words` 6 (the scenes of (a), (b), (c), (e), (f) pressed on the pages); hires, stock, books, bank, merges, names, roles, orders by clicking (`owner-clicks-repair`, `three-in-one-repair-billed`, `proof2-make-staff`) and the signed-in pages (`staff-books-start`, `staff-receipt-payable`, `tasks-survive-staff`). After most of them ran, two small changes followed: the right is asked before a linked record is read, and a page's own naming field is asked of the composition; `closed-words` ran on the last code.
- Unit: 7,379 passed, 0 failed (one file was stopped by the sandbox's memory limit and passed alone), without `dev-environment`. On the last code again: 368 of unit, page contract, `surface-data-binding` and the list's own test.
- Architecture: `refusal-words`, `surface-runtime-seam`, `surface-data-binding`, `surface-grammar-conformance`, `test-reachability`, `expected-red-live-target`, `request-runtime-view-boundary`, `business-calendar`, `press-undo-tables` green. Browser: the two form tests of `surface-data-binding.spec`.
- Types, eslint, prettier, `regen-shared --check`, `expected-red validate`: green. The re-pointed control went red and was restored.
- **Red only for want of Docker, for the orchestrator:** `repository-hygiene` "matrix lock and legacy-process waits fail busy at their bounded deadline"; `dependency-boundaries` the three "matrix ..." and the four "ephemeral PostgreSQL is removed after ..."; `dev-environment` "dev readiness probes TCP", "a signal while the container command is in flight", and the two "the dev command exits ...".
- **Not verified:** hosted CI; the other architecture, compiler, integration and browser files; (d) on a database with a month billed at its end (a unit test holds its words).

## Test it yourself
1. Close the books through last month, open a draft invoice dated in it, press Issue: the day and the way out.
2. On the company page close the books through today: "from the day after its last day".
3. `PATH=/tmp/fakebin:$PATH ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu node --import tsx --test test/postgres/closed-words.test.ts` (4 minutes).
