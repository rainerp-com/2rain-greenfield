Verdict: ACCEPT
ac37cbb60f5224ba1a0c270754d9018e45eacc23

Only the lines changed since 1549fa4e46. P = `packages/postgres-provider/src`. Git reads only; I ran nothing. No blocking finding.

## The two blocking points
1. **Linux before 6.9: cured.** `P/code-room-walls.ts:42-48`: the two shared-memory lines may fail only below 6.9; from 6.9 on a failure still ends the room, and the proof (`code-room-probe.mjs`, `ipcmk`) refuses if shared memory can be had there. All other walls are the same on every version.
   Honest difference: on an older Linux a program that has already broken out of the engine can take shared memory that no process shows, so the look every 100 ms misses it. The memory limit of the service still holds it, it cannot pass to another room, and it goes with its room. It can end other runs of that moment; those are told "no room". That is less fair between rooms, not a way out. The start line says which of the two holds. A stand-in was tried, no real older Linux.
2. **The shipped unit file: cured.** `PrivateTmp=yes`, and an `[Install]` part without which `enable` did nothing. A test installs the file unchanged on a new account, asks `room-check` from an account in the group (answer) and from one outside it (none). On GitHub this runs with the AppArmor profile for the first time.

## The ten small ones
All done or answered: 1 a caller that leaves ends its room and its waiting, tried; 2 the demo's command line; 3 a code of its own, the upgrade waits; 4 memory taken by others is "no room"; 5 no exception for a shared account, control repaired; 6 the company is named; 7 comment; 8 a room that cannot be started is "no room"; 9 swap asked for, 64 callers; 10 the owner's list. The memory of all processes of a room is now counted, not of its first alone: thicker than before.

## The ruling on skipped wall tests: kept
`test/helpers/code-room.ts:73-85`: skipped by name only without root, without `CODE_ROOM_TEST=unit` and not on GitHub. On GitHub a wall that cannot be tried throws, so it is red. Two cases inside the list of missing walls depend on the machine and drop out silently: no limit on swap (only where there is swap) and no profile (only where Ubuntu restricts such rooms). See small 4.

## Did a cure open anything
- Unit file, group, socket (0660, folder 0750) and profile allow nothing more. A private `/tmp` is less than before.
- "No room is a wait": it can last as long as the room is away, by design. It holds up only other versions of the same company's own upgrade; decisions, activations and other companies go on. The worker logs it on each pass.
- Still closed everywhere: without `CODE_ROOM_SOCKET` a signed-in process runs no company code; nothing in the repository sets it for the ERP or the worker; the closed kinds and `companyCodeHere` are untouched.

## Small, none blocks
1. `docs/operations/code-room.md` step 4 is wrong for Ubuntu 22.04 and Debian 12: they have AppArmor, but one too old for this profile, and a unit that names a profile that is not loaded does not start (it fails closed). Cure: "Ubuntu 23.10 and later: load the profile; every other server: take the line out". The steps below say it so.
2. `P/customization-service.ts:6195-6213`: a waiting upgrade is never told to the owner, only logged. Cure: after some passes one sentence on Customize, as a waiting activation has.
3. `apps/api/scripts/customize-cli.ts:80`: it says `here` for whatever database it is pointed at. Cure: refuse a signed-in database, or say in the guide never to use it there.
4. Let the two machine-dependent cases print that they were left out, and read the first GitHub output for both.
5. The guide should say that the service's account can read the program folder, so files with logins must not be readable there: the keeper looks only at its settings and its home.

## The installer's steps, in order
Before: the server has Linux 5.14 or later, about 3 GB of memory to spare, and is not a container. The program stands in one folder (here `/srv/erp`). The new account may read it, but no file with a password or key in it.
1. **Make an account that owns nothing:** `useradd --system --no-create-home --shell /usr/sbin/nologin erp-room`. Nobody signs in with it.
2. **Make the group that may ask:** `groupadd --system erp-code-room`, then `usermod -aG erp-code-room <account of the ERP>` and the same for the staff worker. Nobody else.
3. **Put the service file in place:** copy `erp-code-room.service` to `/etc/systemd/system/` and write this server's folders in it. Leave the limits as they are.
4. **Ubuntu 23.10 or later:** copy `erp-code-room.apparmor` to `/etc/apparmor.d/erp-code-room` and run `apparmor_parser -r /etc/apparmor.d/erp-code-room`. **Any other server:** take the line `AppArmorProfile=` out of the service file instead.
5. **Start it:** `systemctl daemon-reload`, then `systemctl enable --now erp-code-room`.
6. **Look before going on:** `journalctl -u erp-code-room` must say `CODE_ROOM_STARTED`. If it names a missing wall, stop: nothing is open, and nothing else is harmed.
7. **Ask it as the ERP does**, in the program folder: `sudo -u <account of the ERP> env CODE_ROOM_SOCKET=/run/erp-code-room/room.sock ICU_TIMEZONE_FILES_DIR=/srv/erp/zone-data/icu /srv/erp/node/bin/node --import tsx apps/api/src/staff-main.ts room-check`. It must say `CODE_ROOM_WELL`.
8. **Tell the two that may ask:** give the ERP and the staff worker `CODE_ROOM_SOCKET=/run/erp-code-room/room.sock` and restart both (the restart also gives them the new group).
9. **This still opens no new kind of program.** That is a yes of its own from the owner, after a named owner and a deputy stand in `engine-patch-policy.md`.
To undo it: take the setting away from both, restart them, then `systemctl disable --now erp-code-room`.
