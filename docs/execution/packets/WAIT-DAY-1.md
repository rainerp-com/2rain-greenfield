# WAIT-DAY-1: a workflow that waits for a day says so when the company has no calendar

Status: CODE FINAL
CI tier: pull request
Branch `packet/WAIT-DAY-1` from main b8ffbb94cf. No migration, right, page, account or outside service.

## For the owner, in plain words
A workflow of yours says "wait until 3 January, then remind me". Your company has no calendar yet: nobody has set its time zone and the hour its day begins. So nobody can say when it is 3 January there. Until now the workflow waited for ever, looked healthy, and nobody heard of it.
Now it stops at once and stands under "Runs that failed", with these words: "It waits for a day, and this company has no calendar yet, so nobody can say which day it is there. Whoever runs this system has to set the company’s time zone and the start of its day first; then let it go on." Once that is set, a person presses "go on", and it waits for that same 3 January.

**RULE ZERO.** Which blocks make this? The workflow and the list "Runs that failed" that exist. Nothing is added, and it works for every workflow a company writes. Proven on a made-up type, a kettle.

## What changed
| Where | What |
|---|---|
| `workflow-execution.ts`, `#flow` | nothing is met yet, one branch names a day, and the company has no day today: the run stops (`SUSPENDED`, `WAITS_FOR_DAY_NO_CALENDAR`) instead of `WAITING` |
| `run-ends.ts` | the words of that reason; it is told, and a person may let it go on |

- **No migration.** `workflow_may_go_on` (0418) lets every reason in capitals go on, and `runEnd` looks in its own table first: both true.
- **The test that compares the two did not exist.** `run-ends.ts` says "a test compares the two"; none on main or on `packet/BILL-IN-1` does. It is written here, over every reason of the table, on PostgreSQL: they agree.
- **No page sets the calendar.** Only the installation of the system writes one (`provision_inventory_scope`, 0073). So the sentence names no page. Older sentences ("An owner sets one up in Settings first", `refusal-words.ts`, `time-words.ts`) name a page that is not there. Not changed here.
- **An open proposal.** It lapses while the run stands still, so nobody can answer it then. After "go on" it is the same proposal, open again, and "yes" does the act and ends the run. So a wait with several branches stops too.
- **A run that stood on WAITING before this change** is not looked at again until something wakes it, or a calendar comes, which wakes it as before. There is no tenant yet, so nothing is done for it.

## Tests
`test/postgres/workflow-wait-day.test.ts`, two companies side by side, one with a calendar of its own. Seen red first: `WAITING`, no reason. Then: it stops and is told; let go on without a calendar it stops again with the same words; with one it waits for the same day and ends; the proposal is answered; the company with a calendar, a wait in milliseconds, a wait for an answer, a wait for a changed record, and a wait where something is met already are as before.
Control `wait-day-1-stops-without-a-calendar` takes the rule away: 3 tests red, restored 8 green.

## Read only: a workflow that STARTS on a day (not built)
Seen in the same test: the start is kept as `unarmed`, `calendar.undeclared`; nothing starts, and **nobody is told**: it is neither in "Runs that failed" nor among the starts that wait. When a calendar comes the next look arms it by itself. By the code (not tried) one whose day passed in between then starts late, once; if a new version went live after that day, it never starts, and that is told to nobody either.
Smallest cure: one row for each company and workflow with such starts, in the list of starts that wait (`workflow_waiting_rows`), with the same sentence. That needs a migration, because the application may not read `workflow_date_registrations`. The root cure for both is a way to set the calendar in the product.

## Joining with packet/BILL-IN-1 (tried in a throwaway worktree at b65dd708cd)
Not clean, and not clean without this packet either: the same 79 files conflict with main b8ffbb94cf alone. This packet adds one conflict in each of its two code files, both with an empty other side: keep `NO_CALENDAR` in `workflow-execution.ts` and the entry `WAITS_FOR_DAY_NO_CALENDAR` in `run-ends.ts`. The rule in `#flow` merges by itself. Then run `workflow-wait-day.test.ts`: it also compares BILL-IN-1's new reasons with the database.

## Gates
Run here, Node 22.22.2, PostgreSQL 16, on the final code:
- `workflow-wait-day`: 8 of 8. The 24 other `test/postgres/workflow-*` files: 224 of 224.
- `test/unit/workflow-*` and `test/integration/workflow-*`: 116 of 117, one skips itself. `refusal-words` and `find-and-notice`: 24 of 24.
- Both type checks, eslint and prettier on the files touched, `regen-shared --check`, `check-expected-red.sh`: green.
- `test/architecture`, 58 files: 55 green; the other three stand below. `ci-checkout` was red in the shallow clone and is green with the whole history (12 of 12).

**For the joiner to run where there is a real Docker:** `dependency-boundaries` 18, 19, 20 and `repository-hygiene` 10 are red here ("docker ps failed", the stand-in has no `ps`). `test-lock-observability` did not end in 400 seconds here (as root); its first five tests passed, the rest is not known.
The test runs in shard `postgres-835`, not in one of its own. `ci.yml` differs only by the order of the shards, which `regen-shared` wrote: take main's side and run it again.
