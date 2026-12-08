**MERGE** — all four review items are fixed on `54509a98a`, no production defect found; one hardening nit and two evidence notes below.

Read-only: nothing edited, run locally or checked out. Not read: the merge commit's own conflict resolutions, the schema snapshot contents, and the gateway's related/child read paths beyond a call-site search.

## Item checks

1. **Time permission alone no longer reads the record — fixed (production).**
   - `packages/runtime/src/semantic-query-gateway.ts:1547-1592` requires the record's own get permission, in every company of the read's scope, before anything executes.
   - A company-scoped record with no company in scope is denied.
   - The only serving caller is `apps/web/src/surface-composition.ts:784` via `invoke`, which goes through this check.
   - Control `time-read-needs-record-read` switches the check off; the Evidence run 48121557817 job checked out `e2efb10c6` and reports "killed with the declared reason". The gateway file is unchanged since that commit.
   - C4b asserts only "not succeeded" for the time-only role, but its second half (both permissions → one row) and the kill show the refusal comes from the new check.

2. **Receipt lookup after the checks — fixed (production).**
   - Order in `db/migrations/0132_time_entries.sql` is now key lock (`:264`), record (`:265-273`), policy epoch and version (`:277`), permissions (`:279-282`), receipt lookup (`:283-287`). The code is shared by the Task path and the own path.
   - The A2 test goes straight to `platform.time_apply`: it replays while the permission is held, and returns `timeClock.endpointUnavailable` after the grant is revoked.
   - Control `time-replay-after-permission-checks` was killed on `d9813cc1a` (run 48127128037).
   - Scope: the refusal applies to clock-in. Clock-out has no SQL permission step on either path, by the standing "a person can always stop their clock" ruling, so a same-key clock-out retry still replays the caller's own result.

3. **C4 and C14 controls — fixed (evidence).**
   - Both are in the manifest (25 entries); every anchor occurs exactly once in the tip and every declared message exists in the test file.
   - C4 now reads through `queryGateway.invoke` (`test/helpers/time-clock-world.ts:300`) and removes the company filter at `0132:420`.
   - C14 removes the principal from `time_my_open_entries`.
   - Both were killed with the declared reason on `d9813cc1a` (run 48127128037).

4. **Nits — handled.**
   - **Entity + record keying:** the unique index (`0132:58-59`), the open-here lookup (`:299`) and `timeClockValue` in the web all key on type and record; a test and control cover it.
   - **Same-page redirect:** the form carries `returnTo` and the post redirects there.
   - **`entryRevision` out of range:** refused as `timeClock.inputRefused` (`0132:255`); test and control killed.
   - **Crafted outcome link:** the outcome now travels in a 30-second HttpOnly SameSite=Strict cookie set by the post; the query parameter is no longer read.

## Regressions looked for: none found

- **C10 replay and double tap:** lock order is unchanged (pointer, key, record share, epoch share, person). The second tap still waits on the key lock and then finds the receipt. Full CI shard 69 is green.
- **Own clock-out:** still asks no record permission; only the receipt position moved. The indicator form still sends no key, so a second tap gets "already clocked out".
- **Archived record:** the check moved after the receipt lookup, so a replay of an earlier success still answers; a first clock-in on an archived record is still refused (control killed on `e2efb10c6`).
- **Company scoping:** clock-in still takes the company from the record row under lock; C26 control killed on `e2efb10c6`.

## Mechanical

- No line exactly `CI tier: pending quick|full` (count 0).
- Line 4 points to run 48127135412: conclusion success, 94 jobs green, 2 skipped (the dispatcher and the cancel-on-failure job), head `d9813cc1a`. The tip adds only the packet record on top of that commit.
- Migration 0132 is still the last one after the merge of main.

## Nits (not production)

- **`apps/web/src/app-server.ts:1063-1072` — `returnTo` can produce an off-site redirect.** A value of `/.//evil.com` passes the regex and the origin test, normalises to path `//evil.com`, and is sent as the `Location`. It is not reachable cross-site: the post requires `sameOriginRequest` (`:706`), and the rendered value comes from an already-normalised URL. Fix by also rejecting a normalised path that starts with `//`.
- **The cookie wiring has no test.** The unit test passes the outcome in directly; nothing exercises set, read and clear in `app-server.ts`. The cookie also has no `Secure` attribute.
- **The two original C10 controls were not re-run after the reorder.** `time-replay-returns-first` and `time-request-key-lock-before-receipt` mutate the restructured region. By reading, both still kill: the epoch lock is `FOR SHARE`, so without the key lock the second tap misses the receipt and is refused at the person lock. That is reasoned, not run.
- **Record wording:** "the other five new controls" in run 48121557817 includes two re-anchored old ones (`time-archived-refuses-clock-in`, `time-entry-company-is-record-company`).
