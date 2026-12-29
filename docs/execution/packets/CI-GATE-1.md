# CI-GATE-1: a stopped run gives its machines back, and a late night run leaves the day alone

Status: CODE FINAL (checks green in the lane; one independent read, ACCEPT)
CI tier: pull request
Brief of 29 December 2026. No page, block, right or grant; no new right for any token.

## What was seen on GitHub, 29 December
- Run 52575910773 was stopped at 18:11; its "CI gate" got a machine at 18:41. Its full run was 37 minutes old.
- Run 52582779114 was stopped at 18:54; its gate got a machine at 19:11. Its full run was 12 minutes old.
- Both times the job that started the full run had ended within 15 seconds of the push. It has a machine and may stop runs, so it is the one to do it.
- The night run began at 17:57 instead of 10:17, on 0e3b8857d. Queue run 52557157166 had run everything green on that commit.

## What changes
| Before | Now |
|---|---|
| The full run of a replaced quick run went on until the new quick run stopped it, and that one waited for the old gate | The job that started it stops it (`promote` in `ci.yml`, a last step that runs only when the job is stopped) |
| A night run hours late ran full in the day | More than three hours late, on a commit the queue itself ran whole and green: quick jobs and scans, with a notice that says so. It has no full roll-up, so the next night on time runs full |

It stops only the run it started, only under 30 minutes (`WAIT_FROM_MINUTES`, held equal by a test), and only when the newest pull request run of that branch is newer than its own and holds another commit. A stop by hand, a lost machine, an error, a fork's branch of the same name or an unreadable answer stops nothing.

"CI gate" stays `always()`. A test holds that, and that a stopped run is red there: GitHub counts a skipped required check as passed.

## Decisions
- The token of that job cannot read the branch. It reads the list of runs, which its right covers: the newer push has a run there, because that run is what stopped it.
- A late night run on a commit whose earlier night run was red or stopped runs full.
- A night run started again by hand runs full, however late: it is the repeat of a red one.
- "Late" is counted when the night run gets its first machine, from the time in `ci.yml`.

## Limits
- A full run of 30 minutes or more is left alone, as the brief says. The first case above would still have waited: for a push that changes the program nobody uses that old run, but this job cannot tell which kind of push it was.
- When the queue said yes on a proof and ran nothing itself (4 of the last 5 green landings), a late night run still runs full. The brief asks for a whole run that was green in the queue.
- A stop in the two seconds while the full run is being started leaves that run without a number; it goes on as before.
- A late night run that was quick still has the title "CI full" (GitHub gives it before the choice is made). Whoever watches the nights reads the notice or the roll-up's name.

## Checked
Thirteen CI test files, types, eslint, prettier, the shared values, the records and `check-expected-red.sh`. Both new tests were red on the old files. One test here cannot run without Docker (`repository-hygiene`, "matrix lock"); it is red on main on this machine too.
Read: ACCEPT at 149b67b66 with two small points, both closed after it: a red earlier night, and the commit missing from the log line.

## Not checked
The stop itself on GitHub: only a real push over a young full run shows it. The step's question was asked of GitHub's real list by hand and gave the right run; the rest ran against recorded answers.

## Test it yourself
`node --import tsx --test test/architecture/ci-tiers.test.ts test/architecture/proven-reuse.test.ts`. On GitHub: push twice to a ready pull request, the second within 30 minutes of the first full run; the first run's "Run full CI on the selected commit" ends with "is stopped", and the new run begins within about a minute.
