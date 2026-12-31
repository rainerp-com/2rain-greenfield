# Second read of slice 1 of UPGRADE-REPAIR-1, the difference 863400ec41 to 1563cf6529, by the same reader

ACCEPT WITH MUSTS

One must, one line long. Read by opening the code at 1563cf6529; I ran no test. CS = packages/postgres-provider/src/customization-service.ts.

MUST
1. The cure breaks a break-it control, and CI checks that in every full run. test/evidence/STAFF-APPROVAL-MERGE-1.expected-red.json, line 116 (`downgrade-judged-by-version`), names the line `    return comparePackageVersions(mine, theirs) < 0;`. It stood once at 863400ec41 and is gone now (CS 6781-6782). ci.yml 462-464 runs `check:expected-red` over all manifests, and test/helpers/expected-red.mjs 324-331 refuses a missing line (EXPECTED_RED_VICTIM_ABSENT). The batch would turn red.
   Cure: set `original` to `    return order < 0 || (order === 0 && stored.given_first);\n` and keep the replacement `return false`. I compared all 118 controls on files this branch changes: this is the only one lost. The record does not list this check among what was run.

1. IS EACH MUST CURED?
- Older server: yes, except one narrow way (below). Case by case:
  - Rolled back: older; no draft, nothing prepared by a worker, nothing put up, no notice.
  - Three versions in a row: right; the test has four with the same number.
  - Never given to this company: changes nothing (CS 6743-6747).
  - Two servers at once: starts are recorded under the release lock, and the times never change afterwards.
  - Same base recorded twice: `ensurePersistedRelease` reuses the row and the oldest is read, so no harm.
  - Restored database: the times come back with it; a version it no longer knows does nothing until its start.
  - Founded after the newer version: safe if the older one is in the list the newer ships with. That holds now: 295 ships with 293 in front of it, and a start records them in that order.
- The way that stays open: a company founded on the newer version, and an older one that is NOT in that list. Its full start records its base later than the live one, so it counts as newer: it may draft, and its worker puts the way back up as "a new version". This needs that no migration lies between the two, because otherwise the start refuses (migrations.ts, MigrationDriftError). Narrow, and a person must still approve: a SHOULD.
- Storage in the sign-in: said truly in the record, the page and the refusal, and the signed-in test shows it.
- Notice: every sentence I followed is true. One state is silent where it should speak, see the first SHOULD.

SHOULDS
- A company with no change of its own gets no notice even when its new version was refused at the start (CS 2570, `!active.chain.length`). At 863400ec41 it got one, and BOOKS-PARTS-1's record now says "it is told so". Cure: with an empty chain, still tell a recorded refusal.
- Record: "A program whose version this company was never given changes nothing" and "no worker puts it up" need the exception above. The lasting cure is a number that rises with each shipped version.
- That number would also free a re-shipped, byte-identical older version. Today a company on the version after it could then not draft at all (the record says it counts as going back).
- The storage sentences say "once somebody has decided". I found no way to decide "no"; add "or after 23 hours".
- `status()` now reads the whole stored design of the live base on each Customize page while a version waits. The parse of our own is kept in memory. Reading only the version in SQL would be cheaper.

2. ANYTHING NEW THAT HARMS? None found.
- `#prepareAgain` after `recover()` runs outside the lock and swallows its own failure. If a start met an unverified switch before it recorded its base, drafting stays refused until the next start; the sentence says so.
- The 30 seconds reach `#prepareUpgrade` only where the program sets them (the worker). A start waits as before; a timeout is logged and tried again.
- `settles` is stored with the refusal and shown only as a fixed state; no name gets out.

3. FILES THAT WENT: right.
- `onlyKeepsActs` had no user left but its own test; nothing in packages, apps, tests or controls names it now. `partsInTasks` and `actsThatGoSentence` stay and are used; BOOKS-PARTS-1's control on that file still finds its line.
- BATCH-296's record claims nothing that rested on it. BOOKS-PARTS-1's record is right except for the sentence named above.

4. TESTS AND RECORD
- The tests would fail without the cure: equal numbers, drafting, preparing again, staging, never given, approved but not live, a failure inside `#prepareAgain`, and the page, board and button changes.
- The state table covers all ten states. Not tested: history unreadable gives no notice, a worker that meets a held lock, preparing after `recover()`, and the founded-later case.
- "No other place decides by that number" is true: one caller. `STAFF_UPGRADE_ALREADY_STAGED` is as the record says (0223). The 23-hours point I suspected is answered: the test approves 24 hours later and it goes live.

5. CAN IT LAND ALONE? Yes, once the one line in the manifest is changed; it needs no further read from me.
- It merges into packet/BATCH-296 (a9c5e3fc58) without conflict; the batch has changed none of the same files since. PostgreSQL shards 1 to 911 each stand once in ci.yml, and 911 is in package.json and run-matrix.sh.

NOT CHECKED: no test, type check or database; real times; translations.
TO DISCLOSE: I tried the merge with `git merge-tree --write-tree`, which left loose objects in .git. No branch, commit or file changed.
