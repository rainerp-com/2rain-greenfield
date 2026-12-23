Verdict: REVISE
9552e6bec40e5ccc27419f71cae6a9625be09c03

First round. Read: the packet's own commits against `0e7ea24c5` (migration 0248, `daily-work.ts`, `daily-items.ts`, `request-context.ts`, `current-policy.ts`, tests, 25 controls, ADR-0073), with 0143, 0162, 0245, the operation gateway and the stock posting service. No database. Three small scripts ran the branch's own pure functions. `P/` = `packages/postgres-provider/src/`, `R/` = `packages/runtime/src/`.

**Is it really off? Yes.** Only `P/daily-items.ts` names `NORTH_STAR_DAILY_RUN`, `startDailyRun` or `dailyWorkRegistration`; no app, script, workflow or compose file does; no `DailyWork` exists outside `test/`. An owner has no page and no door to it. A leftover setting starts nothing, because no program reads it. Switched on by hand it still needs two logins and code that builds a `DailyWork`, and it refuses a signed-in store, or one that never said, without the exact word `closed`. A store cannot change from demo to signed-in later (`claim_staff_store_mode`, 0047), so asking once at the start is enough.

## Blocking defects
**B1. A lost connection, a deadlock or a timeout closes the record as "failed" at once, and a write that was committed is called "refused".**
`isPassingFault` (`R/daily-work.ts`) is written for raw database errors. Through the real gateway they never arrive raw:
- `typedOperationFailure` (`R/semantic-operation-gateway.ts:4873`) wraps them and keeps the cause only for SQLSTATE classes 53 and 57.
- Inside a record write, `unregisteredProviderFailure` (`P/module-runtime-interpreter.ts`) turns them into `MODULE_PROVIDER_FAILURE`, with the SQLSTATE only in `providerMetadata`, which `isPassingFault` does not read.

Run with the real functions and `drainDailyItems`:

| Fault | Result now |
| --- | --- |
| The answer to COMMIT is lost ("Connection terminated unexpectedly"; the rollback fails too) | final `failed`, "The app refused this step (SEMANTIC_OPERATION_EXECUTION_FAILED)." |
| Deadlock 40P01 or lock timeout 55P03, outside or inside a record write | final `failed` |
| Statement timeout 57014 inside a record write | final `failed` |
| Raw 57P01, or a bare ECONNRESET | left leased and tried again, as designed |

Scenario: record 40's write commits and the connection drops before the answer. The item ends as "failed, the app refused this step". There is no second attempt, so the receipt that proves the write is never looked for. With BILL-RUN-A an owner reads that a draft failed, makes one by hand, and two exist. Claims 2 and 3 of the record and the comment on `isPassingFault` are not true on the real path. The tests miss it because they throw a raw `ECONNRESET` from **outside** the gateway (`daily-step-run.test.ts`, "a lost answer included") or call `isPassingFault` with raw errors.
Fix: carry the SQLSTATE or "connection lost" through the two wrappers, or let the drain leave leased every fault whose outcome is unknown (`SEMANTIC_OPERATION_EXECUTION_FAILED`, `MODULE_PROVIDER_FAILURE` with class 08, 40, 53, 55, 57 or no SQLSTATE); three attempts already bound it. Say "failed" only for a known refusal. When an item with a stored request ends without a known answer (three attempts, or stopped on a later attempt), the words must say the step may have been done.
Test: through the real gateway, end the backend after the COMMIT is sent and once inside the write. The item stays claimed, the second attempt finds the receipt, one effect. One control on the classification.

**B2. "A run commits no write without its audit row" is false for stock posting, and ADR-0073 now states it as a fact.**
The check sits only in `runTrustedTransaction`. `P/inventory-posting-service.ts:1637` opens its own transaction (`pool.connect`, `BEGIN`, `setTrustedIdentity`) and commits by itself at 1855, 1995, 2528 and 2730. At 1995 and 2528 (a posting that already exists, asked for under a new key) `persistAdditionalReceipt` inserts a row in `semantic_operation_receipts` in the run's name and commits. No audit row is inserted, so neither 0245's guard, nor the item's lease, nor the new check is asked. A run whose lease ran out or whose owner pressed Stop in that moment can still commit it. No stock moves, so the harm today is small; but it is the exact class the brief says to "refuse or guard each", the record's list omits it ("I found none that writes for a request"), and the ADR sentence is what later slices will lean on.
Fix: export the check and ask it before each of those commits (refuse the extra receipt for a run, or ask `standing_open_here(true)` there); a test that fails when a file sets the trusted identity and commits without the check. Else narrow the record and the ADR sentence to name the exception.
Test: a run asks for a stock step whose posting exists, under a new key: refused, and no receipt row.

## Fix in the same round (not silent harm, but wrong as written)
1. **A slow list is reported as failed though it was made.** The run shares the pass limit of 5 seconds (`runSchedulePass`, `withDeadline`). A reader that needs longer is cut off, goes on in the background, and its result is thrown away. Progress is remembered only for *listed* records, so a long scan with few due starts over. Run with the real functions: three attempts, the list completed three times, finished 0 times; 0162 then ends the day as "failed", and the owner reads "The list of due records could not be made." Every test passes 30 or 60 seconds, so the default is untested. Give the list its own limit and a stop signal; it also has no deadline of its own today.
2. **Untrue sentence.** A run caught by a pause or an end is `withheld` with "The permission for this work no longer stands. It is paused until an owner gives a new one." The permission does stand and Resume is enough. Codes `paused`, `ended`, `schedule` and `executor` need their own words.
3. **An item is not held to its record.** The database checks company and step, not the record, and one lease may carry several accepted writes under other keys. The ADR's "one record and one step each" reads as enforced. Refuse in the drain when `input.recordId` is present and differs, and say in the ADR what is checked where.
4. ADR-0073: the host does not know whether item 1 is closed; it trusts a setting a person writes. Say so. The rest of the new text is true and decides nothing for the owner.

## The other questions
- **Authority: no way found.** All helpers are revoked from PUBLIC, pin `search_path` and give nobody a table right. The eight worker functions are bound to the trusted tenant and environment, and to a live lease or token. The worker decides nothing: the reason for a stop is read from the rows. It does gain sight of `request` and `because` (record content). No person's login gains anything. Another company, step, schedule, a replaced yes, an expired or stopped lease: refused under lock on the audit row. The renamed 0245 function keeps its text.
- **Ordinary people, chats, schedules: unchanged.** All new code is behind `standingAuthorityOf(context)`; the two audit triggers have a WHEN that is false for a person; settings are cleared per connection. A refusal's own row may stand alone. The savepoint case is right: the mark goes when the row goes.
- **Read of a record of no company:** the holder's rule is the one a person has; company-owned storage refuses a read without a scope; asking for another company's scope is denied separately. The company list stays closed.
- **Once only, apart from B1: holds.** The write holds the item FOR SHARE, and a claim skips it. The receipt key is per tenant, action and key, so another robot with the same cause is refused, never repeated. The input first tried is kept.
- **Pause, end, resume, edit, Stop, lost right: hold.** Lock order has no cycle that I found.
- **One failure and the rest: holds. No record text in a reason:** holds for unknown errors; known sentences are fixed (one booking sentence names a hand-over time).
- **Connections:** no request transaction is open while the second login is asked.

## Non-blocking notes
- The commit check relies on `track_counts`; if a server has it off, unaudited writes pass silently. Refuse to start then.
- `prepare`'s "nothing" words are not cut to 500 characters: longer or empty words break the row check, and the item is tried three times.
- `daily_items.request` keeps up to 64 KB of record content for ever, with no way to delete it.
- `superviseWorkerPolls` tells the host only that something failed, never what.
- When a newer yes replaces an older one while items wait, those records wait until the next day.

## Controls
All 25: the text occurs once and the named protection is removed. Weak: `stale-token` ("Expected values") and `finish-by-token` ("false") accept almost any failure.
Missing: the input first tried is reused (`coalesce(i.request, input)`); the trigger that stops waiting items on pause and end; the lock on the item during a write (no concurrent test either); the audit mark and savepoints (tested, no control); `daily.notOpen` for a list; the lease in `daily_run_lapse`; the switched-off AI employee (code `executor`: no test at all); B1; B2.

## What BILL-RUN-A still needs
The record names two things: the owner's reading right, and a company on Generate's audit row. It must also say, plainly:
- the owner's two answers (may drafts be made each evening with nobody pressing; at what time), and sign-in item 1 closed in writing;
- Generate needs a person's yes (`humanRequired`), so a run is refused today: an amendment of ADR-0073 for that one operation and no other;
- `billing_has_grant` in SQL does not know a run;
- never touch a draft a person made or changed; the hold after a void; a record with `overBilled` needs a person;
- **the cause must change after "Bill this again"**: the key is company, step, record and cause, so billing the same period again after a void finds the old receipt and answers "done" with the voided invoice.

## Join notes
- **BATCH-257** moved to `1c2619665`; merges cleanly as text.
- **BATCH-258** (`c1a3fdf2d`): its migrations are 0248 to 0251 and its shards reach 265, so this is **0252 and shard 266**. The number is in the file name, 14 controls, `daily-work.test.ts` (it reads the file by path), the pinned reason in `expected-red-live-target.test.ts`, comments in `request-context.ts`, `daily-work.ts`, `daily-items.ts` and `daily-step.test.ts`, the record. Text conflicts: `package.json`, `run-matrix.sh`, `expected-red-live-target.test.ts`, `tenant-completeness.manifest.json`, `reachability-producers.ts`. Tables 324 there, so 325; CLASSIFIED 1674 there and 14 here: recount. Regenerate the snapshot. No function is restated by both. If B2 is fixed in the posting service, 258 changes that file too.
- **BILL-AT-CAP-1** (`68a86d0e8`): its 0237 also needs a new number; no reader or press may be given to this block. A page works out 25 records in up to 2 seconds, so the 5-second list limit above will be met: list candidates only, work out each in its step.
- **EARLY-OUT-1** (`be8deb902`): only generated lists conflict. A start that moves changes the period, so the cause must name the period in a form that does not move with it.
- **GENERATE-POOL-1** is already inside. Under a run, Generate's reads on the held connection are rolled back to a savepoint: test one Generate as a run, "nothing due" included, so that the commit check does not take a rolled-back row for a write.

## Not verified
Nothing was run on PostgreSQL: no test, no control red, no cost figure. B2 is by reading. Full CI. That every operation other than stock posting commits through `runTrustedTransaction` (searched by `pool.connect` and `BEGIN`, not proven). Whether the open sign-in items listed are all of them.
