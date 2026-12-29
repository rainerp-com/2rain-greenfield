Verdict: REVISE
1549fa4e469622a9b8090a04b78981977cd5f578

One full code read against base d1387751165ec16ef169d16d72f1dc469210a96a. Git reads only; nothing was run. P = `packages/postgres-provider/src`.
In the reading the walls hold and all seven cures of the design read are in the code. Both blocking findings fail closed (nothing leaks): the service as shipped does not start on common servers, and GitHub cannot show it.

## Blocking
1. **`P/code-room-walls.ts:49-50` (check at 234-240; guide `docs/operations/code-room.md:14`): the room cannot be raised on Linux older than 6.9.** The script writes 0 to `kernel/shmmni` and `kernel/msgmni` under `set -e`. Until 6.8 only the server's real root may write these two; the root of a room may since 6.9 (kernel source, `ipc/ipc_sysctl.c`: v6.8 has no owner rule for the namespace, v6.9 has). So the keeper refuses on a stock Ubuntu 24.04 (6.8), 22.04, Debian 12 and RHEL 9 unless the vendor carried that change back, while code and guide promise 5.14. Newer machines, probably also GitHub's, will not show it.
   Cure: let these two lines fail quietly (the service's memory limit already covers that memory, and the test of shared memory proves it), or raise the check and the guide to 6.9.
2. **`docs/operations/code-room/erp-code-room.service:13` with `:42`: the shipped unit very probably cannot start on a clean server, and no test starts it.** `ProtectSystem=strict` makes `/tmp` read-only; `--import tsx` makes its cache folder `/tmp/tsx-<uid>` at the first file and does not catch the failure (tsx 4.23.1). `test/helpers/code-room.ts` `byOwnUnit` takes six lines of the unit and starts a test keeper instead of `staff room`; `ProtectSystem`, `ProtectHome`, `PrivateNetwork`, `PrivateDevices`, `Group`, `StateDirectory` and `RuntimeDirectory` are never tried. A green GitHub run would therefore be read as the trial that record line 62 promises, and would not be one.
   Cure: add `PrivateTmp=yes` (or `Environment=TSX_DISABLE_CACHE=1`), and let one test in the same CI job start the shipped file with only its paths and account filled in, then `staff room-check`.

## Small
1. `P/code-room.ts:480, 498`: with `allowHalfOpen` a caller that goes away gives only `end`, which nobody hears, so its room and place stay until its time is over (a compile: up to 60 s; a waiting question still takes a place). The test at `code-room.test.ts:335` names this case but tries only the killed keeper. Cure: destroy the socket on `end`, and try it.
2. `apps/api/scripts/customize-cli.ts` through `openCustomizeService`: no one says `here`, so on the local demo the command line refuses every calculation and workflow, and going live with one. Cure: say it in the script, and add it to the list in `code-room-boundary.test.ts`.
3. `P/customization-service.ts:6473-6479`: "no room" gets the code `…EXAMPLE_FAILED`, which `:1575` maps to a final NOT_REPRODUCIBLE. Today only the approval in the ERP and the staging of upgrades reach it, so nothing is lost for good, but a staged upgrade is noted as refused and waits longer each time, against the record's "wait". Cure: a code of its own, and `CompanyCodeNoRoom` counted in `transientStagingError` (`:1301`) without its limit of three.
4. `P/workflow-isolate.ts:93`: a room ended because the service's memory ran out counts as the step's own fault and puts that run aside. The kernel normally takes the biggest room first, so another company's run is hit only in rare cases; the record says openly that rooms can end each other. Cure, before real companies: say `no-room` when the group's `memory.events` counted a kill during the run and this room was under its own limit.
5. `apps/api/src/staff-services.ts:107`: the old acceptance for a shared account also lets the room run beside the ERP, where a break-out meets logins. Cure: no exception for the room.
6. `refuseReleaseFailingItsExamples` names no company, so the release checks of all companies share one mark, its three places and its queue. Cure: pass the company.
7. `P/workflow-bundle.ts:229-240`: `sites` come from the room that compiled; that is our compiler reading data, so acceptable; the comment there promises more.
8. `P/code-room.ts` `answer()`: a room that cannot be started at all (the call itself throws) is an unhandled rejection and restarts the keeper. Cure: a catch that says `no-room`.
9. The keeper checks MemoryMax and TasksMax but not MemorySwapMax, and 128 callers with 16 MB each come near its own limit. The callers are ours; a lower number of connections is enough.
10. Owner's list: the step "give the ERP and the staff worker `CODE_ROOM_SOCKET` and restart them" stands only in the guide (step 6); add it. Point 4 and the guide should name the kernel version that is true after blocking 1.

## The eight questions
1. Cures: all seven are in the code.
2. Order: every wall is up before Node starts; one failed step ends the room. Node inherits two pipes, an empty environment and `/` as its folder; the rest is thrown away. The disk is read-only and holds no secret. Without the unit's limits the keeper refuses. The missing filter on system calls is said openly; what it leaves is a fault in Linux itself.
3. Keeper: socket 0660 for one group; questions checked against a closed list with sizes; 8 places, 3 for a company, 2 kept for saves; a place is free only when the room's last process is gone; leftovers end at the next start.
4. Answers: size, time and closed shape are checked on the caller's side; the program that is kept comes from a room that ran nothing.
5. No path found on which a staff mode runs company code itself: silence is `nowhere`, and `here` throws afterwards.
6. "No room" is never taken as approved or passed; no attempt is counted; the PostgreSQL test shows that the run acts once. Except small 3.
7. `ci.yml`: one step in one job of a throw-away machine; it widens nothing for others; a missing wall is red, never skipped.
8. Nothing opens by itself at a merge: the kinds stay closed, and the shipped design holds no calculation or workflow.

## Join notes
- The first GitHub run is the first trial of the profile and the limits; read the output of `code-room.test.ts` itself, not only the colour.
- `test:integration` is now red on a laptop without root (by design): that file runs on GitHub, or as root.
- Shard 850 is new and the shard lists are renumbered: make them again at the join, do not merge by hand. No migration (0445 is free).
- Named by the record as older and not of this packet, not checked here: `company-rule.test.ts` 2 and two type errors in `workflow-record-created-approval.test.ts`. `repository-hygiene` 10 and `dependency-boundaries` 12 to 15 still need a real Docker.
- After the cures a look at the changed lines is enough; no second full read.
