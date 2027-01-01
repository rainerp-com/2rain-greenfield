Verdict: REVISE
a543d1f628f52f7e6c882cf8f78c6edb78d3cc09

Delta from 1007e72c5a. Independent Git read of the combined clock repair and wording. No tests run.

## Must

1. A withdrawal can still archive a different line while checking the clock on the correct one. Let a button change its invoice type. Under the original type draft P holds supplied line X. Under the current type unrelated draft Q in the same company has a different line X with an open clock. In `open-item-capability-executor.ts` lines 7172–7175 the state lookup uses only an ID, without the supplied draft and company. In `docgen-time.ts` lines 559–575 the presence of X under the current type prevents finding it under the old type. Withdraw approval at lines 1165–1197. The update in `withdrawLines` around 6997 can put away Q's line. In contrast, 0512's new guard resolves the supplied line on P and does not see the clock belonging to Q.

   Bind the reads, typed words and updates to the same supplied company and actual parent. The authoritative `platform.open_item_supplied_state` already gives all three IDs. `keepTypedWords` lines 6568–6575 still takes words across companies by bare ID. `docgen-time.ts` lines 1278–1342 and `docgen-bill.ts` lines 2790–2830 can pass withdrawals for earlier types again to the current table. Keep the correct type, or refuse an ambiguous target before any write. Prove a rule change leaves Q, its words and clock untouched and only lets P's own line leave when its clock is stopped.

2. The original `words-plain-clock-keeps-record` control runs all of `time-clock.test.ts`. Removing the guard now also kills the first assertion of the new exact-company test. Give it a clear failure reason and record that second expected failure. Prove withdrawal, company, name masking and archive failures and restoration on the repaired commit.

## What is now right

Archive passes the company found under lock. The guard matches entity, ID and company, including the shared case. Stock count lines and finished pieces pass their company. `billed-line-removal.ts` now finds the line and draft under their declared type and company, rejecting multiple matches. The unaccounted stock cost now asks the bookkeeper to check movements and costs without guessing a cause. The named clock message still depends on reading time in that company. A person without the right gets a general instruction.

Static read found 10,410 originals once each in 880 manifests. Migration controls total 3,461, with 3,346 classified and 115 named. Database groups cover 2,097 files. Renumber 0512 at the later join.

## For the owner

The worst case is losing an unrelated draft line while somebody is still clocked in on it. Two new private database functions `north_star_internal.require_clocks_stopped` and `withdrawn_clock_targets` find the line and check its clock. Existing `north_star_module_runtime` keeps its permission on the revised `require_record_archivable` with a company argument. `platform.open_item_supply_lines` checks withdrawal. Internal `stock_ship_relief_average` and `bank_resolve` explain separate refusals. No new table, login, role or business right.
