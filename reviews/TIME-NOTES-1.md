Verdict: ACCEPT
879e9c02b24b17963ac65c90cfc025dd986ca9b5

Read: the packet's five commits on `cacd284d7` (BATCH-251L), by reading only. No test was run by the reviewer.

## The four questions
1. **Who can read a note: exactly the people who could already read that entry's time.** I compared both function bodies in `0223_time_entry_notes.sql` with 0133 by script. No other migration defines or replaces either function.
   - `time_entries_for_record` differs only by `'note',v.note`. The permission check (`time_holds`), the company filter, the tenant and environment, `search_path` and SECURITY DEFINER are unchanged.
   - `CREATE OR REPLACE` keeps EXECUTE with the runtime only. There is no GRANT, REVOKE, table or policy change.
   - The query gateway still asks for the Time permission and also the record's own read permission, in each company (`authorizeDependentReads`).
   - `time_my_open_entries` gains `recent`: IDs of the caller's own entries only. The person comes from the trusted request context.
   - My time reads each record through that same gateway query, then keeps rows of the viewer only. Entries it cannot read are counted, not described.
2. **Can a note be changed later without a trace: no.** The packet adds no write. The note sits on the closing row of `time_entry_revisions`, where a trigger refuses UPDATE, DELETE and TRUNCATE even for the table owner (existing test C5 tries to rewrite a note). A second clock-out is refused as already clocked out.
3. **Does a note change worked time or its cost: no.** The writer, `time_seconds_for_records` (0161) and the labour cost functions (0220) are untouched, and none of those reads uses the note.
4. **Is a customer ever shown it: no path found.** Only the record page's Time list and My time render it. The print document renders its declared fields and child lists, not the Time list. No document, statement or billing code reads this query. A person who prints the browser page itself prints the Time list, as before, now with notes.

Notes are escaped in both lists (unit tests cover markup). No industry word in runtime code. No existing test line was removed.

## Blocking defects
None.

## Non-blocking notes
- N1 (low, an untrue sentence). `renderMyTimeEntries` (`surface-composition.ts`) says entries are not listed "because you may not see time on its record". `myTime` also counts an entry as hidden when the read answers anything but `exact`, and a single-record read skips archived records (`module-runtime-interpreter.ts`, case 'get', `includeArchived` false). Example: a worker with full permission clocks 3 h on an order, the order is archived, and My time says they may not see it. The count is right; the reason is wrong. Fix: say "because the record is archived or you may not see its time", or count the two apart. Test: clock in and out, archive the record, open My time. Claim 4 of the record has the same gap.
- N2. Each opening of My time writes one policy-denied record per record the viewer may not read (up to 40). Harmless, but noise in the denial log.
- N3. Notes typed before this migration become readable too, and the clock-out form does not say who will read the note. Fine before the first customer; one line of help text on the Note box would settle it.
- N4. The in-app assistant now receives the note when it runs the Time list query as the signed-in person. The record says so. It is not a wider permission, but it is free text typed by colleagues.
- N5. One read that fails for a reason other than permission fails the whole My time page with "Try again". Declared, and it fails loudly.

## Controls
- All 4 new controls remove the protection they name, and each `original` occurs once in its file. By reading, each breaks on the message it declares.
- `my-time-lists-own-entries-only` replaces two conditions at once (own person, and in the latest list). It proves the pair, not each one.
- The 5 re-pointed TIME-CLOCK-1 controls keep the same `original` and `replacement`; only the file moved. No control still targets the replaced bodies in 0133.

## Join notes (trial merge with `packet/BATCH-253` b9014f430)
- Migration number: 0223 to 0226 are taken there. Renumber, and change the file name in 3 of the TIME-NOTES-1 controls and 5 of the TIME-CLOCK-1 controls. Regenerate `db/schema.snapshot.json`.
- Text conflicts: `app-server.ts` (imports), `surface-runtime.ts` (imports, and the account menu line: keep both `openAccounts` and the My time link), `expected-red-live-target.test.ts` (`CLASSIFIED` is 1560 there; this packet adds 3).
- BATCH-253 already wires the clock into the signed-in ERP (`pilot-composition-root.ts`), so My time will work there after the join. Before the join, the menu link in the signed-in ERP leads to the start page.
- OWNER-REPAIR-1's record says "no page lists it" (gap 4). Correct that and let its journey assert the note on the job page.

## Not verified
- Every test and control result in the record: nothing was run.
- The pages in a browser, at narrow width, and in the signed-in ERP after the join.
- That the new index is chosen by the planner for the every-page read.
- N1 was established from code, not by running it.
