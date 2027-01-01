Verdict: ACCEPT
c79c1f2302e4699692f965921e5fc1b1103b24e0

Independent Git read of BATCH-309 from BATCH-308 at f9fe04076414c3181b801e630d21e736edab7d90. This covers the joined changes and repairs through the two control entries on this commit. I did not run tests or mutation controls.

## Must

None left from this read.

- Rule Zero. Stock corrections now get offered values from the shared field declaration. Opening stock cannot be passed as a correction. The shared action result tells the page when a notice merely names the single record it opened. A second type with the same ID counts separately. Other notices and warnings remain visible. The setup check recognizes the destination and next steps.
- Stock and rights. Company choice goes through the last page before assuming one company. A hidden place status no longer gives different answers for usable and held places. The correction still takes the rights to create and post, and the second check runs under lock. The owner's reason setting remains with the company. A workflow removed from a release cannot pass its old role to a new one with the same name.
- Bills. The quantity check keeps the source line type through review and locked issue. Older bills keep both their type and ID. The trial void checks the company, declines an ambiguous ID and always rolls back. History checks the viewer's rights to the line, quantity and number. The test covers an earlier posting whose quantity is now hidden. Both price paths preserve the warning field alongside tax and older bill warnings, so an automatic issue stops.
- Advance approval. The payment, application and bill are checked on their live rows in the signing company by standing_paper_value. The new read uses the declared company, record and archive columns, locks the row and refuses missing or ambiguous results. The application must link the exact payment and bill. Its amount must equal the payment and the bill must have no balance left. Issue uses the same company check for the day, currency and total. The count and the deferred verification share the check. The payment tests move each row to a different company, change each link separately and include a second company's bill with the same ID.
- Join. The snapshot preserves the changes from both parents with the corrected 0517 and 0519 definitions. The last commit adds only the two control names in order. I checked their phrases in the final standing_yes_figure. No later definition replaces them. The billing fixture restores the changed movement. The judge still checks every operation.

## Should

Keep a test where a single review carries older bill, printed tax and price differences together. Keep the execution evidence for the actual head beside this read. Static checks cannot prove the database replay, simultaneous issue and rollback, or that each control failed for the intended reason.

I counted 10,482 original control targets in 888 manifests. Each occurs once. All referenced files exist. The 149 entries of the 13 changed manifests have the named cases. The 3,488 migration entries equal 3,363 classified and 125 named. The 2,126 database files are assigned. The 917 numbered groups match the scripts and four lists of 230, 229, 229 and 229. The 839 core unit entries are distinct. Only billed-arrivals.test.ts and standing-wish.test.ts use the fallback time.

## For the owner

No new login, role, user permission or background job. The new table program_wishes keeps what an app requests for its company and connection. A request grants nothing. The pilot still keeps programs from booking or paying on their own. If opened later, a program could book and pay a bill it helped create, up to the signed limit, without a person reading it first. A payment is recorded in the books. No bank is instructed.

- 0513 adds left_at to workflow_roles. The new internal workflow_roles_left trigger marks a role left behind and clears pending choices. The page login still reads workflow_role_standing, now with the reason the role remains.
- 0514 gives the page login stock_reasons_shown and stock_reason_set. Members can read the setting for their companies. Only the owner can see the latest 20 changes or set the choice. The choice and its history are saved together in inventory_posting_configurations and stock_part_switches.
- 0515 changes staff_act_opened. Add stock and Take off stock start closed and open separately for designers. A correction can change both stock and books. 0516 changes staff_open_change_kinds and staff_member_opened. Designers can propose names, editable links, history and trees for approval by another person. History can show who changed a record. A trip can include resources, slots, sets and places. Totals from below require views and exclude book cost.
- 0517 gives the page login stock_line_out with a line type, open_item_outside_books and open_item_void_tried. They count delivery quantities, find older bills and test whether a void would work without retaining it.
- 0518 gives the program login program_wishes_say and the revised program_asks. The page login has the revised standing_yes_askers for the owner. The module login has standing_wishes_open to ask whether requests are open.
- 0519 adds written_xact to ledger_entries and standing_ask to ledger_approval_grants and open_item_approval_grants. The approval issuer has new forms of ledger_attest_approval and open_item_attest_approval that identify one use of a signature. The triggers check the use. Internal functions standing_issue_of, standing_pays, opened_key, standing_pays_pairs, standing_paper_value, standing_runs and standing_pays_its_own find the issue, payment, steps, links and amounts and check whether the same program can both make and pay a bill.
