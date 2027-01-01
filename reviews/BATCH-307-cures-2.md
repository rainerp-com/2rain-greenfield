Verdict: ACCEPT
955b5576ec2e9ae949fc7033c39dcf6bdad38011

Read: 4f2624dc33..955b5576ec, five commits, 15 files. By git only; nothing was run.

## Musts
None.

## What was asked
**Tests alone?** Yes. Fourteen files under `test/` and one line in the record of ARRANGE-MENU-1. No program, migration, right, money, or list in `test/architecture`. RULE ZERO is not touched.

**Is anything weakened, or a fault hidden?** No.
- a34ccc243, the pin of `declareMenu`: `main` does not have this kind, so no stored change can be read another way. The pin held one group; the example has two, and has had them since 924a85796. `statedMenu` makes exactly the two IDs now pinned. Taken out by hand with the reason in the record, as `change-kind-ids.test.ts` asks.
- f982bc16c, the calendar: the books of `monthly-books-world` are kept in UTC and their assistant counted in America/Edmonton. In the real sign-in the assistant reads the calendar of the conversation's company (`staff-chat.ts`, `readCompanyCalendar`), on `main` too. So the fault was the test's. `say-entry-limits.test.ts` is now the same as on `main`.
- c76187374, five lists, each reason checked:
  - `addRecordType.one` only names the form (`record-expansion.ts`); no ID comes from it.
  - `openItemAdopt.paperVoid` is raised in `open_item_adopt_check` (0506) and never written as the reason of an entry.
  - "More columns" only scrolls (`surface-client.ts`).
  - `staff_upgrade_answers_state` (0511) counts `PENDING` with `withdrawn_at IS NULL`.
  - `declareMenu`: `referencedIds` passes over what it names. `left-out.ts` now demands that NOBODY is asked for such a kind, so it is a check the other way round, not a gap. One kind alone carries `goesOn`, and `customization-upgrade` proves that it compiles on the version without the list.
- 21d376c7d: the wait for the next minute reads the clock again, and the assertions stand. `workflowSourceRows` asks `here` since this batch (not on `main`), so the stand-in of `person-ask` had to answer it; the assertions stand.
- 955b5576e: 20 s became 180 s for one page load, as the presses beside it have on `main`. It is a wait, no promise about speed. `main` has the same 20 s and the same slow place: `billSteps` reads the whole design again for each action, and that file is unchanged here. The commit says so openly. The times it gives (6.5 s and 7.4 s) cannot be checked by git.

## Shoulds (none holds up the landing)
1. `say-entry-spread` uses `assistantOf` too, but its world (`said-account-world.ts`) is provisioned in America/Edmonton. There the cure turned the mismatch round: the assistant counts in UTC, the books in Edmonton. Harmless today, for its dates are all in 2024 and nothing in it says "today". Cure: let `assistantOf` take the calendar, and let that test give its own.
2. `person-tell.test.ts` line 145 still gives its program America/Edmonton over the books in UTC. Give it `BOOKS_CALENDAR`.
3. The slow first load of Customize is written only in a commit message. Put one line where open work is kept: `billSteps` in `bill-rules-draft.ts`, the buttons read once for a design and not once for each action.

## Not shown, and for the full run to show
The last commit names them itself: `reworded-kinds-1` to `-4` with the changed `left-out.ts`, `staff-customize`, `stored-start-kinds`, `stored-start-removals`, `work-plan`, shards 795 and 808, and the type check of the database tests. This ACCEPT does not stand for them.

## For the owner
Nothing.
