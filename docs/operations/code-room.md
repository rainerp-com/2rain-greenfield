# The room where a company's programs run

What a company writes (rules, calculations, look-ups, drawings, workflows) never runs beside a
database login. One service, `staff room`, keeps empty rooms ready. Each run gets a fresh one, gives
one answer, and the room is destroyed. A process that may hold a login asks this service, or refuses:
it never runs such a program itself. Without this service everything else works, and programs of a
company are refused in words. Why: [ADR-0073](../decisions/ADR-0073-workflow-isolate-and-authority.md) A6,
[ADR-0096](../decisions/ADR-0096-a-companys-own-query-reads-beforehand.md) point 10.

**Setting this up opens nothing.** Which programs a real company may have run is a ruling of its own.

## What the server needs

- Linux 5.14 or later with systemd and `util-linux` (every server distribution has it). Nothing is installed.
  From 6.9 on each room switches the old kind of shared memory off for itself. An older one lets only the server's own
  root do that; there the service's limit on memory holds it, and the start line says so.
- Programs of an ordinary account may make their own namespaces. This is **off** in two cases, and
  then the service says so and does not start: inside a standard container, and where the server has
  switched it off (`user.max_user_namespaces=0`). On Ubuntu 23.10 and later it is on for programs
  with a profile; step 4 gives this one service its own.

## Set it up (as root, once)

1. The account, which nobody signs in with and which holds no login, key or password file:
   `useradd --system --no-create-home --shell /usr/sbin/nologin erp-room`
2. The group that may use the socket: `groupadd --system erp-code-room`, then
   `usermod -aG erp-code-room <account of the ERP>` and the same for the accounts of the staff worker and of
   `staff programs`. Nobody else.
   The new account reads the program folder. **No file with a login, key or password may be readable to it**, there or
   anywhere: the service looks only at its own settings and home. Try it: `sudo -u erp-room cat <that file>` must be refused.
3. Copy [the unit file](code-room/erp-code-room.service) to `/etc/systemd/system/` and put this server's paths in.
   Its limits are part of the walls: the service does not start without `MemoryMax` and `TasksMax`, nor, on a server
   with swap, without `MemorySwapMax`.
4. Ubuntu 23.10 and later: copy [the profile](code-room/erp-code-room.apparmor) to `/etc/apparmor.d/erp-code-room` and
   run `apparmor_parser -r /etc/apparmor.d/erp-code-room`. It hangs on no path, so no other program gets it. **Every
   other server, also Ubuntu 22.04 and Debian 12**, whose AppArmor is too old for this profile: take the line
   `AppArmorProfile=` out of the unit file. With a profile that is not loaded the service does not start.
5. `systemctl daemon-reload && systemctl enable --now erp-code-room`
6. Give the ERP, the staff worker and `staff programs` `CODE_ROOM_SOCKET=/run/erp-code-room/room.sock` and restart them.

At each start the service runs a program that tries every wall from the inside: environment, files, writing,
`/proc`, other processes, open handles, network, sockets, names, further namespaces, rights, memory, many
processes. It says `CODE_ROOM_STARTED` and how shared memory is held (`off in each room`, or `held by the memory limit
of the service`), or one sentence that names the wall that is missing, and does not listen.

`staff services` can run it too (`STAFF_SERVICES=room`, alone under its own account: no setting lets it stand beside
another service), but then something
else must set the limits of its control group.

The command line of the demo (`pnpm customize`) runs programs in its own process, beside its login. Never use it on a
database where people sign in.

## Watch it

`CODE_ROOM_SOCKET=… staff room-check` ends with 0 and one line of figures: rooms ready, running, waiting, answered and
stopped since the start. Otherwise it ends with 1 and says `no answer` or `another version`. The callers write
`CODE_ROOM_NO_ANSWER` or `CODE_ROOM_OTHER_VERSION` to standard error when a run found no room.

People read "Programs of a company cannot run right now. Nothing was changed. Try again in a moment." A
change that waits to go live waits on, and a workflow takes its step again at the next pass; neither loses an attempt.
A platform upgrade waits too; from the second time on the owner of the business reads so on Customize.

## Update it, take it away

Restart this service first, then the ERP and the worker. Caller and service must have the same version of the
protocol, of the engine and of Node; until they do, programs are refused in the words above. To take it away, stop
the service and remove `CODE_ROOM_SOCKET`. Nothing is stored in it: its folder holds copies of Node and the engine.

## Limits

8 runs at once, 3 for one company; 2 places are kept for saves and presses, and one of each company's. 2 compiles at
once. 64 callers at once. A run may wait 5 seconds for its place. About 70 MB for each room, 5 of them standing ready.
More at once would need more memory: `ROOM_LIMITS` in `code-room.ts` and `MemoryMax` go together.

## What stays open

- A fault in Linux itself, or in the processor. Rooms are processes of one kernel. There is no filter on system calls:
  Node cannot set one for a room. `SystemCallFilter=` in the unit file would cover the rooms too, but must leave
  open what the service needs to build them, so it would close only rarely used calls.
- One room that takes all memory of the service can end the others of that moment; those runs are refused or stopped, and nothing
  outside the service is touched. A run that ended so while its room kept within its own limit is told "no room", never as the fault
  of its program. A limit for each room (`Delegate=yes`) can come later.
- Whoever takes over the service itself sees the runs of that moment, but holds no login.
- Faults in the engine: a named owner and deputy watch them
  ([engine patch policy](engine-patch-policy.md)). Both names are still empty, and must be there before the first real workflow.
