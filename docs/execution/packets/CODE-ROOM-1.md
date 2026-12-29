# CODE-ROOM-1 — a room of its own for a company's code: a process without logins

Status: CODE FINAL
CI tier: pull request
Branch `packet/CODE-ROOM-1` from `packet/BATCH-286` d138775116. No migration (0445 is free again), role, table grant, function grant or package.
**A CHANGE TO `ci.yml`** (ruled 29 December): one step in the job `node-suites` loads the AppArmor profile that we ship, inside that throw-away machine, and sets `CODE_ROOM_TEST=unit`. No other job, no setting of the repository. A wall that is missing is red there.
**Rule zero:** the platform under blocks that exist (calculation, rule, query, drawing, workflow). It adds no page, list, button or change kind; a company builds the same things as before.

## For the owner, before a real company's code may run (nothing here is done by this lane; commands in `docs/operations/code-room.md`)
1. **A new account on the server** (`erp-room`): no login, no key, no password file, nobody signs in with it. Said yes to on 28 December.
2. **A shared group** of three accounts, for the one socket: `erp-room`, the ERP's and the staff worker's.
3. **The unit file**, with its limits on memory, swap and processes. They are part of the walls: without them it does not start.
4. **On Ubuntu 23.10 and later the profile**, which lets this one service make its rooms, and no other program.
5. It does not start inside a standard container, nor where the server has switched such rooms off, nor on Linux before 5.14. It says so.
6. **One setting for the ERP and the staff worker**, `CODE_ROOM_SOCKET=/run/erp-code-room/room.sock`, and a restart of both. Until then they run no program of a company.
7. **A named owner and deputy** for faults in the engine: both lines in `engine-patch-policy.md` are still empty.
8. What stays open: a fault in Linux itself, and there is no filter on system calls.
9. The switch `companyCodeHere` and the closed kinds stay as they are. Opening is a ruling of its own.

## What is built
- **The keeper** (`staff room`, `code-room.ts`): refuses root, a login or key in its reach, a neighbour in its account, a service without limits. One Unix socket (0660).
- **A room for each run** (`code-room-walls.ts`): new user, mount, network, process, IPC, name and group namespaces; a read-only disk of single files (Node, its libraries, the engine, our isolate programs); then no further namespace, the old disk and `/proc` away, every right dropped, `no_new_privs`, limits; only then Node with two pipes. Made ready beforehand, used once, ended by its own first process. In it stands the isolate of today, unchanged.
- **It proves its walls at each start** (`code-room-probe.mjs`), names the one that is missing and does not listen.
- **One word where company code runs** (`company-code-place.ts`): `here` (local demo, forked check there, tests), a room, or nowhere. Silence is no. Every staff mode says it before it reads a login, and cannot say `here` afterwards.
- **Compile and run stand apart.** One room compiles and runs nothing; examples go through the ordinary run, replays through the ordinary step; the caller judges, and keeps what the compiler gave.
- **"No room" is an error of its own** (`CompanyCodeNoRoom`): a release, an approval, a review and an upgrade wait and lose no attempt; a workflow is not left out; a run stays as it was; a save, press, query and drawing are refused in words.
- **A save comes first:** 8 places, 3 for one company; pages, steps and compiles never take the last 2, nor a company's last one.
- `staff room-check`, the guide, the unit file, the profile; the owner's yes in ADR-0073 (A6) and ADR-0096 (10).

## Fresh or kept: fresh, made ready beforehand (this machine, 4 cores, all walls on; milliseconds, middle / slowest of twenty)
| | today, a thread | a room |
|---|---|---|
| one calculation (always 2 runs) | 296 / 314 | 51 / 81 |
| a save with three calculations (6 runs) | 926 / 1,020 | 312 / 338 |
| fifty saves in a row, each | 287 / 338 | 79 / 225 |
| "Run examples", 2 examples | 2,390 | 2,110 |
| memory at rest | in the ERP | 144 MB for the keeper and 5 ready rooms |

No save waits longer than today. A kept room for each company would leave something of one run, and one person's figures, for the next; with rooms made ready nothing pays for that.

## Threats, by program (`test/integration/code-room.test.ts`: plain Node that already holds the room's process)
| It tries | Before | In the room |
|---|---|---|
| environment, files, writing, `/proc`, open handles | all the ERP's | empty; not there; read only; none; none |
| network, DNS, both kinds of socket, a signal outside | yes | refused |
| further namespaces, mounts, rights | the account's | refused (also in the proof) |
| memory, shared memory, many processes | the ERP dies | the room ends; the next question is answered |
| never ending, forking away from its end | a thread is stopped | the room's first process is killed, all others with it |
| none, half, two, too big, ten malformed answers | trusted shape | a refusal; the first whole answer counts |
| another run or company | same memory | a new room; it is told nobody's name |
| 100 MB of errors, a crash | the log, a crash file | thrown away; none |
| a keeper killed hard | | the next one ends what is left and serves |

Fourteen keepers, each without one wall, limit or its bare account: none listens, each names its own.

## Tests and gates
- Done when: `code-room.test.ts` 18 of 18: 17 as root here, in a control group with the unit's limits, and all under systemd as an ordinary user. `code-room-away.test.ts` 7 of 7. `workflow-room-away.test.ts` on PostgreSQL: publish and run with the room away and back; the run acts once. Made-up types only.
- Green here: types of both halves (but for the two older errors below), lint and format of what changed, `regen-shared --check`, `check-expected-red.sh`. 38 unit, integration, agent and architecture files: 685 pass, 2 red, neither of this packet (below). 13 PostgreSQL files: logic-block customize, record, release, line-fill; company-query and -own; company-rule-engine; drawing-clicks; workflow-company-query, -condition, -consumer (alone: beside three others it ran past its 15 minutes), -room-away; staff-open-kinds. `staff room` and `room-check` started as commands.
- For the orchestrator, need a real Docker: `repository-hygiene` 10, `dependency-boundaries` 12 to 15 (the rest of that file after 15 did not run here).
- Controls (rights and logins): six in `CODE-ROOM-1.expected-red.json`, each red and restored here. The walls have theirs inside the test.

## The code read (REVISE at 1549fa4e4): what was cured
- Before Linux 6.9 the two shared-memory lines may fail, and only there; the proof tries both and the start line says what holds. A stand-in for 6.8 is tried, no real one.
- The unit file: `PrivateTmp=yes`, and an `[Install]` part, without which `systemctl enable` did nothing (found by the trial). A test installs the file unchanged on a new account and asks `staff room-check`. Red without `PrivateTmp`.
- Small: 1 a caller that leaves ends its room and its waiting; 2 the command line of the demo says `here`; 3 no room has a code of its own and an upgrade waits (`waiting`, the same time each time, no try counted, nothing told to the owner); 4 memory that others took is "no room"; 5 no exception for the room (`staff-provider-key.test.ts` starts it by itself now); 6 release checks name their company; 7 the comment; 8 a room that cannot be started at all is "no room"; 9 swap is asked for, 64 callers; 10 the list above.
- Run again for this: 13 unit, integration and architecture files (116 pass); on PostgreSQL `staff-approver-raise` (with the upgrade that waits), `workflow-room-away`, `logic-block-customize`, `customization-boot-and-record-upgrade`; the control `room-beside-logins`, repaired; types, lint, `regen-shared --check`, `check-expected-red.sh`.
- Without root the wall tests are skipped by name; with `CODE_ROOM_TEST=unit`, or on GitHub at all, never.

## Limits, and not checked
- **The profile has never run**: this sandbox has no AppArmor. The unit file ran here under systemd 255, in a throw-away copy of the machine with the older control groups. The first GitHub run is the first trial of both together, and of the refusal without a limit on swap.
- A program that has broken out and hides memory in no process may be told "no room" when it takes all there is, and be tried again.
- `ptrace` was not tried by a program; no process outside can be named from a room.
- A drawing's wait for its place and its wait for a room are two waits of 5 s at most each.
- One room can end the others of that moment by taking the service's memory; a limit for each room can come later.
- Python analysis (`analysis/`, ADR-0091) has a container of its own; this room does not cover it. The compile of a design is data that our compiler reads and stays as it is.
- Older, not of this packet: `company-rule.test.ts` 2 is red on d138775116 itself with the same digests; `workflow-record-created-approval.test.ts` has two type errors there.

## Test it yourself (as root on a Linux machine, two minutes)
`node --import tsx --test test/integration/code-room.test.ts`
