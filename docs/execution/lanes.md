# Parallel lanes (retired)

Retired 2026-11-15; `gh pr list` shows what is open. The full text, which older
records cite, is `git show 817c849c7:docs/execution/lanes.md`.

One rule from it is still in force and is cited by
`test/compiler/performance-budget.test.ts`: in the GitHub CI job only, a
`COMPILE_BUDGET_INDETERMINATE` reading may be re-measured in the job after a 25 s
settle wait, up to three attempts in total, each attempt's idle and timing logged.
Three indeterminate readings fail. The idle floor never moves.
