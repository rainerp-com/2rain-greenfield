Verdict: ACCEPT
2d23d9c0aa0b1154c530a248c592c64850e22b8f

Read against base 28e63b0b0. While I read, two commits were added (0273be3c4, ea6eefc6a). They only add the packet record. I read the record as claims; the verdict is for 2d23d9c0a.

## Blocking defects
None.

## What I checked
**Test files (by script, all 837 changed files under test/postgres)**
- 835 files changed in exactly one line, the `// postgres-suite:` tag on line 1. 824 of these moved between general shards or got a new estimate; 11 moved from a named suite to a general shard.
- The other two are the stock count file and its new second half. The two halves joined are the old test bodies, character for character. Shared helpers moved to `test/helpers/stock-counts-suite.ts`; apart from `export` and line wrapping they are the same lines.
- Tagged files: 873 before, 874 after. None lost, none untagged, none with two tags.
- 451 shards, numbered without gaps. The two matrices hold 226 and 225, no shard twice, and together exactly the tagged shards. All 451 have a package script and stand once in `test`, `test:postgres` and `run-matrix.sh`.
- The production build step follows `document-templates` to shard 212. The moved files run with the same runner and the same 30-minute limit as before.

**Workflows (job by job)**
- No time limit raised, no permission, secret, action version or network call added, no `continue-on-error`, no job removed. The new jobs use the same pinned actions.
- `ci-gate.mjs`, `check-ci-results.mjs`, `ci-selection.mjs` and the reachability comparison are unchanged. The job name `CI gate` is unchanged. `browser-stock` is in the `needs` of the roll-up and is required to succeed in a full run.
- A skipped, cancelled or timed-out job still makes the roll-up red. Evidence is still tied to the commit, the run and the attempt.
- `quality`: every check is still there. After a good build each check runs even if an earlier one is red, and any red step still makes the job red. dist/ is ignored by eslint and prettier, so running them after the build changes nothing.
- Evidence downloads: every artifact matches exactly one download; the largest holds 25 by my count (limit 32, still tested).

**Controls**
- All 46 controls that point at a changed file find their text exactly once. The re-pointed older ones keep the same mutation, and the tests they must turn red are in the file they now name.
- The new count of controls is red for a missing job, a red or stopped matrix, a skipped matrix, a missing name and a doubled name. A missing list is refused.

## Is the saving measured?
Partly. The inputs are measured, the result is a simulation; no run of this branch exists yet.
- Measured: the three runs took 43.5, 40.9 and 43.0 minutes with about 180 jobs at once. One long shard that started late set the end (shard 321: 25.9 minutes, started at minute 15).
- I sampled 14 retagged files in the evidence of those runs. The new estimates are the medians, 0 to 6 % high. That is the safe side.
- My own simulation (real job times, 180 at once, observed noise) gives about 42 to 45 minutes before and 34 to 35 after, roll-up included. The record says 42 before and 29 to 31 after. Expect 8 to 11 minutes saved, not a promise of 30.
- Machine time goes up a little, about 2 hours on 67, because 96 more jobs each install first.

## Not blocking
1. `rf1-stock-spec-in-no-job` does not show what its name says, see below.
2. Room for growth is 500 shards, not 601: the matrices stop at 250 each. 451 are used. The generator refuses more, so this fails loudly.
3. "Near a time limit" is a warning in the run summary, and it leaves out setup time, so it names a job a little late. Only the command by hand exits 1.
4. `ci-times.mjs seconds` has not yet read a real download (the record says so). Try it on the next run.
5. Any red except types or build now lets a queue run go to its end. The brief asks for this; a red queue entry holds the queue longer.
6. ci.yml line 1389 still says the stock count file takes about 15 minutes.

## Controls that are not genuine
- `rf1-stock-spec-in-no-job`: both browser configs read the same pattern, so the mutation sends item-stock back to the inventory job; it never runs in no job. The control proves the assignment only. The real danger is covered by the older "exactly one job" loop in the same test. Better: mutate `testMatch` in `playwright.stock.config.ts`.

## Join notes
- Any row that adds or retags a PostgreSQL file clashes on line 1 tags, ci.yml matrices, package.json and run-matrix.sh. Take this packet's tags, then run `pack-postgres-shards.mjs` and `regen-shared.mjs`; never merge the lists by hand.
- Controls elsewhere that quote text of the `control` job in evidence.yml or main-evidence.yml will find it twice now.

## Not verified (needs a real run)
- That GitHub hands on `broken` from a failed `quality` job. If not, a broken build runs to the end and is still red.
- That `strategy.job-total` arrives as a job output. If it is empty, the count is red, never green.
- The wall time, the real minutes of the new shards, a run with more than 256 controls.
- I ran no test and no control.
