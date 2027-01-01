# Evidence on demand: expected-red controls and the schema snapshot on GitHub

Two steps that tie the laptop up for hours run on GitHub's runners instead, when
a pull request asks for them by label (`.github/workflows/evidence.yml`, approved
by the owner 2026-10-04). Without a label every job is skipped, so they cost
nothing. The token is read-only: nothing is committed for you.

| Label | What runs |
|---|---|
| `run-controls` | `bash scripts/check-expected-red.sh --run <name>`, one control per job, in four matrices of four at a time (up to 1,024 controls), 45 minutes per job. The job `Every selected control ran` is red unless the controls run are exactly the ones selected. **Which controls:** every `test/evidence/*.expected-red.json` entry the pull request adds or changes against its base. **Override:** a line `controls: name1 name2` in the pull request body runs exactly those names. |
| `regen-snapshot` | `node --import tsx test/helpers/generate-fresh-tenant-full-replay-schema.ts` on a clean checkout of the head. Uploads the artifact `full-replay-schema-snapshot-<head sha>` (kept 7 days) and says whether it differs from the committed file. |

## Asking for a run

```bash
gh pr edit <n> --add-label run-controls
gh pr edit <n> --add-label regen-snapshot
```

- A label runs its job once, at the pull request's current head. While it stays
  on, every push runs it again, and a newer push cancels the older run. Remove
  it when you have what you need: `gh pr edit <n> --remove-label run-controls`.
- To change the `controls:` line, edit the body first, then remove and re-add the
  label. Editing the body alone starts nothing.
- If the pull request adds or changes no entry and has no `controls:` line,
  nothing runs and the summary says so. A production change that moves the code
  an unchanged entry mutates is not detected; name that entry on the
  `controls:` line.
- GitHub runs nothing for a pull request with merge conflicts.

## Asking for a run without a pull request (CI-7)

A lane that opens no pull request dispatches the controls by hand. The `ref`
input is a branch, tag or full 40-character commit SHA (a short SHA is refused), and the run resolves it to one SHA that every
control job checks out and every cited line names. The `controls` input is a
space-separated list of entry names; empty runs the entries the ref adds or
changes against `origin/main`.

```bash
gh workflow run evidence.yml --ref <branch carrying the workflow> -f ref=<branch or sha> -f controls="name1 name2"
gh run list --workflow evidence.yml --limit 3
```

A dispatch without a mode runs only the controls. Each dispatch has its
own concurrency group, so two lanes never cancel each other. GitHub accepts a
dispatch only for a workflow file that exists on the ref it runs from, so
until this workflow is on `main`, run it from the branch that carries it.

## Reading the result

```bash
gh pr checks <n>
gh run list --workflow evidence.yml --branch <head branch> --limit 5
gh run view <run-id>    # ANNOTATIONS: one line per control, and the snapshot verdict
```

Each control job writes one line to the run's summary page and as an
annotation, from the runner's own markers for that entry (`MUTATION_RED`,
`EXPECTED_RED_RESTORED` and its final `OK`), never from the exit code alone:

- `` `<name>` at <sha12>: killed with the declared reason (N declared kill(s) failed as declared) and restored green (M passing). ``
- `` `<name>` at <sha12>: FAILED (exit S) — <the runner's first failure line> ``

A control job without a line was cancelled; read its log.

## Citing it in a packet record

The run URL, the head SHA, and the per-control lines exactly as printed:

```text
Expected-red controls on CI: https://github.com/AnserBeg/2rain-greenfield/actions/runs/<run-id> (evidence.yml, head <sha>)
- `<name>` at <sha12>: killed with the declared reason (1 declared kill(s) failed as declared) and restored green (1 passing).
```

The run is evidence for the SHA its lines name, the same as a local `--run` at
that SHA. A later commit that changes executable content needs a fresh run.

## Committing the regenerated snapshot

```bash
dir="$(mktemp -d)"
gh run download <run-id> -n full-replay-schema-snapshot-<head sha> -D "$dir"
cp "$dir/fresh-tenant-full-replay-schema.snapshot.json" test/postgres/
git add test/postgres/fresh-tenant-full-replay-schema.snapshot.json
```

Then commit it with the change that needed it, as the pull request's author.

## Packet and main CI

A packet pull request or a dispatch on an ordinary packet ref starts with quick selection. The
selector reads the entire packet diff against the event base (the merge base
with origin/main for dispatch). Renames include both paths. Its allowlist
covers Markdown under docs, README.md, learnings.md, recognized test files
and the exact source entries in the [coverage map](../../.github/scripts/ci-selection.mjs).
A decision record edit also selects the integration test that reads decision records.
Each source entry lists its directly covering tests. Unmapped paths, deletions,
shared infrastructure and the exclusive compiler performance test select full.
Fork pull requests run full under the read-only token.

Quick runs quality, both security scans, architecture, unit, compiler and the
changed or mapped tests. Its reachability summary names every omitted producer.
Full checks all jobs, unfiltered invocations and executed files in one attempt.
A rerun of failed jobs alone cannot combine evidence from different attempts.

GitHub assigns the run title before it reads the diff. A quick request that
selects full dispatches a run named **CI full** and waits for its conclusion.
Follow the full link in the promotion job summary. A promoted pull request tests
the original synthetic merge. The dispatcher uses the parent carrying that exact
workflow version and the child verifies the parent SHA.

A packet record that lands through a pull request carries the line
`CI tier: pull request`, from its first commit. Nothing is pasted in afterwards:
main takes a pull request only through the queue, and the queue only with a green
`CI gate`, so GitHub holds the run. Finish the record before the full run and do
not push a commit only to cite it. A record on the fallback train
(`candidate/*`) still names its run:
`CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/12345`.

### A small change after a full run (CI-SMALL-CHANGES-1)

When everything that changed since a full run on the same base is tests, test
helpers, expected-red controls, packet records or documents (Markdown), the next push of the pull
request, or marking it ready or reopening it, does not run full again. It runs the quick jobs, the changed tests, the
tests that reach a changed helper, and every file of each database shard that was
red or never finished. Another red job that only runs its files (a named database
suite, a browser job, the performance budget) is repeated whole, as the job it is
(CI-ONCE-4). So is any job that ran nothing: its download failed or it was skipped (not shard 1).
The `Select CI tier` job prints the decision and the reason.

Ask before you push: `node .github/scripts/pr-narrow-reuse.mjs --ask <pr>` says what a
push of your local HEAD would run, and why. It pushes nothing, starts nothing and moves no branch,
`origin/main` neither; one loose commit stays, which Git clears by itself. Of a pull request from a
fork it says that it cannot tell.

It still runs full when any other file changed, main moved, a red or unfinished
job has a step that says more than its files (the reason names it), a helper is named in a script or a workflow,
the files beside the quick jobs take more than 25 minutes, or anything is unclear. A red run in the
merge queue counts as a full run: cure its reds the same way.

CI-ONCE-2 adds two things:

- A small push while a full run of 30 minutes or more is going waits for it and then
  repeats only what was not green. A younger run is replaced, and stopped at once by
  the run that started it (CI-GATE-1).
- A pull request from `packet/<ID>` gets its full run only when the Status line of
  `docs/execution/packets/<ID>.md` says BUILT or CODE FINAL. Until then it is treated as a draft.

A red that looks like chance (a timeout, a crash, a lost download) is repeated once:
close and reopen the pull request, and only its red parts run. If that repeat is red
too, the queue runs everything. The same test red by
chance a second time, in any batch, is a defect: cure it, do not repeat it.

### The merge queue does not repeat what passed (CI-ONCE-1)

When main has not moved since the pull request's own green CI, the queue's commit
holds the same files on the same main. Its gate then says yes at once and names the
run; after the landing main runs the security scans only (CI-ONCE-2). Every night at
10:17 UTC main runs full once, unless that commit had its green night run. One that
begins more than three hours late, on a commit the queue itself ran whole and green, runs the quick jobs and scans only (CI-GATE-1). The
orchestrator's watcher reports a red night run; it is read the same morning and cured before the next landing. The queue runs full when main moved,
when these files were red in the queue and no later run repeated them green, when a Critical change had only a quick
run, or on any doubt. So let one pull request land before the next starts its full run.

So, after a red full run:

1. Let the run finish. Stopped early, it leaves jobs without an answer, and the
   next push is full again.
2. Cure every red, test the cures in files mode, and push them once.
3. Do not merge main only to be up to date; the queue runs full when main moved.

Open a pull request as a draft while it is still being worked on. A draft gets the
quick jobs at each push and no full run, and its `CI gate` stays red when it needs
one; marking it ready for review starts it.

A selectable Critical change on a `packet/` ref stays quick. Database migrations
match the shared `db/` path and promote to full. Quick can run explicitly changed
or mapped PostgreSQL tests, but a migration alone maps to none. At readiness,
a Critical or migration lane cites a successful full run on its packet tip or dispatches
one with `gh workflow run ci.yml --ref packet/<id> -f tier=full`. Check the
tested SHA when citing a pull request run, which tests a synthetic merge.

For the merge queue, lanes may open PRs from `packet/<ID>` with
`docs/execution/packets/<ID>.md` in the PR. The orchestrator queues each PR and completes its Critical read first
if it touches `.github/` or an AGENTS.md §4 Critical path. Migration and rung PRs
take the train until MERGE-QUEUE-1 control 4 is green and HOT-FILES-1 is on main.
The orchestrator batches the landed ledger and review-log rows by train.

Every merge group runs full on its own cumulative SHA. A dispatch on a
`gh-readonly-queue/` ref also requires full. During the two-PR pilot, verify that
both records landed, `CI gate` passed, main equals the merge-group head SHA, each
merge has two parents with main first, and the main push summary cites the reused
full run. Stop and report any SHA or parent mismatch.

On main, the push itself runs the selected tier in a per-SHA concurrency group.
Quick applies only to regular, non-executable Markdown at paths exempted by
the base commit, including packet records and evidence under `docs/` and the
named root documents. Both gates require full for symlinks, any change to
`scripts/non-executable-pathspec.json`, or any Critical change anywhere in
the push, including an edit to the Critical pathspec block. A new branch or missing, zero or unavailable
push base requires full. The reachability job names the tier and exact SHA.

For the fallback train, the orchestrator reserves the merge window
under the packet or train name. From current origin/main, merge one to three
packet tips in order with `--no-ff`. Resolve numbering and regenerate artifacts
inside each merge resolution. Each merge keeps the packet tip as its second
parent and gets its own review-log row keyed by that SHA.

Push the final commit to `candidate/<owner>` and dispatch
`gh workflow run ci.yml --ref candidate/<owner> -f tier=full`. Lanes never push main, use `--admin` or bypass the ruleset. Before every direct
main push, the orchestrator runs `node scripts/check-merge-window.mjs <owner> <40-character-tip-SHA>`.
The check refuses any introduced commit reachable from a live main queue ref.
An executable or Critical range requires a successful full reachability job on
that exact tip. A docs-only range can use the exemption when main is healthy.
The newest completed full main push must be green, with no newer failed or
cancelled push. After a red quick on main, each docs-only merge needs an exact
full on its candidate until a subsequent full main push goes green or the
failed quick passes on rerun. Pending full or unclassified runs require exact full candidate
evidence too. If main advances, rebuild on current main. If the train is red,
identify the packet that owns the failing job, drop it and rebuild the rest
from current main with a fresh full run. Watch the main push through completion.

## Re-merging a packet

Run `scripts/remerge-packet.sh packet/<ID> [--pr <n>]` with the repository's Node
version and an authenticated `gh` that returns dispatch URLs. Invoke the script
from a trusted tooling checkout or by its absolute path. It finds the open PR to
main, requires a packet record with a CI tier declaration and uses a detached
worktree under `$TMPDIR` with Git hooks disabled.

For a registered architecture count, the bot applies the packet's change
from the merge base to main's value and prints `COUNTER MERGE <files>`. It also prints
`REGISTRY UNION <files>` when both sides only add entries in a registered
region. The regions are root test scripts and their literal test-file
arguments, engine IDs and their file lists, repository-hygiene suite
inventories, reachability producer file arguments, and reader-rung tables.
Sorted lists stay sorted. For other lists, main's additions precede the
packet's additions at the same insertion point. The bot checks the resolved
JSON and TypeScript syntax using the trusted tooling checkout's installed
dependencies (`corepack pnpm install --frozen-lockfile`).

The bot then renumbers migrations and reader rungs, re-points controls and
checks that their mutations are present, unique and effective. When migrations
change, it dispatches `evidence.yml` in snapshots mode at the pushed SHA and
commits any changed snapshots. It dispatches fresh full CI, cites that run in
the packet record, then dispatches fresh full CI on the resulting record commit.

After both runs pass, the bot prints `REQUEUE_READY <number>` and a summary with
the branch, final SHA and final full URL. The orchestrator can use that PR number
for queueing. Any other merge conflict prints `CONFLICT <files>` and exits 10.
A refused renumber, invalid path or invalid control exits 11. A failed workflow
prints its URL.

## Full history for every control (CI-8)

Every control job checks out the whole history (`fetch-depth: 0`), whatever its
name. Tests read history (`git show SHA:file`, archived worktrees, the reports
predecessor), and from a one-commit checkout they fail as "the mutated run
executed no test". `test/architecture/evidence-on-demand.test.ts` pins it.

## Regenerating the schema snapshots without PostgreSQL (CI-9)

A lane has no local PostgreSQL, so it does not hand-patch `db/schema.snapshot.json`
or the fresh-tenant replay snapshot. `.github/workflows/evidence.yml` dispatched with
`-f mode=snapshots` (a dispatch runs only that job; read-only token, never pushes or commits) checks out the `ref`, applies the
migrations on the pinned PostgreSQL image, regenerates both files with their
documented commands (`test/helpers/regenerate-schema-snapshot.ts`, which also runs
Prettier, then `test/helpers/generate-fresh-tenant-full-replay-schema.ts`), prints and
annotates whether each is IDENTICAL to or DIFFERS from the committed file, and
uploads both as the artifact `schema-snapshots-<full sha>` (kept 7 days).

```bash
gh workflow run evidence.yml --ref <branch that carries the workflow> -f mode=snapshots -f ref=<your branch or full sha>
gh run list --workflow evidence.yml --limit 3
gh run download <run-id> -n schema-snapshots-<full sha> -D "$dir"
cp "$dir/db/schema.snapshot.json" db/
cp "$dir/test/postgres/fresh-tenant-full-replay-schema.snapshot.json" test/postgres/
```

Commit the files yourself, with the change that needed them. The full run's
schema step checks them. Until the workflow is on `main`, dispatch it from the branch that
carries it. The `ref` should already contain the migration or release change, so
push first.

## Running named test files

`gh workflow run evidence.yml --ref <branch> -f mode=files -f ref=<full sha> -f files="test/postgres/a.test.ts ..."` runs up to
20 named Node tests or browser specs, one job each, and uploads each full output as `files-output-<full sha>-<path>`.
One job beside them builds the program and checks all types at that commit (EARLY-CHECK-BUILDS-1); with several dispatches for
one commit, give all but the first `-f program=false`.
GitHub takes the workflow from `--ref`: from a branch older than this there is no such job, and nothing says so. Use `--ref main`.
With `-f day=2027-01-02T12:00Z` the runner's clock, and the database with it, stands at that moment when each file starts (NEW-YEAR-1).

## Checking a join before a pull request

Push the commit to test, then dispatch from a branch that carries `mode=join`.

```bash
gh workflow run evidence.yml --ref <branch carrying the workflow> -f mode=join -f ref=<full sha>
```

The 21 parallel jobs share one resolved commit. Check the SHA in their names.
They run all 11 unit parts, compile timing, upgrade replays, walkthroughs, both
architecture suites, compiler, integration, agent, contracts and preflight.
Preflight includes type checking. The test jobs build where CI does. For named
files at the same commit, `-f program=false` avoids another build and type check.
These jobs leave pull request checks and required evidence unchanged.

## PostgreSQL shard time budget (CI-9)

Each `test/postgres` file's first line names its suite and its estimated CI time
(the median of two or three full runs): `// postgres-suite: postgres-<n> (estimate
<seconds> s)` (HOT-FILES-1, `test/helpers/postgres-suites.ts`). That tag is the only
place membership is written: `package.json` runs a suite through
`test/helpers/run-postgres-suite.ts <id>` and the reachability producers take their
files from the tags. `test/helpers/postgres-shard-estimates.json` keeps the budget
bounds. `test/architecture/test-reachability.test.ts` (the `reachability` step of
`pnpm preflight`) fails by shard name when a shard's files sum past the budget, and
refuses an untagged, doubly tagged or malformed file. When a packet adds or grows a
`test/postgres` file, take its seconds from the `reachability-postgres-N` artifact of
a full run (`files[].durationMs`); if its shard is full, change the shard in the tag.
CI-SPEED-2: `node scripts/pack-postgres-shards.mjs` (then `node scripts/regen-shared.mjs`) fixes the layout
from the tags: it closes number gaps, moves the fewest files out of an over-limit shard, and takes measured
seconds with `--seconds <file.json>`; `--check` reds when a tag would move and says whether `--repack` helps.
BATCH-248 (review L5): measured seconds should be a median. A single run (`{ "file": 412 }`) may only raise an
estimate; lowering needs three or more runs (`{ "file": [400, 380, 395] }`, the median is used). Unknown arguments are refused.
RUN-FASTER-1: `node scripts/ci-times.mjs seconds <run-dir>... --out s.json` writes that file from finished runs, one directory each
(`gh run download <run-id> -p 'reachability-*' -D <run-dir>`); three green runs give medians. `node scripts/ci-times.mjs near-limit
--evidence <run-dir> --jobs <jobs.json>` exits 1 and names every job over 60 % of its time limit and every test over 75 % of its own;
each full run's summary names them too, as a warning. Split what it names by files; never raise the limit. One matrix holds at most 250
shards, so there is room for 500 in the two; one evidence download holds at most 32 files, which 601 shards would still keep.
