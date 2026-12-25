# TIME-NOTES-1 — A note typed when clocking out can be read again, and people find their own time in one place

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51054135730
Tier Critical (migration `0228_time_entry_notes`, provisional number). Branch `packet/TIME-NOTES-1` from `origin/packet/BATCH-251L` `cacd284d7`. No new permission, grant, function, table, dependency or change kind. No workflow dispatched.

## Start (what exists, what was missing, the slice)
- Exists: `time_apply` (0133) stores a clock-out note of up to 200 characters on the entry's closing revision; the Time list on any record type with a time block (`renderTimeEntries`); the top-bar clock (`time_my_open_entries`).
- The gap was real: `time_entries_for_record` returned no note. Its only earlier definition is 0133; 0161 and 0220 (LABOUR-COST-2) add other functions and do not replace it.
- **There is no way to correct an entry yet** (`cause` allows only `clockIn` and `clockOut`). An entry has at most one note, read from the same revision row as its times.
- Slice 1: the read returns the note and the Time list shows it. Slice 2: "My time", one page of the viewer's own latest entries.
- Left as follow-ups: listed at the end.

## Claims, and where to test each
1. **The note reaches exactly who could already read that entry's time.** Diff `time_entries_for_record` in 0133 and 0228: `CREATE OR REPLACE` and `'note',v.note` are the only changes. `CREATE OR REPLACE` keeps the runtime-only EXECUTE. The query gateway still also asks for the record's read permission.
2. **The Time list has a Note column**, escaped, in the entry's own row (`timeEntryCells`), on every record type with a time block. Nothing to switch on in Customize, so nothing for the AI drafter to learn.
3. **My time** (`/?myTime`, in the account menu when the release records time): the viewer's latest 40 entries, newest first, each linked to its record. `time_my_open_entries` gains `recent`: entry, record and company IDs of the caller's own entries, no time and no note. `myTime` then runs each record's own Time list query through the gateway and keeps the viewer's rows. It cannot show more than that list would.
4. **What is left out is said.** Entries in a company the person left, or on records whose time they may not see, are counted, never described. If older entries exist, the page says so.
5. **AI and reports.** Reports and totals (`time_seconds_for_records`) are untouched. The assistant can already run the Time list query under its own checks and saw the whole row; it now gets the note with it. The drafter does not read time.

## Gates (Node 22.22.2, PostgreSQL 16 in the sandbox)
- `test/postgres/time-clock.test.ts`, the only PostgreSQL file touched: 29 of 29 (24 existing, unchanged, and 5 new), run as two halves (13 and 16).
- Typecheck, eslint and prettier on touched files, `regen-shared --check`: clean.
- Unit: `time-clock-web` and `time-clock-customize` 21 of 21; every unit file that names the surface code, 343 of 343. Page contract and `surface-data-binding`: 256 of 256, recorded page goldens included.
- Six architecture files: 68 pass, 4 fail (`matrix ...` tests). The same 4 fail on the untouched base: the sandbox stand-in for Docker has no `docker ps`.
- `db/schema.snapshot.json` regenerated on a C.UTF-8 cluster: two function bodies and one index changed.

## Controls
New, `test/evidence/TIME-NOTES-1.expected-red.json`: `note-needs-the-time-permission`, `note-stays-in-its-company`, `note-on-its-own-entry`, `my-time-lists-own-entries-only`.
Re-pointed in `TIME-CLOCK-1.expected-red.json` from 0133 to 0228 because the live function body moved, mutations unchanged: `time-list-reads-heads`, `time-closed-late-mark`, `time-worker-frozen`, `time-read-company-boundary`, `time-indicator-own-entries`.
All 9 ran red with the declared message and restored green in the sandbox. `my-time-lists-own-entries-only` first failed on an undeclared assertion; the test now names it, and it was rerun.

## Not verified
- Full CI, the browser spec suites, and PostgreSQL files other than `time-clock.test.ts`.
- The pages were fetched over HTTP and their HTML checked; nobody looked at them in a browser or at a narrow width.
- The signed-in staff ERP: on this base it does not wire the clock. OWNER-REPAIR-1 adds that line; until joined, `/?myTime` there falls through to the start page. Its journey says no page lists the note; the join can now assert it on the job page.

## Test it yourself
1. In the local demo, open a record type that has Clock in and Clock out. Press *Clock in*, then *Clock out*, and type "Replaced the seal" as the note.
2. Look at **Time** on that record: the last column, Note, shows it in your row. A colleague's row shows only their own note.
3. Open the account menu (top right), *My time*: the same entry with its note, linked to the record.
4. Sign in as someone who may open the record but does not have "See ... time": no Time list, no note.
5. Automated: `PATH=/tmp/fakebin:$PATH ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu node --import tsx --test test/postgres/time-clock.test.ts`.

## Decisions
- My time needs the same two permissions as the Time list, even for one's own entries. Letting people always read their own time would be more access than the owner chose; that is the owner's call.
- `recent` sits in the already-granted `time_my_open_entries`, because a new function would need a new EXECUTE grant. Cost: that every-page read returns up to 41 more ID rows, served by the new index `time_entry_heads_person_latest`.
- A failed read (not a refusal) fails the whole My time page with "Try again", so missing hours never look unrecorded.
- Shared-file edits, small: `app-server.ts` (one route), `surface-runtime.ts` (one page, one menu link), `surface-composition.ts` (Time list cells). OWNER-REPAIR-1, RENTAL-FORMS-1, UNIT-STOCK-2 and BOOKING-TIMES-1 also edit some of these.

## Follow-ups
- Corrections (TIME-CLOCK slice 2): a correcting revision must carry the note forward, since the list reads the current revision only.
- The top-bar Clock out has no note field; My time has no paging or date filter.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"TIME-NOTES-1","base":"cacd284d75e0714d6a2b90c84a9d6dff62f288b3","head":"0be0121f441a86b686ffd594074ff03fded8013e","changedPaths":["apps/web/src/app-server.ts","apps/web/src/surface-composition.ts","apps/web/src/surface-runtime.ts","apps/web/src/time-clock.ts","db/migrations/0228_time_entry_notes.sql","db/schema.snapshot.json","packages/postgres-provider/src/time-clock.ts","test/architecture/expected-red-live-target.test.ts","test/evidence/TIME-CLOCK-1.expected-red.json","test/evidence/TIME-NOTES-1.expected-red.json","test/postgres/time-clock.test.ts","test/unit/time-clock-web.test.ts"],"symbols":[]}
```
