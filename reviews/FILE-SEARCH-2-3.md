Verdict: ACCEPT
e446fc6acd9cbf457b431390e4f0a3f8a9be87f8

Read: the difference 8aeb66b725..e446fc6acd, by git only. Nothing was run; what the record says was run is taken as written.

**In short:** the must is cured in code in all four cases, and nothing changed for the worse for the keeper of CODE-ROOM-1 or for the program that reads PDFs. The new test proves less than its name says in the case of a stop, and perhaps of memory. That holds up nothing, because the code of those cases is the same few lines.

## Musts
None.

## The must of the second read, case by case
`RoomEnd.now()` ends the first process of the room, after looking that it still is that process. Only where there is none (yet) does it end `unshare`.
- **Memory:** the look every 100 ms learns the first process, and calls `now()`. If one signal did not do it, the next look sends another.
- **Clock, output, stop:** all three go through the one `stop` in `overPipes`, which calls the `end` that the picture room hands in: `now()` again.
- **`unshare` ended by something else:** at its end the room is looked for once more and ended (`whole`), also when it lives on without `unshare`.
- **The first process is not mistaken:** with the flags we give, `unshare` makes one child only, and that one becomes the program.
- **Nobody waits for ever:** five seconds after the signal the pipe is let go, and five more are given to the room. If it still stands then, the turn says "cannot be ended", the file goes back uncounted, and the words of other files are read on.

## Whether the one class changed anything for the others
- **The keeper (`code-room.ts`): the same, and a little stricter.** It learns the first process at its first look, not only when the room says it is warm. So a room that never became warm is also looked at for memory, and is also waited for until it is gone. The excuse "ended because of others" is asked only after a program began, so the earlier look does not touch it. Its wait has no end in time, as before.
- **`overPipes` in `closed-worker.ts`:** its only other user is `inClosedWorker`. It hands in no `end`, so its child is killed as before. New is only that five seconds after that nobody waits any more; the answer is `bounds`, as for any that was killed.
- **Controls:** the lines that CODE-ROOM-1 and DOCS-1 change in these two files still stand there exactly once.

## The two shoulds of the second read
- Colours and 16-bit gray turned round are turned again, and what was cut off stays white. With a predictor they are not, which the record says.
- The sentence about swap stands above `hasSwap`. `OOMPolicy=continue` is on the installer's page and in the unit of the test.

## Shoulds (none holds up the join)
1. **The test looks for "both are there" and counts the wrong ones.** `alive()` finds the mark in the command line of every process. `unshare` and its child carry the whole command, mark included, before the program has begun. So two are there at once.
   - In the case of a stop the end then comes before the program cleared its signal. The old code would probably pass there too.
   - Cure: before the end, count only processes whose command line begins with `/usr/bin/perl`; after it, count all, as now.
2. **The memory case may take its 300 MB too early.** Perl can work out `'a' x 300_000_000` while it still reads the script, so before the signal is cleared. I did not try it. Cure: put the number into a variable first. With the count of should 1 it would show.
3. **One second is tight on a busy machine.** `clock: 1` also holds for the room in which the program says its name, before and after. If that takes longer, the test turns red for no fault. Two or three seconds, with the limits of the test moved along, are safer.

## The owner's list
Complete. The difference adds no function in the database, login, right, table or migration. RULE ZERO is kept.

## At the join
- As the first two reads say. `0498_file_pictures.sql` is provisional: STANDING-YES-1 slice 2 has a 0498 too.
- `file-pictures.test.ts` has still not run on GitHub: look there first.

## For the owner
- Nothing new.
