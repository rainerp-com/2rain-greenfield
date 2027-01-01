# PUBLISH-CLEAN: the trials of a version get a place of their own

Design of slice 2 of PUBLISH-CLEAN-1, 1 January 2027; built the same day (docs/execution/packets/PUBLISH-CLEAN-1.md). Slice 1 (what a check that was cut off left goes away by itself) stays. Built otherwise than first written here, and put right below: a trial place has no pointer at all, and the federation service is gone.

## Today
Before a version goes live, `PostgresReleaseVerificationService` tries every type and act of it with trial records, in the company's own environment, each committed and archived at the end. What all companies of a business share (items, locations) so stands in everybody's lists, search and choices for up to two minutes. Each trial record also leaves, for ever, an archived row, its change documents, an event in `trust_outbox` and a row in `workflow_event_sources` of the company. It takes no number of a series: the check numbers by sentinels (`verificationSentinel`).

## Decision: a trial environment beside each company environment
Same database, same tenant, same tables. Row security of the module tables and of the change documents asks tenant AND environment, so **nobody who works in the company's environment reads a trial row**: list, search, report, choice, file, app, workflow. That is the wall that parts two environments today, not a new one. What is NOT behind it is a definer function that asks for the tenant alone: `business_calendar` is one (point 6). I have not gone through them all; before code is called done, each definer function that reads records, events or environments is listed from the database picture, with what it asks for, and one that asks for the tenant alone is cured or explained. First count, from the database picture: of 1,376 definer functions 39 read a table with an environment and never name one. Read by their names and tables they go by a key of their own (a session, a connection, a mailbox) or are sweeps; two read whole module tables ("Limits" below).

**Tried on 1 January with the code as it is** (a throwaway test, no line of the service changed; 4 cores, database on the same machine): an environment with nothing in it but its row and its empty pointer, the candidate staged there, the whole check run there.

| | shipped application | combined business (86 types) |
|---|---|---|
| stage the candidate there | 0.6 s | 2.0 s |
| scenarios | (14.8 s with archiving) | 39.9 s |
| archive | | 16.1 s, 1,779 records |
| scenarios passed | all | 756 of 756, as in the company's own |

The physical tables are shared, so storage that `prepare` made for the candidate is what the trials are written to. No storage is prepared a second time.

## What is built
1. **Migration (0513, provisional; numbered at the join).** `platform.environments.trial_of uuid`, null for every real one; one trial environment for each, same tenant, never of itself or of another trial one. A trial environment gets no row in `active_release_pointers`, and a trigger refuses one: nothing is ever served there, and nobody can sign in to it. `platform.trial_environment(tenant, environment)` makes it or finds it and is called on the installer's login alone.
2. **The rights of the check.** A design with an entered quantity asks the real policy, as the identity the check runs as. The same function makes that identity's roles and grants in the trial environment equal to those it holds in the company's, at each check, adding AND taking away, with the key of the role (rules leave roles out by key) and the company a membership is limited to. That one identity and nobody else. Never more: otherwise a check passes there that is refused here.
3. **The road.** `ensureReleaseAdmitted` and `admitReleaseVerifiedHere` (all four callers: start, Customize, staged upgrades, staff worker) run the scenarios in the trial environment. Workflow programs are tried and stored in the company's environment as now: they make no record.
4. **The proof.** The evidence row has named where it was executed since 0013 (`executed_environment_id`, `executed_evidence_id`; ADR-0033). The row of the company's environment names the trial one. Order: the staff worker's witness, the trial row, the company's row. The database holds the link: the row named is the row itself, or one of its own trial environment with the same release root and the same result digest. The federation service, which nothing we ship called, is gone; its tests prove each company in its own trial place.
   **A stop between the two rows.** The next try takes the trial row for the same release root and runs no scenario again; the staff worker only after its witness holds that digest, as now. The trial row is read WITHOUT the question for workflow evidence, which never stands there. Where the design has workflows, their programs are tried again in the company's environment, and the company's evidence and its workflow rows are written in one transaction, as today. So no company row ever stands without its workflow rows.
5. **The lock** stays the one of the company's environment; the trial context is told which one that is. **Left trial records are looked for in BOTH environments**: the clean-up at the start and by the worker (`unfinishedChecks`, `clearUnfinishedChecks`), the recovery before a check and `ownLeftoverRecordIds`. A program from before this slice left its own in the company's, perhaps by the very stop that brought this one. `leftByUnfinishedCheck` (the set-up of companies at the start) asks the company's, as now.
6. **Who lists environments**, all three places: `workflow_environment_ids()` leaves trial ones out; `business_calendar` "shared" does not count them (or every company would read that another business shares its calendar); the staff realm check refuses one. The name of a trial environment is made from the ID of its company environment, and `ensureScope` refuses one with `trial_of`: no start ever serves from it.

## Is the check weaker?
Same scenarios, same candidate, same interpreter, same archive of every record at the end, and a refusal there refuses the version here. Three things differ:
- No real record stands beside the trial ones. What only that could find is a clash of a trial value with a real one: a false alarm.
- There is no live pointer there. The program would refuse loudly. **The database may go quiet**: `reservation_stock_keep`, which runs for every trial record, `booking_guard_plan` and `stock_marks_fixed` find no plan and say nothing, and 756 passes cannot show that. The design's reader found no scenario that one of them refuses today. The list of every reader of the pointer that a scenario reaches, with what it does at "no release", is made and in the record: only `reservation_stock_keep` loses its plan, and it has nothing to refuse there.
- Rows go to the same tables under another environment. A table, column, rule or index that is missing or wrong is found as now.

Control for each: a version that is refused today for (a) a storage fault, (b) a right, and a guard of the database, (c) an archive that is refused, is refused in the new place with the same code.

## Limits
`module_table_exceeds` counts a whole table, whosever rows they are: above 10,000 the search key of a type is not built anew. Trial rows count, as they do today: with 870 locations at a publish that is about twelve publishes of a large design. This slice makes it no worse; 2b is the cure.

## Against the other ways
- **Hide them from every read**: a mark on every module table and a condition in every policy, and also in every definer function that row security does not hold, and in each new one. One forgotten is a leak nobody sees. Each read of everybody pays. Events, outbox and archived rows stay in the company's environment. No second gained.
- **One transaction that is taken back**: the scenarios use several connections, and rules that are judged at the commit would never be judged: weaker.
- **A tenant of its own**: parts no more than the environment does, and the package revision (kept by tenant) would be stored twice.

## Time at a publish
This slice: 1 to 2 s MORE (staging), measured above. The archive stays, for it also proves that every type can be archived. Then, each a piece of its own, in this order:
- **2b**: nobody sees the trial rows, so most need no archive: one record of each type and what hangs on it, to prove the same. Expected: most of the 52 s of finding publish-takes-minutes.
- **2c**: a version that changes nothing the scenarios read (a page, a role) counts the proof of the live one: advice 1 of that finding. It changes what goes live unchecked, so it gets a design and a read of its own; nothing here decides it.

## Proof
- `verification-kill-child.ts` at each point: nothing live in the company's environment, at once, without a clean-up. The next publish goes through.
- A kill between the two evidence rows, for a design WITH a workflow, by Customize and by the staff worker: the next try goes live and runs no scenario again.
- Trial records left in the company's environment the old way, then a start of the new program: none live.
- A second person's list, search, report and choice of a type made up in the test, and of items, read all through a publish: not one trial record. Also nothing new in the company's change documents, outbox and workflow sources, and its next number is the next number.
- Controls: trials in the company's environment again (the second person sees them); a right more in the trial place; a release on a trial pointer.

## For the owner's list
One new column, two functions (one for the installer alone, one that only triggers call), four triggers, and a proof that is held to the same version and result. No login, no right for anybody, no tick. Nothing opens. Backups grow as they do today: the trial rows are as many as now, under another environment. What earlier publishes left archived in a company's environment stays there.
