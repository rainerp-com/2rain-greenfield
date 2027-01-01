Verdict: REVISE
1007e72c5a82733ec10064dfa59be6013e0a3792

Independent Git read of WORDS-PLAIN-CURE on 4d2119149a57815e82edd50e319a9bf974acd1a5. I read the requested changes, the two earlier musts and the database check behind them. No tests run.

## Must

An unrelated clock can stop someone putting away a record and tell them somebody has a clock open. In 0512_clock_keeps_record.sql lines 14–19 and 30–36, require_clocks_stopped checks the tenant, environment and ID. Archive supplies the type but omits the company. A record in another company can have the same type and ID. The key in compiler/src/storage.ts lines 843–853 includes the company. A worker in the first company can therefore prevent an archive in the second. No worker name need leak for this to cause harm. The check on lines withdrawn from a bill also accepts every type. A clock on an unrelated type with the same ID can stop the withdrawal.

Take the company and type from the record being put away under lock. Match both against time_entry_heads, with an exact match for a shared record's null company too. For a bill's lines, bring the declared line type and company to this check and refuse an ambiguous target. Keep the current check on the real record. Cover two companies with the same ID and type, two types with the same ID in one company, and a clock on the actual withdrawn line. Keep the check on a shared record. Update the control text when the call changes.

## Cures read

- The message now tells readers whose clock must end and how to add Correct time when the worker has left. The new test follows that route through approval, correction and archive.
- Undoing a finish rolls back to the savepoint and asks for names on that piece under the current time right and company. The test covers a reader with and without that right, refusal without changing the piece and success once the clock ends.
- The change in has-now.test.ts is sound. It checks the refusal, the unchanged booking and clock, and release of the booking after clocking out and archiving. It still proves the old release behavior when archive is allowed.
- Rule Zero holds. No business type or page added. The wording list compares codes with its base when available. Replacing one missing sentence with another can no longer hide behind a count. The stock message looks up the document and goods through the viewer's own reads and has a fallback without names.

## Should

Keep the stock cost fallback general when the books cannot establish a reason. The two stated causes may not explain a shelf and books discrepancy. At the join, give 0512 a free number, keep all four function changes alongside the billing changes and check the new list of codes against the joined base.

I found 10,408 original control targets once each across 880 manifests. Both packet controls refer to the named time test. There are 3,459 migration entries, 3,344 classified and 115 named. The 2,097 database files have 909 groups split 228, 227, 227 and 227. The 821 core unit entries are distinct, with ten using fallback time. A static read cannot confirm the failures or the restore runs.

## For the owner

An archive and lines removed from a bill now wait while a clock runs. The check can also stop the wrong company or a different kind of record until the must above is fixed. The new internal function require_clocks_stopped answers whether a clock is running. No login can call it directly. It is used by the changed require_record_archivable and open_item_supply_lines. The other two changes are stock_ship_relief_average, which identifies a movement waiting for the books, and bank_resolve, which distinguishes a missing entry from an unsuitable line. No new table, login, role or right.
