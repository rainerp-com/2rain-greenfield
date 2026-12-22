Verdict: ACCEPT
SHA 4b9553315ebb3f1e8c1cb4b6c88a9398c7646277

Read: the packet's own six commits after `e8fb37066` (merge of OWNER-REPAIR-1 into BATCH-251L), the design `claude/design-SHARED-LISTS-1` slices 1 and 2, the brief and the record. By reading only; nothing was run.

## What this packet is, and is not
It does NOT let one person share a saved list with another. "Shared" means records every company shares (contacts, items, locations). It builds: a list or record page opens although a linked name may not be read, that name reading "not shown to you"; and home opens in the person's own company. So there is no sharer, no recipient, and nobody "may change or delete a shared list". Those questions stay open for whoever builds saved-list sharing.

## Blocking defects
None.

## The questions asked
- **A record, field, count or filter value they could not see alone?** No.
  - The withheld name is left out of the request (`list-declaration.ts` `declaredListArguments`), so the server never sends it. The gateway still decides again on every read; the page's question beforehand is only advice.
  - Sort, search, a filter or view on that field, and "filter by this linked record" are refused by `needsWithheldName`, for the page, tab counts, saved-view counts, export, home tiles, home figures and the home digest. `declaredListArguments` throws if a caller forgets. Without the label the gateway has no such column to sort by either.
  - The stored ID is not printed: cell, title, status, CSV and record page all give the fixed words; no filter link is made, because its record ID came with the label. Rows, amounts and quantities now visible belong to a list the person already holds.
- **A link to a record one company owns** (`semantic-query-gateway.ts`, `authorizeSharedListProjection`) is now decided for the companies the list reads. The join is held to exactly those companies (`legalEntityReadScopeJoinConjunction`, `module-runtime-interpreter.ts:17948`), and every company must be granted. Not wider than opening the record itself.
- **Losing a right or leaving.** Nothing is stored. Each request decides live, so a lost name disappears at the next click and a lost role closes the list. An open task is checked again before each page of it (`surface-composition.ts:3773-3783`).
- **A field later removed or renamed.** The column refers to IDs, so a rename changes only the heading. A list pointing at a removed or retired label query is refused at design time (`surface-list.ts:216-235`, `:333-343`), and at run time a missing query is refused loudly by the gateway. No path drops a filter and shows everything.
- **Company and environment.** Home offers only what the company list returns, which policy limits to the person's own companies; a foreign company in the address still gives `WORKSPACE_COMPANY_UNAVAILABLE`. The tenant and environment conditions are untouched.
- **New grants, permissions, roles, migrations, dependencies, AI exceptions:** none. No file under `db/`, no policy, role or grant code.
- **Generic?** Yes. It works from the list and page declarations, with no record type or industry named. No Customize kind is added, so a list drafted by the visual builder or the AI drafter gets it with nothing to draft. The question-answering assistant does not have it yet (note 1).
- **Owner rulings.** None taken; slices 3 and 4 (the tick on a role) are correctly not built.

## Non-blocking notes
1. `operations-agent/session.ts:1558` still asks for every linked name, so the assistant refuses a whole list the same person can now open on the page. Loud, and less rather than more. List it.
2. `assistantCompany` and the sidebar's company use the same entry, so both now settle on a company from company access alone (before, the stock read was needed). Every read inside is still checked. The record does not name this effect; add one line.
3. AI employees and approved workflows also gain the company-owned link name, inside their one company and only where they already hold that read. Same line.
4. "Tasks on lines with a hidden name are not offered" is true for tasks bound to the lines. A task that uses the lines without declaring it (an order's Invoice), or any task when a header field is withheld, is offered and then answers "Task unavailable" (`applicable` does not look at `fieldNamesWithheld`). Loud.
5. The refusal at `surface-composition.ts:3774-3777` is what stops an Invoice over lines the person cannot name. The new test stops earlier, at `applicable`, so nothing in this packet would go red if `|| child.namesWithheld` were dropped there. Add one case: order page, `item_read` withheld, press Invoice, expect `COMPOSITION_TASK_UNAVAILABLE` and no executor call.
6. In a list, a row with no link also reads "not shown to you"; on a record page an empty header field reads a dash. The record's "a dash means there is no link" holds only for the second.
7. A printed document whose header names a withheld linked record (an invoice's order) still prints, now with "not shown to you" where a dash stood. Honest, but odd on a customer's paper.
8. A column naming the person's own company reads "not shown to you" for a one-company role: the label question is not the company-list question. It hides too much, never too little.
9. When the name is the list's title, every row link reads "not shown to you" and rows cannot be told apart.
10. One extra decision per linked list, per home tile, on every page. They should come from the page's one read of the grants; not timed (the record says so).

## Controls
All five `original` texts occur once in their file. Each removes what it names:
- `shared-lists-own-company-link`: genuine; the company leaves the question and the read is denied.
- `shared-lists-home-other-company`: genuine; it drops the limit on the company list, on which home now depends alone.
- `shared-lists-hidden-name-prints-id`, `shared-lists-hidden-name-orders-rows`: genuine.
- `shared-lists-task-on-hidden-lines`: genuine for the offer of a row task; it does not cover note 5.
There is no control for search or for "filter by linked record"; the unit test covers both.
Existing tests changed: two in `surface-data-binding` go from a dash or a failed section to the new words and also check that the name or ID is absent. Not weaker. `staff-published-assignment-part-1` (the three refusals) is untouched.

## Join notes for `packet/BATCH-253` (tried against `64b706de5`, without a working tree)
Nine files conflict: `ci.yml`, `component-registry.ts`, `list-declaration.ts`, `surface-launcher.ts`, `package.json`, `run-matrix.sh`, `expected-red-live-target.test.ts`, `reachability-producers.ts`, `owner-clicks-repair.test.ts`. By meaning:
1. **`list-declaration.ts`, `declaredListCsv`: keep both rules.** `const all = orderedColumns(list, viewId).filter((c) => !c.charge);`, then split `all` into `columns` and `hidden`. Taking only one side either exports running charges or drops the line that says a column is hidden.
2. **`surface-launcher.ts`, `renderLauncherTiles`: the early "Nothing here for your role yet" return must not swallow the starter panel.** Put `starterInvitePanel(data.starter)` before that sentence too, or skip the sentence when a starter is offered. Otherwise an owner of an empty app loses the way into the starter.
3. **`component-registry.ts`, list cell:** the withheld-name branch and the two charge branches both stay; put the withheld name first.
4. `firstListRecord` (new in 253) builds list arguments without `withoutLabels`. It then answers "no record yet" for a person missing one linked name, and the starter says "First add a ...". Pass `withheldListNames(...)` to it; it matters only for a person who is not the owner.
5. Merges cleanly but look: `surface-composition.ts` must keep `namesWithheld` / `fieldNamesWithheld` in `taskRows`, `applicable`, print and the task re-check (all present in the trial merge). Any new 253 code that reads a section's rows to act on them must treat `namesWithheld` like a failed section.
6. Shards 189 and 190 are both taken in 253 (it uses up to 199) and 253 already moved the repair journey to 192: keep 192 there and give `shared-list-names` the next free number.
7. `CLASSIFIED`: this packet adds no migration control; keep 253's 1563 and let `regen-shared` confirm it. In `reachability-producers.ts` add only `withheld-list-names.test.ts` to 253's lists.
8. After the join run `shared-list-names`, `owner-clicks-repair`, `starter-install`, `surface-data-binding`, `withheld-list-names`, `charge-so-far` and the five controls.
9. The record is right that slices 3 and 4 wait for the owner; carry that line into the batch record.

## Not verified
- No test, control, typecheck or browser run was repeated; the record's counts are taken as claims.
- Whether other surfaces with their own loaders (board, calendar, map) say anything for a withheld name: they are unchanged and keep refusing.
- The time the extra questions take, and phone width.
