# WAIT-DAY-1: a workflow that waits for a day says so when the company has no calendar

Status: CODE FINAL
CI tier: pull request
Branch `packet/WAIT-DAY-1` from main b8ffbb94cf. No migration, right, page, account or outside service.

## For the owner, in plain words
A workflow of yours says "wait until 3 January, then remind me". Your company has no calendar yet: nobody has set its time zone and the hour its day begins. So nobody can say when it is 3 January there. Until now the workflow waited for ever, looked healthy, and nobody heard of it.
Now it stops at once and stands under "Runs that failed", with these words: "It waited for a day while this company had no calendar, so nobody could say which day it was there. Whoever runs this system sets the company’s time zone and the start of its day." Once that is set, a person presses "Go on or put away" there, and it waits for that same 3 January.
A workflow that waits for "a yes, or 3 January" is not stopped: the yes can still come. Its day then still never comes, and that is told to nobody yet (see "Left open").

**RULE ZERO.** Which blocks make this? The workflow and the list "Runs that failed" that exist. Nothing is added, and it works for every workflow a company writes. Proven on a made-up type, a kettle.

## What changed
| Where | What |
|---|---|
| `workflow-execution.ts`, `#flow` | nothing is met yet, every branch names a day, and the company has no day today: the run stops (`SUSPENDED`, `WAITS_FOR_DAY_NO_CALENDAR`) instead of `WAITING` |
| `run-ends.ts` | the words of that reason; it is told, and a person may let it go on |

- **No migration.** `workflow_may_go_on` (0418) lets every reason in capitals go on, and `runEnd` looks in its own table first: both true.
- **The test that compares the two did not exist.** `run-ends.ts` says "a test compares the two"; none on main or on `packet/BILL-IN-1` does. It is written here, over every reason of the table, on PostgreSQL: they agree.
- **No page sets the calendar.** Only the installation of the system writes one (`provision_inventory_scope`, 0073). So the sentence names no page. Older sentences ("An owner sets one up in Settings first", `refusal-words.ts`, `time-words.ts`) name a page that is not there. Not changed here.
- **Changed after an independent read.** The first form stopped every wait that names a day. That took something away: a proposal lapses while its run stands still, so a yes that a manager could give was refused until somebody set a calendar. Now only a wait for nothing but days stops. The sentence says no more "let it go on": a list with another button of that name refuses it, and after a new design it cannot go on at all.
- **A run that stood on WAITING before this change** is not looked at again until something wakes it, or a calendar comes, which wakes it as before. There is no tenant yet, so nothing is done for it.

## Tests
`test/postgres/workflow-wait-day.test.ts`, two companies side by side, one with a calendar of its own. Seen red first: `WAITING`, no reason. Then: it stops and is told; let go on without a calendar it stops again; with one it waits for the same day and ends. Without a calendar a wait for "an answer or a day" is answered and ends, and "two days or a day" ends after two days. The company with a calendar, a wait in milliseconds, for an answer, for a changed record, and one where something is met already are as before.
Control `wait-day-1-stops-without-a-calendar` takes the rule away: 4 of 8 tests inside the file red. Tried by hand as well: with the rule as wide as it first was, 3 red.

## Left open, for the piece that lets a company set its calendar
- A wait for "an answer or a day" without a calendar: the day never comes, and nobody is told. A waiting run may hold no reason in the store (0036:135), so telling it needs a migration.
- A stopped run goes on by a person's press, one by one; before, a new calendar woke all of them. A new design that goes live in between ends it for good, as it does every stopped run today.

## Read only: a workflow that STARTS on a day (not built)
Seen in the same test: the start is kept as `unarmed`, `calendar.undeclared`; nothing starts, and **nobody is told**: it is neither in "Runs that failed" nor among the starts that wait. When a calendar comes the next look arms it by itself. By the code (not tried) one whose day passed in between then starts late, once; if a new version went live after that day, it never starts, and that is told to nobody either.
Smallest cure: one row for each company and workflow with such starts, in the list of starts that wait (`workflow_waiting_rows`), with the same sentence. That needs a migration, because the application may not read `workflow_date_registrations`. The root cure for both is a way to set the calendar in the product.

## Joining with packet/BILL-IN-1 (tried in a throwaway worktree at b65dd708cd)
Not clean, and not clean without this packet either: the same 79 files conflict with main b8ffbb94cf alone. This packet adds one conflict in each of its two code files, both with an empty other side: keep `NO_CALENDAR` in `workflow-execution.ts` and the entry `WAITS_FOR_DAY_NO_CALENDAR` in `run-ends.ts`. The rule in `#flow` merges by itself. Then run `workflow-wait-day.test.ts`: it also compares BILL-IN-1's new reasons with the database.

## Gates
On the final code, on a laptop with a real Docker: `workflow-wait-day` 9 of 9, `workflow-proposals-told` 11, `workflow-clock` 43, `unit/workflow-clock` 7, `refusal-words` 4, `dependency-boundaries` 27, `repository-hygiene` 14, all green; the control and the wider rule red as said above; both type checks, eslint and prettier on the files touched, `regen-shared --check`, `check-expected-red.sh`.
On the first form (wider rule, other words) in the sandbox, not run again since: the other `test/postgres/workflow-*` files, all of them 224 of 224; `test/unit/workflow-*` and `test/integration/workflow-*` 116 of 117, one skips itself; `find-and-notice`; `test/architecture`, 55 of 58 files green, two of the other three are the ones above. `test-lock-observability` did not end there in 400 seconds and was not run here. The full suite runs with the batch.

The test runs in shard `postgres-835`, not in one of its own. `ci.yml` differs only by the order of the shards, which `regen-shared` wrote: take main's side and run it again.
