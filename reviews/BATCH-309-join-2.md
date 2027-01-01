Verdict: REVISE
664870329a1a4f12155314fb618c615d1742d4ab

Independent provisional read of BATCH-309 from f9fe04076414c3181b801e630d21e736edab7d90. This covers the four pieces and the join at this commit only. I read the changes in Git. I ran no tests.

## Must

1. The stock action asks a page editor which reasons the engine accepts. In stock-correct-step.ts lines 368–398 and 465–474 the first matching document editor wins. Without its list, even OPENING passes this check as text. That code means opening stock to the posting engine. This breaks Rule Zero. Put the choices in a shared field catalogue that any action and editor can read. Always exclude OPENING from corrections. Prove the same answer on an invented type with no editor, with editors in another order and with OPENING sent by hand.

2. The page has a private signal from one producer. In docgen-capability-executor.ts lines 1478–1485 only the built-in, single-result path adds namesMade. In surface-composition.ts lines 9673–9684 the page casts the result to read that count and decide whether to skip showing the notes. There is no shared declaration. This breaks Rule Zero. Keep all notes visible, or describe a note that only names the new record in the shared action result for every producer and block. Try both a company-made type and a supplied one. An extra warning must always stay on screen.

3. Someone allowed to see a place's name alone can learn whether it is usable. In stock-correct-step.ts lines 864–877 and 1148 the raw usable state skips the row before any check of the right to read the field. A held place adds a row saying the value is withheld. Check visibility first and give the same answer in both cases. Keep the check under lock. Change only the hidden state in a test where the single place is chosen automatically.

4. A stock correction can choose the wrong company. In stock-correct-step.ts lines 225–246 and 912–921 the code checks posting rights only on the first page of recordChoices. Its default is at most 50 rows. If A is on that page and B is on the next, and only those two allow posting, the code treats A as the only company even on B's page. It shows A at review but omits the choice. Check every page before assuming there is only one, including at the locked check. Prove A and B are offered and a choice of B stays B.

## Should

- The join records two failing type checks. The type Of used in config-machine-walk.ts at line 566 was moved to config-machine-map.ts. Export and import it, then check both again.
- Teach the setup check in config-blocks-shown.ts lines 109–126 about nextSteps and buttons[].goesTo so it can account for those choices on a saved page.
- Add the owner's list to BATCH-309. Remove the old prediction of 0515 or later for ROLE-OUTLIVES-1. It is 0513.

## For the owner

There is no new table, login, role or user permission. There are three new database functions. One runs inside the database and two are called by the existing page login north_star_runtime. The public cannot call them.

- 0513 adds left_at to workflow_roles. The new trigger and function workflow_roles_left mark a role left behind when a workflow disappears from the live design and clear pending choices for it. A new workflow with the same identifier cannot use that role. A rest or an edit in place keeps it. The owner can see a left-over role in Clocks and sign to take it away. The existing checks workflow_roles_fixed, workflow_role_put, workflow_role_terms and workflow_role_gone change. The list workflow_role_standing is replaced with the same page access and adds the reason a role remains.
- 0514 lets members see their companies' stock reason setting through stock_reasons_shown. Only the owner can see the last 20 changes and use stock_reason_set to change whether an explanation is required. The change and its history are saved together for that company in inventory_posting_configurations and stock_part_switches. The existing setup function provision_inventory_scope leaves the company's choice in place. Old postings stay as written.
- 0515 changes staff_act_opened. The installer may open Add stock and Take off stock separately for designers. Both start closed. A correction changes stock and can change the books. The person must still have the rights to create the draft, create its lines and post. Neither action has advance approval.
- 0516 changes staff_open_change_kinds and staff_member_opened. People allowed to change the application can propose other names, links that can be changed later, change history and record trees from the start. Another person approves. History can show who changed a record. Totals from below require views to be open and exclude book cost. A trip action opens the underlying choices for bookable resources, slots, sets and place plans. Closing a kind stops new changes and leaves existing designs in place.
- A company can mark next steps and choose to open a record it just made through its saved page design. This adds no posting right.

## Join and evidence

The four migrations 0513–0516 match their source pieces byte for byte after renumbering. I found no lost line in the overlapping admission functions or merged page and test imports. The stock write uses the existing posting commands, receipt and transaction. I found no new calculation of money or separate commit of the lines. The owner setting takes the release lock and uses the trusted tenant, environment and company.

I checked c5f58c0348 and 4ee7f052c9, the helper moves, capability name, timings and test imports. The 2,118 database test files each have one shard tag. The 914 numbered scripts match the four CI lists and their estimated-time order. The 837 core unit files each have a place and time. Only the four customer B word pins for targets, prompt, schema and words changed. The base, compiled release and difference pins stayed put.

Each of the 32 controls in the changed evidence files names a test that exists and a source passage that occurs once. That cannot show the failure reason. Supply the joined build and both type checks, regenerated lists, schema and pin checks, affected unit, architecture and database results and controls that fail for their stated reason and pass after restoration. I found no separate design read for these four pieces in the supplied review refs or FOR THE LANE ruling in the range. The earlier join read stopped before a verdict. Later changes need a read at their own commit.
