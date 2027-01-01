# CHANGE-JOIN-1 — Change a live setup and keep existing work

Status: BUILT. Combined build and release checks remain with the batch.
CI tier: pull request
Branch `packet/CHANGE-JOIN-1`. The live-change tools stay closed at ordinary sign-in.

## For the owner

If a form now needs a reason, the review shows which older records still
lack one. The person can check who may change them and confirm a value
for the blanks. Somebody else's edit stands. A retry uses the saved answer.
Giving a staff role back checks the company and the rights of the person
who asked, including when someone else approves the change.

The existing Customize blocks do this. All record types use the same rules.

## The joined part, done
- CHANGE-1, CHANGE-MUST, CHANGE-ACT on `packet/BATCH-307` at 955b5576ec. Migrations 0512 and 0513, rungs 423 and 424 (provisional).
- **Eight musts of three readers cured.** CHANGE-MUST: a link is asked in an edit only where whoever edits can choose it (`older-links.ts`; refused too, my decision: in some stages only, kept from a role that edits, or resting once billed, booked or sent); a closed part is closed alone, in the database and the worker; a box that is asked is not hidden from who edits. CHANGE-ACT: a signed action asks for no link; the approver reads who writes the box. CHANGE-1-S1: a calculation that fills in a value holds money; no right comes back by an ending (`live-rights.ts`); “it wrote nothing” is not said where the play stopped.
- From `recover/CHANGE-JOIN-1`: archived records are counted apart, a yes is not asked for while a must is empty, given yeses are counted too, the star in the edit form, names of links, and the **twelve chains** (`live-joined-1` to `-4`).
- A line that a button makes is asked for the new must as well (`document-generation.ts`).
- 60 test files of others changed their shard number (line 1), so that a run leaves 960 files; `scripts/pack-postgres-shards.mjs --repack` would do it with more moves.

## Run, and green
- PostgreSQL on 16fb06df1a, 29 files: all `live-change*`, `older-may-lack*`, `action-asks*`, `live-joined-1` and `-3`, `live-chance-records`, `under-way-kept`, `signed-move`, `outside-form`, `program-app-ask`, `company-rule-setup`, `closed-parts-in-sets`, `staff-closed-alone`. `live-joined-2` and `-4` were red there, cured, and green on d00407c9f. `approval-steps-closed` green after its list was put in order.
- Unit: `live-read-s1`, `live-joined`, `live-change`, `older-links`, `older-may-lack`, `action-asks`, `signed-move`, `taken-off-options`, `closed-parts-kept`, `lost-unit-design`, `declare-follower-customize`.
- Both type checks before d00407c9f. `regen-shared --check`. The three pictures of the database were made again.
- All 67 architecture files: my four reds are cured (the parts of `test-reachability` about shards, `must-readers`, `expected-red-live-target`). Red for this machine: `ci-checkout` (short history), `dependency-boundaries`, `repository-hygiene` 10, `test-lock-observability` (Docker, root).
- Controls, before the merge of 307: the three of this lane, `ch1-approval-goes`, `signed-move-approval-values`.


## What came after the first join

- The review describes what a change takes with it. Both halves travel
  together through undo. Each member is checked against its own company.
  At f5585eb349 the six selected controls passed in 53125072474.
- CHANGE-FILL-1, CHANGE-FILL-2 and CHANGE-FILL-3 count the older records,
  check the edits again at the time of the write and keep the answer with
  its confirmation. A different sign-in, company, change or batch cannot
  spend that confirmation. The database cases passed at c19ef41c86 in
  53134915223. The saved-answer controls have their own run.
- CHANGE-RIGHTS-1 and CHANGE-RIGHTS-DB-1 compare the designs on both
  sides. The worker and database each check who holds the rights being
  returned. The four database controls passed in 53135041794.
- The database changes on this branch are 0512 through 0515. The final
  order is recorded on the batch branch. No new grant or sign-in is
  requested for the customer. A new rule for posting or paying by itself
  is outside this change.

## Remaining evidence

Use the combined build and type checks, the browser cases for what
reviewers see, the refreshed database snapshots and the full batch run.
The later work for calculations, document buttons, money, stock and
signatures is tracked separately.
