Verdict: ACCEPT
0ab823e4274d1259369755033a2725f1bbf4229d

Read: the diff 35c9bf569..0ab823e42, with git only. Nothing was run and no GitHub answer was looked up.

## Closed

- **A push starts the count again:** closed. The walk covers this head and every earlier one until a test, helper or control changed. Markdown and empty commits are no cure. Runs on another main are left out, and more than 30 merge commits to look up throws, so the queue runs full.
- **`CI gate` alone:** right. A job that ran into its own time limit is still seen, because the roll-up then runs and fails.

## `redFull` under attack

- **Order of listing:** newest first, a green full run that came after a red one is taken, which is a full repeat. In the other order the red is noted first and the green one is not taken: more runs, never fewer.
- **Older green beside a newer red:** the red is noted first, so the green one is no proof. Only a later small run settles it.
- **A stopped full run:** counts as red here. The later small run had its open jobs repeated, or ran full.
- **Dates:** a missing or equal date gives no proof. A re-run of the red run moves `updated_at` forward, and an unfinished one refuses.
- **A small run that began before the full one ended** (it waited for it on the same head): refused, so the queue runs full. Safe, one run too many.
- **Two red full runs of one head:** `pr-narrow-reuse` takes the worst answer of both, so nothing is lost between them.

## Filed, not blocking

Both need a lookup error at GitHub, or a full run started by hand, at the right moment. Neither lets program code past that had no green full run or repeat on this main, so I do not hold the change for them.

a. **The small run may have been given by `pr-records-reuse`, which never looks at the head itself.** `lookupPrReuse` starts with the head before it. H0 is green in full; H1 changes only a record, but both lookups fail and H1 runs full: red. Reopen: `pr-records-reuse` takes H0's green run, repeats nothing, and shows the same step name. `proven-reuse` now accepts that as the repeat, so the comment "pr-narrow-reuse.mjs then repeated whatever was not green in it" does not hold here. The program is the same as in H0, so what is lost is one repeat of a chance red. Cure: let `lookupPrReuse` refuse when a full run of `head` itself on this base was not green; `pr-narrow-reuse` then answers.
b. **A red full run and a red in the queue are not added up.** Full run red, small run green, the queue runs full after a lookup error and is red again, reopen, small run green: proven, although the test was red twice without a cure. Cure: refuse when both `red` and `redFull` are set.

## Not read
Everything outside the diff, apart from `lookupQueue` and the reading loop of `lookupNarrow`.
