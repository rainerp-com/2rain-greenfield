Verdict: REVISE
8aeb66b72574de23888d091aac897995b19c5943

Read: the difference 3387961482..8aeb66b725, by git only. Nothing was run; what the record says was run is taken as written.

**In short:** the first half of the must is cured well: no room is made where the service has no limits, or runs as root, by one function for both kinds of room. The second half, the look from outside, is there but ends the wrong process. A program that was taken over can stay alive after it, and then it also stops the reading of all files.

## Musts
**M1. The room for pictures is ended through `unshare`, and what runs in the room can switch that off.**
- When a room is over its memory, `file-picture-room.ts` calls `outer.kill('SIGKILL')` and says "`unshare` takes the whole room with it". The clock, too much output and a stop do the same in `overPipes`.
- That is so only while the first process of the room keeps the signal that `--kill-child` gave it. CODE-ROOM-1 knows this: `Room.end()` ends the first process itself, for "a signal that hangs on `unshare` is a setting of that very process, which whoever holds it can clear". Its test `a program that clears its own end and forks is gone with all its processes when its time is over` holds it. The record says the room is looked at "as that one does"; at this point it is not.
- The harm, from a picture made to take over the program (the reason there is a room):
  1. It clears the signal, by one call to the system that needs no right. It goes over its memory or its time, `unshare` is ended, and the room lives on.
  2. Nobody looks at it any more: `firstInside(outer.pid)` finds nothing once `unshare` is gone. It can fill the memory of the service up to `MemoryMax`.
  3. It still holds the pipe of its output. `overPipes` waits for `close`, which comes only when that pipe is shut, and its clock has already gone off. So the turn never ends. Photos, scans and the words of new files stand still for every company until somebody restarts the service, and a stop of the service waits too.
- **Cure:** end a room by its first process, as `Room.end()` does, in all four cases: memory, clock, output, stop. Learn the number of that process while `unshare` lives, and check that it still stands under it before the signal. One function in `code-room-server.ts` for both kinds of room, so that they cannot part again; `overPipes` can take how its child is ended. After the end, wait for the room to be gone, but not for ever.
- **Test:** a program in a picture's room that clears the signal, forks and goes on. After its time, and after its memory, none of its processes is left, and the next picture is read. The text for it stands in `code-room.test.ts` (`STAYS`); it needs a seam for the program of the room.
- **With it, on the installer's page:** `OOMPolicy=continue` beside the three limits, as the unit of the code room has it. Without that line systemd by its own default stops the whole service when one process of it ends for lack of memory, so one picture, or one large PDF, would end the reader. The same line belongs in what OPEN-FOUR-1 wrote for `staff files`.

## Shoulds (none holds up the join)
1. **A picture in colour, or in 16-bit gray, with `Decode` turned round is no longer turned.** The old code turned the points of every kind without a predictor; the new table is made only for gray up to 8 bits. Cure: turn these as before, or list them. Rare in a scan.
2. **In `code-room-server.ts`** the line "Whether anything can be put out of memory onto a disk of this server" now stands above `serviceHoldsRooms`. It belongs to `hasSwap`.

## Looked at and right
- **The refusals:** `openPictureRoom` asks before it does anything else; the real reader hands in no seam, so the real limits count. Memory, swap, processes and root each have a test, and under the unit on GitHub the real limits are read.
- **CODE-ROOM-1:** the same questions with the same words. Only the order changed: a login in reach is now told before root. Both still refuse before anything is made. None of its controls points at a line that moved, and there is no circle between the two files.
- **The take in 0498:** the other kind is taken when the first has none; a file that three readers died of is left alone and the next one is looked for; the index fits both questions; `SKIP LOCKED`, the ticket and the right to ask are what they were. The old function without an argument is gone everywhere, also from the rights and the picture of the database.
- **Every fourth turn:** only turns that had a file count. The control still turns red at the sentence it names.
- **The room that is opened again:** a lost one is closed, its file goes back uncounted, the words of files are read meanwhile, and it is asked for again after five minutes. It is said once for each change.
- **Pictures out of a PDF:** gray that is turned round goes by a table, also with a predictor; a picture that was cut off gives what it has, and what is missing stays white where no predictor is used. The limit on unpacking stands.
- **`ci.yml`:** the program is installed exactly where the integration tests run, or where this file is selected. No check was weakened.
- **RULE ZERO:** kept; nothing in the difference names a type, a trade or a page.
- **The owner's list:** complete; the difference adds no function, login, right or table, only an argument to one function.

## At the join
- As the first read says. `file-pictures.test.ts` has still not run on GitHub.

## For the owner
- Nothing new.
