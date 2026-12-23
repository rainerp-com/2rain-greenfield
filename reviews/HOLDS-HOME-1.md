Verdict: ACCEPT
6085ece26e96279ff94913d19826d56f066a309e
Base: packet/BATCH-261, merge base 1d16fd43a. Read whole diff. Pure functions run in a scratch copy; no database, container or browser.

## Blocking defects
None found.

## Answers
1. **Same figures with a shipment: yes, by reading.** With `...:entity.shipment` in the release `stockHoldBinding` returns the object of `fulfillmentBinding` itself. Every moved statement then takes the branch with the old SQL (consumed part, order-line condition, shipped facts, locks). Owner-built types have IDs that begin with `custom_`, so two owner-built shipment types change nothing. A missing balance, posted balance or link is refused, not read as nothing held. "A sales order's reservation is not an owner's hold" stays, as `${cols.own}`, in all five statements.
2. **Nothing found is said.** The check, the rebuild, the numbers at a place and the posting kernel now work without a shipment. Half a hold, or two of one, raises INVENTORY_POSTING_STORAGE_INVALID. The one `catch` left (release verification) existed before; it falls back to the slow cleanup order and says why.
3. **Rights: nothing wider.** Same capability, permission, read gates and queries. Reserve without orders is refused in words. A release without shipments gets the Release of a hold under the permission it already asks for.
4. **0263: same meaning.** One condition differs, and with the link it is the same text (`quote_ident` is what `%I` does). It is also redundant: the join is on `held_for_record`, which a sales reservation does not have, so leaving it out counts nothing extra. CREATE OR REPLACE keeps the REVOKE of 0260.
5. **Races: no lock or order changed.** Without a shipment the locks that were skipped are now taken, in the order used with one. A hold that lands during a rebuild makes its second comparison fail, and the rebuild is undone loudly, as before.
6. **Shipped application: unchanged, measured.** `compile-app-release --check` exits 0 and the release files equal the base. The three-in-one company, authored and compiled, has the same digest on base and tip (bfac7a08..., af0ab0a1...). The hold, its balance and the shipment came in one commit (3ea6b3573), so no stored release has a hold without a shipment. The stored-release and recorded-change tests in `part-for-record` pass; `stored-release-reads` itself did not finish here.
7. **Exit list: true.** 11 taken, 19 fail; what is left compiles; without sales alone 30 of 30. "One wire" checked another way: with the cost option taken out of the steps, the shipped application and the one without both modules fail in exactly the same steps, so the orders add no other wire there. Jobs and what follows it rest on the message of the Jobs step, which names the stock cost records.
8. **Tests and controls.** All 7 new controls and the re-pointed ones find their text once; kill names exist (subtests by their own title, as in other files); no name is used twice on the five other branches. Run by me and red for the named reason: `half-a-hold-read-as-none` and the three BOM-5 ones. The rest needs PostgreSQL; by reading each would be red for its reason. No test is weakened or removed. Typecheck clean on the tip.

## Small points (none blocks)
- `holds-ordered-for-removed`: `assert.ok(!('Incoming' in cells) || !('Open demand' in cells))` can never fail: the first flow renames Incoming to "Purchase orders". Assert that neither "Open demand" nor "Sales orders" is there.
- "May only become shorter" is a sentence, not a check: anybody can add a line. Pin the wires (one: the average cost) or an upper bound per wire.
- The exit test does not assert that what is left without BOTH modules compiles, though the record says it. It does (I ran it); add the assertion.
- No control for 0263 itself (raw error 22004 back) nor for a list figure shown as 0. The tests for both exist.
- `holds-equal-figures` compares free stock, the kernel's refusal and the numbers, not the page's Reserved and Available. Unit equality of the two lists covers that; say so in the record.
- For BUILT-IN-OUT-1: a sales reservation still live when the link goes has no record and no order line. Its Release says "released by its own record, not here", so nobody can let it go, and a partly shipped one counts in full (reserved 4, shipped 1: 4 held, not 3; a rebuild would write 4). Not reachable today. The re-baseline must release them first.

## Join notes, silent clashes first
**BATCH-262** (read at ab8e08043)
1. SILENT: it has its own 0263 (`booking_booked_record`) and goes up to **0268**, not 0266 as the record says. This one becomes 0269 or the next free number, with the control `rollback-counts-every-hold`, the comments, the record and a snapshot made anew (the snapshot merges without a conflict).
2. SILENT, RED AFTER THE JOIN: four more names fail in the exit test (I ran it on the merged tree).
   - "A job does not close while its unit is in repair" fails for "no jobs": a new step on the same wire. Put it on the list with that reason.
   - "Staff role Rental approver", "Staff role Rental clerk" and "The named role approves a rental quote" are NO wire. 262 names the right by the label "Rental orders read (Rental orders)", which exists only while the built-in orders make the short label ambiguous. Name it by `northstar.app:permission.custom_rental_orders_read` for this test, or let the step accept both. Do not write them on the list.
3. Shard 286 (and 287 and up) is taken there: pack with the script. ci.yml, package.json, run-matrix.sh and reachability-producers.ts conflict openly.
4. The engine files merge clean: no `cols.orderLine` and no new use of `binding.fulfillment` comes in; the merged tree typechecks; all control texts are found once.
**STEPS-2:** `line-stock-hold.ts` merges clean. `last-piece-held-twice` now stands in `takeIdentities`, still once, so it also guards the list's locks: run it again. SILENT: its 0261 beside 0261 of the base. Any new place in the kernel asks `binding.holds`.
**HAS-NOW-1:** SILENT: its own 0263, 0261 and 0262 beside others. It touches no hold reader. It brings the same new steps as 262 (point 2).
**QUANTITY-1:** four lines in `slipLinesOf`, no overlap. Only shard 286 and the generated lists.
**LINE-HOST-1:** its steps are a list of their own (`LINE_STEPS`), so the exit test does not see them. Shards 286 and 287.

## Not verified
- Every PostgreSQL test and the six controls on it (the lane's gates), the hosted CI, the browser. On the joined tree run also `fulfillment`, `inventory-reconciliation`, `inventory-reconciliation-shipments`, `line-stock-hold`, `line-stock-hold-window`, `hold-edit`, `unit-stock-costs` and `part-for-record`: they hold the figures with a shipment.
- A hold against a take, and a rebuild during a hold, in a release without a shipment: read only, no test forces them.
- Six unit tests that start an isolated compile could not start in my copy (two of them fail the same way on the base; the four in `reservation-order-line` I did not compare). `stored-release-reads` was cut off by my time limit.
