# PUBLISH-CLEAN-1 — the check before a version goes live leaves nothing behind

Status: STOPPED on the owner's order, 1 January (slices 1 and 2 written; what is open stands under Not verified)
CI tier: pull request
Lane 31 December and 1 January, `packet/PUBLISH-CLEAN-1`; slice 2 stands on `packet/BATCH-308` f9fe040764. Critical: `release-verification-service.ts`, migration 0513 (provisional). Which blocks make this? None: it is the platform's own check before a version goes live. Nothing here names a record type, a page or a trade.

## FOR THE OWNER
- **After a stop in the middle of publishing, the trial records go away by themselves.** Before a version goes live the program tries everything out with trial records, in the company's own lists, and archives them. A restart or a power cut in between left them there, to be seen and chosen, until somebody published again. Now they are archived when the program starts, and by the worker at its next look (every 30 seconds).
- **While a version is tried, nobody sees a trial record any more** (slice 2): not in a list, a form, a search or a report, and not after a stop in the middle. The trials run in a place of their own beside the company's: another environment of the same business, in the same tables, parted from it by the wall that parts two environments already.
- **Nothing opens.** No login, no right for anybody, no tick, no clock, no table. New in the database, as its picture (`db/schema.snapshot.json`) shows:
  - one column, `environments.trial_of`: of which environment this is the trial place; with one key, one foreign key and one check.
  - `platform.trial_environment`: makes the trial place or finds it, and gives the identity the check runs as the same rights there as in the company, added and taken away. For the installer's login alone.
  - `north_star_internal.trial_place_kept`: nobody may call it; four triggers do. A trial place is one from its first moment or never; it has none of its own; nothing goes live in it; a proof was made here or in the trial place of here.
  - changed: a trial place gets no live pointer when it is made; a proof that names another is held to the same version and the same result.
  - changed, only to leave trial places out: `workflow_environment_ids`, `business_calendar_standing`, `staff_realm_configured`.
- **While left trial records are cleared**, at most about a minute, saving a draft can say that another publish is under way, as it does during a publish today.
- A publish takes as long as before: the check itself 40.7 s in the trial place and 40.4 s in the company's (combined business), plus 1 to 2 s to put the version there once. Backups grow as they do today.

## What is built: slice 1
- `unfinishedChecks` (`verification-leftovers.ts`): what checks of any release left live, by the proof that stands since PUBLISH-RETRY-1 (the change documents; never a name or an age). The first look of a program reads all documents of releases that never went live; a later one only what was written since the last clean look, less five minutes, by record type and time, for which there is an index. Measured with 251,250 documents: first look 114 ms, a later one 3 ms.
- `archiveUnfinishedCheck` (`release-verification-service.ts`): archives the records of one release through that very release, so types the live version does not know go too. Same order, same proof before each archive, same audited writes as the clean-up of the next check, which stays as it was. The executor is now made in `#withCandidateExecutor`, which the check itself uses as well; the check is unchanged.
- `clearUnfinishedChecks` (`customization-service.ts`): under the release scope lock. While somebody holds it the worker touches nothing and comes by again. What fails is told with its reason, tried again after a growing wait (30 seconds to 30 minutes), and refuses nothing.
- Callers: `createComposedApplicationRuntime`, before anybody is served; `runStaffWorkerPass`, before approved versions go live. A failure ends neither the start nor the pass.
- Log lines: `UNFINISHED_CHECK_CLEARED`, `UNFINISHED_CHECK_NOT_CLEARED` (start); `STAFF_UNFINISHED_CHECK_CLEARED`, `STAFF_UNFINISHED_CHECK_WAITING` (worker).

## What is built: slice 2 (design: docs/design-notes/PUBLISH-CLEAN.md)
- `trial-environment.ts` makes the trial place and puts the version in it. Both roads to a live version (`ensureReleaseAdmitted`, `admitReleaseVerifiedHere`) run every scenario there. Workflow programs are tried in the company's environment as before: they make no record.
- Two proofs: that of the trial place first, then the company's, which names it, in one transaction with those of its workflows. Cut between the two: the next try runs no scenario again. The staff worker takes a proof it finds only when its witness holds that digest.
- Left trial records are looked for in both environments, under the lock of the company's: an older program left its own in the company's. `ownLeftoverRecordIds` asks the company's alone, for it serves `assertNoLiveRows`, which asks only there.
- No live pointer in a trial place, where the design first had an empty one; any other environment without one is refused as before. `PostgresReleaseVerificationFederationService`, which only tests called, is gone.

## Is the check as strong? Measured, 1 January
The whole check was run in both places with `track_functions` and the statement log on: the shipped application (278 results) and the combined business (781). The same results, the same 50 and 60 functions, the same committed records, change documents and archives; none left live.
- Of these functions, three read the live pointer or stand on it with an effect. `reservation_stock_keep` (51 calls) has no plan there and says nothing: it refuses stock held by a booking, and a trial item has none; it would matter if a scenario ever books. `move_approval_consume` asks whether the version at hand is the live one: a candidate never was. `require_record_archivable` reads it only for customer links of names that are merged. `outside_access_lapsed`, `outside_suspend_archived` and `docgen_restore_raised` end before it.
- The program itself asks for the pointer in one place, `CandidateDefinitionLoader`.
- Definer functions that read a table with an environment and never name one: 41. Each goes by a key of its own (a session, a connection, a mailbox, a ticket), is a sweep, or asks for the calendar or the people of the business. `module_table_exceeds` and `module_links_unmatched` read whole module tables, trial rows too, as they did before.
- A change of the tables fills in values by environment, so older trial rows are passed over; the compiler admits that step only where a row without the value reads right.

## Decisions
- The start waits for the clean-up: seconds, at most about a minute after a stop late in a check of the whole starter. Serving first would show the trial records during that minute. A start that is cut off again goes on where it was, for each archive is a commit of its own.
- A trial record that somebody changed since is theirs: it stays, and is told once for each run of the program.

## Gates (sandbox, PostgreSQL 16, Node 22.22.2)
- Both type checks: 0. ESLint and Prettier on what was touched; `regen-shared --check`; every control names live text.
- `trial-place` 1/1: a second person reads 79 pages all through a publish, on a type made up there; kills at three points; what the database holds; rights added and taken away.
- `trial-place-refusals` 2/2: a fault of the storage, a guard of the database, an archive that is refused and a right that is missing refuse in the same words as before; a version that changes the tables goes live over older trials; what an older program left in the company goes at the next start.
- `own-numbering-automation`, `staff-review-recovery` 1/1 (a cut between the two proofs, with a workflow and by the staff worker; a proof that is not the worker's), `staff-review-requests`, `document-numbering`, `party-runtime`, `unfinished-check-cleared`, `erasing-columns`, `company-set-up-check` (its left companies are made as an older program did).
- GitHub, at 1c9cbbf7a9 (the program has not changed since): 40 named files and the snapshots were asked for; no result was seen.
- Controls: `test/evidence/PUBLISH-CLEAN-1.expected-red.json`, nine. Red for their reason and restored after slice 2: trials-in-their-place, right-taken-away, worker-takes-its-own-proof, start-clears, running-check-kept.

## Not verified
- Slice 2, at the stop: the second read (the difference 1c9cbbf7a9..43a9a7e2ae) has not answered. Controls without a result: no-other-result, left-by-an-older-program, next-look-overlaps, worker-pass-clears, `publish-speed-3-left-live-refused`, `company-of-a-cut-check`. No build was run by hand. Preflight, run while files were still changing, said 5 of 19 steps failed; the causes were not looked at.
- `own-numbering-automation`, `staff-review-requests`, `document-numbering`, `party-runtime` and `unfinished-check-cleared` were green before batch 308 was merged in, and not run whole since.
- Whole suites: GitHub's. A start through a file of the whole starter business with thousands of leftovers was not timed.

## Test it yourself
1. Press Approve on a change in Customize, and keep the list of items open in a second window. Load it again and again: no trial item comes, and none can be found by search.
2. Press Approve on another change and kill the program after about ten seconds. Start it again: the log says `UNFINISHED_CHECK_CLEARED` and how many. The list never showed one.
