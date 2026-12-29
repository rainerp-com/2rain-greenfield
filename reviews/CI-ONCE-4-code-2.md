Verdict: ACCEPT
868d04e4d8ec9594ce8843510c653becf6d82c8d

Only the difference since the first read was read, with git only. No test was run here.

## The must is cured
- The step "Run the selected node tests" now gets `CI_REPEAT` from the same output of the select job as the roll-up. Both call the same function with the same two lists on the same commit, so they choose the same files in every case: language coverage skipped, node suites repeated, observability repeated, or nothing repeated.
- A file that the step leaves out is not lost: the repeated job runs it, and the roll-up still asks for it by name.
- The new test reads from ci.yml what the step and the roll-up are each given, and lets each choose with that alone. Without the new line the step would choose the agent test as well, and the first comparison fails. So the test is red without the cure, for the right reason.

## The small points
- **Download.** The first two tries of a single commit give up a crawl after 30 seconds. In all 30 + 30 + 95 + 140 + 15 = 310 s, so 70 s are left for the longest job. The whole history and the last try keep their own limits. How a commit is proven did not change.
- **`--ask`.** It no longer moves `origin/main`, takes its worktree away after Ctrl-C too, and says of a fork that it cannot tell. A test stops it halfway with both signals.
- The guide and the record say the same. Nothing else was touched.

## One remark, no change needed
`--ask` now always ends with `git worktree prune`. That also forgets other worktrees whose folder is already gone. Existing folders and locked worktrees are safe.

The list of what to look at in the first real small run, in the first read, still stands.
