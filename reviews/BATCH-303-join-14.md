Verdict: ACCEPT
a8f372434ab5d09e6f774554f1f3f24b0b759386

The fourteenth read of the join BATCH-303, with git only; no suite was run by me. Read: c020bf2887..a8f372434a (one commit, 520 files). I took both layouts apart from the files themselves and compared them; I did not go by what the commit says.

## Musts

None.

## The four questions

1. **Does every test file that ran before still run, once?** Yes.
   - The same 2,006 test files stand under test/postgres before and after. 1,968 are in the numbered shards, each with one tag on line 1; the other 38 are in the ten named suites, untouched.
   - The shards are 1 to 868 without a gap. Each number stands exactly once in the scripts of package.json, in `test`, in `test:postgres`, in run-matrix.sh and in the four matrices of ci.yml (217 each, under the limit of 250). No list names a shard that is gone.
   - 284 files changed their shard, all of them out of 856 to 955. No file of the shards 1 to 855 moved.
   - The shard that builds the application (189) still holds the file that needs it, and `test:postgres:inventory` names exactly the shards of its ten files.
2. **Is every changed line under test/postgres the tag and nothing else?** Yes: 516 files, one changed line each, line 1, a well-formed tag before and after. 284 have a new shard, the other 232 only new seconds. No file was added, taken away or renamed, and no mode changed.
3. **Is anything in ci.yml changed beside the lists?** No. With the lines of numbers left out, the two files are the same to the byte. The order in the four lists is the one the script gives (the longest first, dealt in turn).
4. **Is the new architecture test right?** Yes. It counts 911 now and would have counted 998 before, so it is red on the old layout for the reason it names. Its limit fits: a run leaves one file for each shard, 39 more with evidence and 8 of other kinds, which gives exactly the 1,002 that were seen and 915 now. At its limit of 960 a run leaves 964, and about 979 if every step that can leave a file does. See should 1 for what it does not hold.

## Time

No limit was changed: 480 s for a shard with several files, 1,100 s for a file alone, 30 minutes for a job. No shard is over its limit by the new seconds. 413 files were given fewer seconds and 99 more. I cannot see the measurements themselves with git. If every older, higher figure were the true one, 129 shards would pass 480 s, the longest at 1,280 s, still under the 30 minutes. A wrong estimate would show as a slow or cancelled job, never as a test left out without a word.

## Shoulds

1. **"Re-run all jobs" can still go red at the roll-up.** The files of the first attempt stay in the list of the same run (the comment above `artifactForAttempt` in test-reachability.test.ts tells of such a case). A second whole attempt makes about 1,830, and the list ends at 1,000. This was so before this commit and does not hold the batch. Until it is cured: after a red that was chance, start a NEW run, not a second attempt. Cure: let the download ask for the names it wants, or leave one file for several shards; until then a sentence at the new test and in docs/execution/evidence-on-demand.md.
2. **There is room for 49 more shards.** After that every new test file must go into a shard with room, and most are packed close to 480 s. The cure of should 1 takes this limit away too.

## Rule zero

Not touched: no line of the program is in this difference.

## For the owner

Nothing opens. There is no new function, login, right, table or migration.
