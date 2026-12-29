# CODE-ROOM-1 — a room of its own for a company's code: a process without logins

Status: DESIGN
CI tier: pull request
Branch `packet/CODE-ROOM-1` from `packet/BATCH-286` d138775116. No migration (0445 is free again), role, table grant, function grant or package.
**Rule zero:** this is platform under blocks that exist (calculation, rule, query, drawing, workflow). It adds no page, list, button or change kind; a company builds the same things as before.

## For the owner, before a real company's code may run (nothing here is done by this lane)
1. **A new account on the server**, for example `erp-room`: no database login, no key, no password file, nobody signs in with it. `STAFF_SERVICES=room` runs under it, alone.
2. One folder that only `erp-room`, the ERP's account and the staff worker's account can enter, for the socket.
3. On Ubuntu 23.10 and later the server must allow this one account's program to make its own namespaces (AppArmor). The room says so and does not start without it.
4. The switch `companyCodeHere` stays off for real companies. Turning it on is a ruling of its own.

## Found
- `runCompanyCode` is the one place where calculations, rules, queries and drawings run: a worker thread INSIDE the program with the logins. `runWorkflowIsolate` is a second, for workflow steps. "Run examples" and a workflow draft start a process with a clean environment, but under the same account.
- ADR-0096 (10) holds for queries, drawings and workflows through `companyCodeHere`. A calculation or rule on the signed-in server is held back only because no one can draft it there. The room closes that too.
- There are no compose files. Our processes are `staff services`, each `staff <name>`; the scanner is the pattern: own account, one Unix socket.

## What is built
**The keeper** (`staff room`): holds no login; refuses to start as root, beside another service, or with a database setting, provider key or libpq file in reach. It listens on one Unix socket (0660).
**A room for each run.** The keeper keeps a few empty rooms ready, engine loaded. One gets one program and one input, gives one answer and is destroyed. A room is a process in new user, mount, network, process, IPC and host-name namespaces (`unshare`, on every Linux server; nothing installed). Its whole disk is a read-only root with Node, its libraries, the engine and our isolate file. All capabilities dropped, `no_new_privs`, no further namespaces, kernel limits on memory, processes, files and CPU seconds. Inside that stands the sandbox of today, unchanged.
**It proves its walls at start**: a program that tries everything in the table below runs in a room first. One wall missing: the keeper names it and does not listen.
**One interface** (`company-code-place.ts`): `run`, `step`, `check`. A program that starts says once where company code runs: `here` (local demo, tests), a room, or `nowhere`. Every signed-in mode says room or nowhere before it does anything else, and cannot say `here` afterwards.

## Fresh or kept: fresh, made ready beforehand (this machine, 4 cores)
| | wait | processor | memory |
|---|---|---|---|
| today: a thread for each run | 146 ms | 260 ms | in the ERP |
| a fresh room, started when asked | 130 ms | 130 ms | 68 MB |
| a fresh room, made ready before | to be measured with the build | the same, not waited for | 68 MB each, ready or not |

A kept room for each company would save processor time, and would let one run leave something for the next, and one person's figures for another person of that company. With rooms made ready the wait is gone anyway, so nothing pays for that risk.

## Threats: who can reach what
The attacker is a company's program that has already broken out of QuickJS, and holds its process.
| It tries | Today | In the room |
|---|---|---|
| environment: logins, keys | all of the ERP's | empty |
| files: TLS keys, `.pgpass`, uploads, source | all the account reads | the engine and Node, read only; it can write nowhere |
| `/proc`, another process's memory or logins | same account: yes | no `/proc`; its own processes only |
| open handles: database connections | all in the pool | its input and output |
| network, database, DNS, other Unix sockets | yes | no interface but a dead one; the socket is not in its disk |
| another company's values | in the same memory | never in its process |
| eating memory, forking, never ending | the ERP dies | kernel limit; the keeper kills the room, all its processes with it |
| answering twice | worker checked | the first whole answer counts, then the room is gone |
| answering for another company | possible | its pipe belongs to one question; it is never told whose |
| a wrong or huge answer | trusted shape | read as text to a limit, against a closed list; the checks of ports, currencies and pictures after it stand |
| more rights | the account's | none; no set-uid file, no new namespace |
Left, and said: a fault in the Linux kernel itself; timing seen on a shared processor; whoever takes over the KEEPER sees the runs of that moment, but no login. The keeper parses only a length and a small JSON answer.

## Limits
- Rooms: 4 ready, 8 running, 3 for one company, 8 waiting for one company, 5 s for a turn; given by turns between companies. The places in the ERP (`IsolateCeiling`) stand before it.
- One room: kernel limit 300 MB of data for a process, 24 threads and processes, no file written, CPU seconds just above its time. The program's own heap, instructions and time are those of today.
- A check (examples, a workflow draft) compiles, so it gets our source read only, 512 MB of heap and 60 s (30 s a workflow), 1 for a company, 2 together, beside the running places.
- The keeper knows a company only by a mark (a hash), for its limits.

## When the room is not there
- No socket, no answer, another version, or cut half way: the caller says "Programs of a company cannot run right now. Nothing was changed. Try again in a moment." It never runs the program itself.
- A save or a press: refused before anything is written. A query or drawing: its own refusal, the page and the plain table stand. A draft: not checked, not recorded. A release: not admitted, tried again.
- A workflow step has no effect until its call is journaled, so a cut step is simply taken again at the next pass: once-only is the journal's, as today. Two people at once: each has a room; the record's lock decides as today.
- `staff services` starts the keeper again (1 s to 60 s). Callers connect for each run, so nothing else is restarted.

## Start, watch, update
`STAFF_SERVICES=room` with `CODE_ROOM_SOCKET`; the ERP and worker get the same `CODE_ROOM_SOCKET`. `staff room-check` asks the keeper: exit 0 and one line of figures (ready, running, waiting, killed), else 1 and why. An update: restart the room first, then the callers; both name their version and the engine's, and a pair that differs refuses in words. Undo: take the setting away, and company code is refused.

## Design changes of a company, rights, storage
Nothing is stored. The program is the approved one of the release, as today. Rights are asked before, by the gateway: the room gets values, never a question. 10,000 records: a run holds at most 2,000 rows of a list and 1 MB, as today; the socket carries that once for each run.

## Order of building
1 the interface, `nowhere` for signed-in modes · 2 the keeper, rooms, walls and their proof · 3 the client, words, limits, cut and restart · 4 steps and checks · 5 `staff room`, `room-check`, the guide · 6 figures, controls (rights, company separation, once-only), record.

## Left out
Turning it on. A second machine for rooms. System-call filters (Node cannot set one; the guide gives a unit file that can). The compile of a design (`compile` in `sandbox.ts`): a design is data that our compiler reads, not a program; it stays as it is. PDF, spreadsheet and file readers: not company code.
