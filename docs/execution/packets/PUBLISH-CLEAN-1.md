# PUBLISH-CLEAN-1 — the check before a version goes live leaves nothing behind

Status: SLICE 1 BUILT (slice 2 is a design, not in this commit)
CI tier: pull request
Lane 2026-12-31, `packet/PUBLISH-CLEAN-1` from `packet/BATCH-307` 67912e75b. Critical: `release-verification-service.ts`. Which blocks make this? None: it is the platform's own check before a version goes live. Nothing here names a record type, a page or a trade.

## FOR THE OWNER
- **After a stop in the middle of publishing, the trial records go away by themselves.** Before a version goes live the program tries everything out with trial records, in the company's own lists, and archives them. A restart or a power cut in between left them there, to be seen and chosen, until somebody published again. Now they are archived when the program starts, and by the worker at its next look (every 30 seconds).
- **Nothing is open that was closed.** No migration, login, right, function, table, tick or clock is new.
- **While they are cleared**, at most about a minute, saving a draft can say that another publish is under way, as it does during a publish today.
- **Not cured by this slice:** while a publish runs undisturbed, its trial records still stand in the lists for about two minutes. That is slice 2.

## What is built
- `unfinishedChecks` (`verification-leftovers.ts`): what checks of any release left live, by the proof that stands since PUBLISH-RETRY-1 (the change documents; never a name or an age). The first look of a program reads all documents of releases that never went live; a later one only what was written since the last clean look, less five minutes, by record type and time, for which there is an index. Measured with 251,250 documents: first look 114 ms, a later one 3 ms.
- `archiveUnfinishedCheck` (`release-verification-service.ts`): archives the records of one release through that very release, so types the live version does not know go too. Same order, same proof before each archive, same audited writes as the clean-up of the next check, which stays as it was. The executor is now made in `#withCandidateExecutor`, which the check itself uses as well; the check is unchanged.
- `clearUnfinishedChecks` (`customization-service.ts`): under the release scope lock. While somebody holds it the worker touches nothing and comes by again. What fails is told with its reason, tried again after a growing wait (30 seconds to 30 minutes), and refuses nothing.
- Callers: `createComposedApplicationRuntime`, before anybody is served; `runStaffWorkerPass`, before approved versions go live. A failure ends neither the start nor the pass.
- Log lines: `UNFINISHED_CHECK_CLEARED`, `UNFINISHED_CHECK_NOT_CLEARED` (start); `STAFF_UNFINISHED_CHECK_CLEARED`, `STAFF_UNFINISHED_CHECK_WAITING` (worker).

## Decisions
- The start waits for the clean-up: seconds, at most about a minute after a stop late in a check of the whole starter. Serving first would show the trial records during that minute. A start that is cut off again goes on where it was, for each archive is a commit of its own.
- A trial record that somebody changed since is theirs: it stays, and is told once for each run of the program.

## Gates (sandbox, PostgreSQL 16, Node 22.22.2)
- Both type checks: 0. Prettier on what was touched.
- `unfinished-check-cleared` 1/1: killed in the scenarios, before and in the clean-up; the next start, then the worker's call; a check that runs is left alone; a record somebody changed stays; a clean-up that is itself cut off goes on later; a draft with types the live version does not know is cleared and can still be approved.
- `unfinished-check-worker` 1/1: the real sign-in, its own logins, a pass of the staff worker (451 records).
- `company-set-up-check` (COMPANY-2): it said that the companies of a cut check are still live after the start. Now they are live when the start judges them, get nothing, and are archived after that. Its control `company-of-a-cut-check` stands.
- Controls: `test/evidence/PUBLISH-CLEAN-1.expected-red.json`, four, each red for its reason and restored.

## Not verified
- Whole suites: GitHub's. A start through a file of the whole starter business with thousands of leftovers was not timed.

## Test it yourself
1. Start the program, press Approve on a change in Customize, and kill the program after about ten seconds.
2. Start it again: the log says `UNFINISHED_CHECK_CLEARED` and how many. The list of items shows none of them.
